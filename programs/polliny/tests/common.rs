//! LiteSVM harness shared by the program's integration tests.
//! Requires `anchor build` first: it loads `target/deploy/polliny.so`.
#![allow(dead_code, clippy::result_large_err)]

use {
    anchor_lang::{
        prelude::{ProgramData, Pubkey},
        solana_program::{bpf_loader_upgradeable, instruction::Instruction, system_program},
        AccountDeserialize, InstructionData, ToAccountMetas,
    },
    anchor_spl::token::spl_token,
    litesvm::{types::FailedTransactionMetadata, LiteSVM},
    litesvm_token::{get_spl_account, CreateAccount, CreateMint, MintTo},
    polliny::state::{Participant, Reward, Config, RewardVault, Study},
    solana_clock::Clock,
    solana_keypair::Keypair,
    solana_signer::Signer,
    solana_transaction::{InstructionError, Transaction, TransactionError},
};

/// One whole USDC in base units (6 decimals).
pub const USDC: u64 = 1_000_000;
pub const USDC_DECIMALS: u8 = 6;
const WALLET_LAMPORTS: u64 = 10_000_000_000;

pub type TxResult = Result<(), FailedTransactionMetadata>;

pub struct TestEnv {
    pub svm: LiteSVM,
    /// Config admin, mint authority of the test USDC mint, owner of the treasury.
    pub admin: Keypair,
    pub attestor: Keypair,
    pub usdc_mint: Pubkey,
    pub treasury: Pubkey,
}

impl TestEnv {
    /// Program loaded, USDC-like mint and treasury created; config not initialized.
    pub fn new() -> Self {
        let mut svm = LiteSVM::new();
        let so_path = concat!(
            env!("CARGO_MANIFEST_DIR"),
            "/../../target/deploy/polliny.so"
        );
        svm.add_program_from_file(polliny::ID, so_path)
            .unwrap_or_else(|e| panic!("load {so_path} (run `anchor build` first): {e:?}"));

        let admin = Keypair::new();
        svm.airdrop(&admin.pubkey(), WALLET_LAMPORTS).unwrap();
        set_upgrade_authority(&mut svm, &admin.pubkey());
        let usdc_mint = CreateMint::new(&mut svm, &admin)
            .decimals(USDC_DECIMALS)
            .send()
            .unwrap();
        let treasury = CreateAccount::new(&mut svm, &admin, &usdc_mint)
            .owner(&admin.pubkey())
            .send()
            .unwrap();

        Self {
            svm,
            admin,
            attestor: Keypair::new(),
            usdc_mint,
            treasury,
        }
    }

    /// `new()` plus a successful `init_config` with the given fee.
    pub fn with_config(fee_bps: u16) -> Self {
        let mut env = Self::new();
        let ix = ix_init_config(
            &env.admin.pubkey(),
            &env.usdc_mint,
            &env.treasury,
            &env.attestor.pubkey(),
            fee_bps,
        );
        let admin = env.admin.insecure_clone();
        env.send(ix, &[&admin]).unwrap();
        env
    }

    pub fn funded_wallet(&mut self) -> Keypair {
        let kp = Keypair::new();
        self.svm.airdrop(&kp.pubkey(), WALLET_LAMPORTS).unwrap();
        kp
    }

    /// A second 6-decimal mint that is not the configured USDC mint.
    pub fn other_mint(&mut self) -> Pubkey {
        CreateMint::new(&mut self.svm, &self.admin)
            .decimals(USDC_DECIMALS)
            .send()
            .unwrap()
    }

    /// New token account of `mint` owned by `owner`.
    pub fn token_account_for(&mut self, mint: &Pubkey, owner: &Pubkey) -> Pubkey {
        CreateAccount::new(&mut self.svm, &self.admin, mint)
            .owner(owner)
            .send()
            .unwrap()
    }

    /// New USDC token account owned by `owner`.
    pub fn usdc_account(&mut self, owner: &Pubkey) -> Pubkey {
        let mint = self.usdc_mint;
        self.token_account_for(&mint, owner)
    }

