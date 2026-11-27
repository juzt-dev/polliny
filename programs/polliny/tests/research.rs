//! The escrow program as the research backend drives it: a sponsor vault with
//! hold 0, a grossed-up reward allocated by the verifier (`lock_commission`),
//! then an immediate payout (`release`). Each test pins one property the
//! research flow relies on, or one it must not assume.
#![allow(clippy::result_large_err)]

mod common;

use {
    anchor_lang::{error::ErrorCode as AnchorError, prelude::Pubkey},
    anchor_spl::associated_token::get_associated_token_address,
    common::*,
    polliny::{
        errors::PollinyError,
        state::{Commission, CommissionStatus},
    },
    solana_keypair::Keypair,
    solana_signer::Signer,
};

const FEE_BPS: u16 = 200;
const REWARD: u64 = 5 * USDC;
/// Smallest amount whose payout at 200 bps is exactly `REWARD` (see `grossForPayout`).
const GROSS: u64 = 5_102_040;
const BUDGET: u64 = 20 * USDC;
const STUDY_A: [u8; 32] = [1u8; 32];
const STUDY_B: [u8; 32] = [2u8; 32];

struct Study {
    env: TestEnv,
    sponsor: Keypair,
    verifier: Keypair,
}

impl Study {
    /// Config at 200 bps and a sponsor vault with hold 0 holding `BUDGET`.
    fn funded() -> Self {
        let mut env = TestEnv::with_config(FEE_BPS);
        let sponsor = env.create_shop(0, 0);
        env.fund_shop(&sponsor, BUDGET);
        let verifier = env.attestor.insecure_clone();
        env.svm.airdrop(&verifier.pubkey(), 10_000_000_000).unwrap();
        Self {
            env,
            sponsor,
            verifier,
        }
    }

    fn vault(&self) -> Pubkey {
        shop_pda(&self.sponsor.pubkey())
    }

    fn participant(&mut self) -> Keypair {
        let wallet = self.env.funded_wallet();
        self.env
            .send(ix_register_agent(&wallet.pubkey()), &[&wallet])
            .unwrap();
        wallet
    }

    fn allocate(&mut self, wallet: &Pubkey, reference: [u8; 32], amount: u64) -> TxResult {
        let ix = ix_lock_commission(
            &self.verifier.pubkey(),
            &self.vault(),
            wallet,
            reference,
            amount,
            amount,
        );
        let verifier = self.verifier.insecure_clone();
        self.env.send(ix, &[&verifier])
    }

    /// Pays out `reference` to `wallet`, with the verifier as fee payer as the backend does.
    fn pay_out(&mut self, wallet: &Pubkey, reference: [u8; 32]) -> TxResult {
        let ix = ix_release(
            &self.verifier.pubkey(),
            &self.vault(),
            reference,
            wallet,
            &self.env.usdc_mint,
            &self.env.treasury,
        );
        let verifier = self.verifier.insecure_clone();
        self.env.send(ix, &[&verifier])
    }

    fn reward(&self, reference: [u8; 32]) -> Commission {
        self.env
            .anchor_account(&commission_pda(&self.vault(), &reference))
    }

    fn usdc_of(&self, wallet: &Pubkey) -> u64 {
        self.env
            .token_balance(&get_associated_token_address(wallet, &self.env.usdc_mint))
    }

    /// The vault's free and locked balances always add up to its token balance.
    fn assert_vault_balanced(&self) {
        let vault = self.env.shop(&self.sponsor.pubkey());
        let tokens = self.env.token_balance(&vault_pda(&self.vault()));
        assert_eq!(vault.free_balance + vault.locked_balance, tokens);
    }
}

#[test]
fn grossed_up_reward_pays_the_exact_amount_in_the_same_slot() {
    let mut s = Study::funded();
    let wallet = s.participant();

    s.allocate(&wallet.pubkey(), STUDY_A, GROSS).unwrap();
    s.assert_vault_balanced();
    s.pay_out(&wallet.pubkey(), STUDY_A).unwrap();

    assert_eq!(s.usdc_of(&wallet.pubkey()), REWARD);
    assert_eq!(s.env.token_balance(&s.env.treasury), GROSS - REWARD);
    assert_eq!(s.reward(STUDY_A).status, CommissionStatus::Released);
    let vault = s.env.shop(&s.sponsor.pubkey());
    assert_eq!(vault.free_balance, BUDGET - GROSS);
    assert_eq!(vault.locked_balance, 0);
    s.assert_vault_balanced();
}