    pub fn mint_usdc(&mut self, dest: &Pubkey, amount: u64) {
        let mint = self.usdc_mint;
        MintTo::new(&mut self.svm, &self.admin, &mint, dest, amount)
            .send()
            .unwrap();
    }

    /// Sends one instruction; the first signer pays fees. The blockhash is
    /// expired afterwards so an identical retry is a new transaction.
    pub fn send(&mut self, ix: Instruction, signers: &[&Keypair]) -> TxResult {
        let payer = signers[0].pubkey();
        let tx = Transaction::new_signed_with_payer(
            &[ix],
            Some(&payer),
            signers,
            self.svm.latest_blockhash(),
        );
        let res = self.svm.send_transaction(tx).map(|_| ());
        self.svm.expire_blockhash();
        res
    }

    /// Moves the cluster clock forward by `seconds` (and one slot).
    pub fn warp(&mut self, seconds: i64) {
        let mut clock = self.svm.get_sysvar::<Clock>();
        clock.unix_timestamp += seconds;
        clock.slot += 1;
        self.svm.set_sysvar::<Clock>(&clock);
    }

    pub fn now(&self) -> i64 {
        self.svm.get_sysvar::<Clock>().unix_timestamp
    }

    pub fn config(&self) -> Config {
        self.anchor_account(&config_pda())
    }

    pub fn reward_vault(&self, authority: &Pubkey) -> RewardVault {
        self.anchor_account(&reward_vault_pda(authority))
    }

    pub fn anchor_account<T: AccountDeserialize>(&self, address: &Pubkey) -> T {
        let account = self
            .svm
            .get_account(address)
            .unwrap_or_else(|| panic!("account {address} not found"));
        T::try_deserialize(&mut account.data.as_slice()).unwrap()
    }

    pub fn token_balance(&self, account: &Pubkey) -> u64 {
        get_spl_account::<spl_token::state::Account>(&self.svm, account)
            .unwrap()
            .amount
    }

    /// Creates a reward vault for a fresh funded authority.
    pub fn open_vault(&mut self) -> Keypair {
        let authority = self.funded_wallet();
        let ix = ix_open_reward_vault(&authority.pubkey(), &self.usdc_mint);
        self.send(ix, &[&authority]).unwrap();
        authority
    }

    /// Mints `amount` USDC to a new account of the sponsor and deposits it.
    pub fn fund_vault(&mut self, authority: &Keypair, amount: u64) {
        let from = self.usdc_account(&authority.pubkey());
        self.mint_usdc(&from, amount);
        let ix = ix_deposit(&authority.pubkey(), &self.usdc_mint, &from, amount);
        self.send(ix, &[authority]).unwrap();
    }
}

/// LiteSVM deploys through the upgradeable loader with no upgrade authority;
/// rewrite the ProgramData header so `authority` is the upgrade authority, as
/// the deployer is on a real cluster.
fn set_upgrade_authority(svm: &mut LiteSVM, authority: &Pubkey) {
    // bincode `UpgradeableLoaderState::ProgramData { slot, upgrade_authority_address }`:
    // u32 variant tag (3) | u64 slot | u8 Option tag | 32-byte pubkey.
    const OPTION_TAG: usize = 4 + 8;
    let address = programdata_address();
    let mut account = svm.get_account(&address).expect("program data account");
    account.data[OPTION_TAG] = 1;
    account.data[OPTION_TAG + 1..OPTION_TAG + 33].copy_from_slice(authority.as_ref());
    svm.set_account(address, account).unwrap();

    let account = svm.get_account(&address).unwrap();
    let program_data = ProgramData::try_deserialize(&mut account.data.as_slice()).unwrap();
    assert_eq!(program_data.upgrade_authority_address, Some(*authority));
}

pub fn programdata_address() -> Pubkey {
    Pubkey::find_program_address(&[polliny::ID.as_ref()], &bpf_loader_upgradeable::ID).0
}

pub fn config_pda() -> Pubkey {
    Pubkey::find_program_address(&[Config::SEED], &polliny::ID).0
}

pub fn reward_vault_pda(authority: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[RewardVault::SEED, authority.as_ref()], &polliny::ID).0
}

pub fn vault_token_pda(reward_vault: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[RewardVault::VAULT_SEED, reward_vault.as_ref()], &polliny::ID).0
}

fn ix<A: ToAccountMetas, D: InstructionData>(accounts: A, data: D) -> Instruction {
    Instruction::new_with_bytes(polliny::ID, &data.data(), accounts.to_account_metas(None))
}

pub fn ix_init_config(
    admin: &Pubkey,
    usdc_mint: &Pubkey,
    treasury: &Pubkey,
    attestor: &Pubkey,
    fee_bps: u16,
) -> Instruction {
    ix(
        polliny::accounts::InitConfig {
            admin: *admin,
            config: config_pda(),
            usdc_mint: *usdc_mint,
            treasury: *treasury,
            program: polliny::ID,
            program_data: programdata_address(),
            system_program: system_program::ID,
        },
        polliny::instruction::InitConfig {
            attestor: *attestor,
            fee_bps,
        },
    )
}

pub fn ix_update_config(admin: &Pubkey, attestor: &Pubkey, fee_bps: u16) -> Instruction {
    ix(
        polliny::accounts::UpdateConfig {
            admin: *admin,
            config: config_pda(),
        },
        polliny::instruction::UpdateConfig {
            attestor: *attestor,
            fee_bps,
        },
    )
}

pub fn ix_open_reward_vault(authority: &Pubkey, usdc_mint: &Pubkey) -> Instruction {
    let reward_vault = reward_vault_pda(authority);
    ix(
        polliny::accounts::OpenRewardVault {
            authority: *authority,
            config: config_pda(),
            reward_vault,
            usdc_mint: *usdc_mint,
            vault: vault_token_pda(&reward_vault),
            token_program: spl_token::ID,
            system_program: system_program::ID,
        },
        polliny::instruction::OpenRewardVault { _reserved: [0; 10] },
    )
}

pub fn ix_deposit(
    authority: &Pubkey,
    usdc_mint: &Pubkey,
    from: &Pubkey,
    amount: u64,
) -> Instruction {
    let reward_vault = reward_vault_pda(authority);
    ix(
        polliny::accounts::Deposit {
            authority: *authority,
            config: config_pda(),
            reward_vault,
            usdc_mint: *usdc_mint,
            from: *from,
            vault: vault_token_pda(&reward_vault),
            token_program: spl_token::ID,
        },
        polliny::instruction::Deposit { amount },
    )
}

/// `signer` is normally the reward_vault authority; tests pass another key to check access control.
pub fn ix_withdraw(
    signer: &Pubkey,
    reward_vault: &Pubkey,
    usdc_mint: &Pubkey,
    to: &Pubkey,
    amount: u64,
) -> Instruction {
    ix(
        polliny::accounts::Withdraw {
            authority: *signer,
            config: config_pda(),
            reward_vault: *reward_vault,
            usdc_mint: *usdc_mint,
            vault: vault_token_pda(reward_vault),
            to: *to,
            token_program: spl_token::ID,
        },
        polliny::instruction::Withdraw { amount },
    )
}

pub fn participant_pda(wallet: &Pubkey) -> Pubkey {
    Pubkey::find_program_address(&[Participant::SEED, wallet.as_ref()], &polliny::ID).0
}

pub fn reward_pda(reward_vault: &Pubkey, reference: &[u8; 32]) -> Pubkey {
    Pubkey::find_program_address(&[Reward::SEED, reward_vault.as_ref(), reference], &polliny::ID).0
}

pub fn ix_register_participant(wallet: &Pubkey) -> Instruction {
    ix(
        polliny::accounts::RegisterParticipant {
            wallet: *wallet,
            participant: participant_pda(wallet),
            system_program: system_program::ID,
        },
        polliny::instruction::RegisterParticipant {},
    )
}