#[test]
fn one_reward_per_wallet_per_study() {
    let mut s = Study::funded();
    let first = s.participant();
    let second = s.participant();
    s.allocate(&first.pubkey(), STUDY_A, GROSS).unwrap();
    s.pay_out(&first.pubkey(), STUDY_A).unwrap();

    assert_account_in_use(s.allocate(&first.pubkey(), STUDY_A, GROSS));
    assert_error(s.pay_out(&first.pubkey(), STUDY_A), PollinyError::NotLocked);
    assert_eq!(s.usdc_of(&first.pubkey()), REWARD);

    s.allocate(&first.pubkey(), STUDY_B, GROSS).unwrap();
    s.allocate(&second.pubkey(), [3u8; 32], GROSS).unwrap();
    s.assert_vault_balanced();
}

#[test]
fn payout_goes_only_to_the_allocated_wallet() {
    let mut s = Study::funded();
    let wallet = s.participant();
    let other = s.participant();
    s.allocate(&wallet.pubkey(), STUDY_A, GROSS).unwrap();

    assert_error(
        s.pay_out(&other.pubkey(), STUDY_A),
        AnchorError::ConstraintAddress,
    );

    s.pay_out(&wallet.pubkey(), STUDY_A).unwrap();
    assert_eq!(s.usdc_of(&wallet.pubkey()), REWARD);
}

#[test]
fn verifier_cannot_take_back_an_allocated_reward() {
    let mut s = Study::funded();
    let wallet = s.participant();
    s.allocate(&wallet.pubkey(), STUDY_A, GROSS).unwrap();

    let cancel = ix_cancel_commission(&s.verifier.pubkey(), &s.vault(), STUDY_A, GROSS);
    let verifier = s.verifier.insecure_clone();
    assert_error(s.env.send(cancel, &[&verifier]), PollinyError::HoldWindowPassed);

    s.pay_out(&wallet.pubkey(), STUDY_A).unwrap();
    assert_eq!(s.usdc_of(&wallet.pubkey()), REWARD);
}

#[test]
fn sponsor_cannot_withdraw_an_allocated_reward() {
    let mut s = Study::funded();
    let wallet = s.participant();
    s.allocate(&wallet.pubkey(), STUDY_A, GROSS).unwrap();

    let to = s.env.usdc_account(&s.sponsor.pubkey());
    let withdraw = ix_withdraw(
        &s.sponsor.pubkey(),
        &s.vault(),
        &s.env.usdc_mint,
        &to,
        BUDGET - GROSS + 1,
    );
    let sponsor = s.sponsor.insecure_clone();
    assert_error(
        s.env.send(withdraw, &[&sponsor]),
        PollinyError::InsufficientFreeBalance,
    );

    s.pay_out(&wallet.pubkey(), STUDY_A).unwrap();
    assert_eq!(s.usdc_of(&wallet.pubkey()), REWARD);
}

/// Why the backend checks the vault before it allocates (HTTP 402): an
/// underfunded allocation is recorded as Unfunded and can never be paid or
/// allocated again for that wallet and study.
#[test]
fn underfunded_allocation_burns_the_reward_reference() {
    let mut s = Study::funded();
    let wallet = s.participant();

    s.allocate(&wallet.pubkey(), STUDY_A, BUDGET + 1).unwrap();

    assert_eq!(s.reward(STUDY_A).status, CommissionStatus::Unfunded);
    let vault = s.env.shop(&s.sponsor.pubkey());
    assert_eq!((vault.free_balance, vault.locked_balance), (BUDGET, 0));
    assert_error(s.pay_out(&wallet.pubkey(), STUDY_A), PollinyError::NotLocked);
    assert_account_in_use(s.allocate(&wallet.pubkey(), STUDY_A, GROSS));
}

/// Gap: the program does not know a study's reward. The verifier key alone
/// bounds each allocation, up to the vault's whole free balance.
#[test]
fn program_does_not_cap_a_single_reward() {
    let mut s = Study::funded();
    let wallet = s.participant();

    s.allocate(&wallet.pubkey(), STUDY_A, BUDGET).unwrap();

    assert_eq!(s.reward(STUDY_A).amount, BUDGET);
    assert_eq!(s.env.shop(&s.sponsor.pubkey()).free_balance, 0);
}

/// Gap: the gross-up uses the fee read when the study was created, while the
/// program snapshots `Config.fee_bps` at allocation. A fee change in between
/// changes what the participant receives.
#[test]
fn fee_change_after_publish_changes_the_payout() {
    let mut s = Study::funded();
    let wallet = s.participant();
    let admin = s.env.admin.insecure_clone();
    let update = ix_update_config(&admin.pubkey(), &s.verifier.pubkey(), 300);
    s.env.send(update, &[&admin]).unwrap();

    s.allocate(&wallet.pubkey(), STUDY_A, GROSS).unwrap();
    s.pay_out(&wallet.pubkey(), STUDY_A).unwrap();

    assert_eq!(s.usdc_of(&wallet.pubkey()), 4_948_979);
}