/// Permissionless: `payer` is any signer and pays for the participant's token account if missing.
pub fn ix_pay_reward(
    payer: &Pubkey,
    reward_vault: &Pubkey,
    reference: [u8; 32],
    participant_wallet: &Pubkey,
    usdc_mint: &Pubkey,
    treasury: &Pubkey,
) -> Instruction {
    ix(
        polliny::accounts::PayReward {
            payer: *payer,
            config: config_pda(),
            reward_vault: *reward_vault,
            reward: reward_pda(reward_vault, &reference),
            participant_wallet: *participant_wallet,
            participant: participant_pda(participant_wallet),
            usdc_mint: *usdc_mint,
            vault: vault_token_pda(reward_vault),
            participant_token: anchor_spl::associated_token::get_associated_token_address(
                participant_wallet,
                usdc_mint,
            ),
            treasury: *treasury,
            token_program: spl_token::ID,
            associated_token_program: anchor_spl::associated_token::ID,
            system_program: system_program::ID,
        },
        polliny::instruction::PayReward {},
    )
}

pub fn study_pda(reward_vault: &Pubkey, study_id: &[u8; 16]) -> Pubkey {
    Pubkey::find_program_address(&[Study::SEED, reward_vault.as_ref(), study_id], &polliny::ID).0
}

pub fn ix_create_study(
    authority: &Pubkey,
    study_id: [u8; 16],
    reward_units: u64,
    max_rewards: u32,
) -> Instruction {
    let reward_vault = reward_vault_pda(authority);
    ix(
        polliny::accounts::CreateStudy {
            authority: *authority,
            config: config_pda(),
            reward_vault,
            study: study_pda(&reward_vault, &study_id),
            system_program: system_program::ID,
        },
        polliny::instruction::CreateStudy {
            study_id,
            reward_units,
            max_rewards,
        },
    )
}

/// `signer` is normally the config attestor; tests pass another key to check access control.
pub fn ix_allocate_reward(
    signer: &Pubkey,
    reward_vault: &Pubkey,
    study: &Pubkey,
    participant_wallet: &Pubkey,
    reward_ref: [u8; 32],
) -> Instruction {
    ix(
        polliny::accounts::AllocateReward {
            attestor: *signer,
            config: config_pda(),
            reward_vault: *reward_vault,
            study: *study,
            participant_wallet: *participant_wallet,
            participant: participant_pda(participant_wallet),
            reward: reward_pda(reward_vault, &reward_ref),
            system_program: system_program::ID,
        },
        polliny::instruction::AllocateReward { reward_ref },
    )
}

pub fn ix_close_study(authority: &Pubkey, study: &Pubkey) -> Instruction {
    ix(
        polliny::accounts::CloseStudy {
            authority: *authority,
            reward_vault: reward_vault_pda(authority),
            study: *study,
        },
        polliny::instruction::CloseStudy {},
    )
}

/// Anchor error code of a failed transaction (custom program error).
pub fn error_code(res: TxResult) -> u32 {
    match res {
        Ok(()) => panic!("expected the transaction to fail, it succeeded"),
        Err(failed) => match failed.err {
            TransactionError::InstructionError(_, InstructionError::Custom(code)) => code,
            other => panic!(
                "expected a custom program error, got {other:?}\nlogs: {:#?}",
                failed.meta.logs
            ),
        },
    }
}

pub fn assert_error(res: TxResult, expected: impl Into<u32>) {
    assert_eq!(error_code(res), expected.into());
}

/// The transaction failed because an `init` target PDA already exists
/// (system program `SystemError::AccountAlreadyInUse`, custom code 0).
pub fn assert_account_in_use(res: TxResult) {
    let failed = res.expect_err("expected the transaction to fail, it succeeded");
    let logs = failed.meta.logs.join("\n");
    assert_eq!(
        failed.err,
        TransactionError::InstructionError(0, InstructionError::Custom(0)),
        "logs: {logs}"
    );
    assert!(logs.contains("already in use"), "logs: {logs}");
}
