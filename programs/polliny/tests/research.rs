//! Research studies on chain: the sponsor reserves a study's budget out of
//! the vault (`create_study`), the verifier allocates the study's fixed reward
//! to a registered wallet (`allocate_reward`), anyone pays it out (`pay_reward`),
//! and the sponsor can return the unallocated budget (`close_study`).
#![allow(clippy::result_large_err)]

mod common;

use {
    anchor_lang::{
        error::ErrorCode as AnchorError, prelude::Pubkey,
        solana_program::instruction::Instruction,
    },
    anchor_spl::associated_token::get_associated_token_address,
    common::*,
    polliny::{
        errors::PollinyError,
        instructions::study::reward_ref,
        state::{Reward, RewardStatus, Study},
    },
    solana_keypair::Keypair,
    solana_signer::Signer,
};

const FEE_BPS: u16 = 200;
const REWARD: u64 = 5 * USDC;
/// Smallest amount whose payout at 200 bps is exactly `REWARD`.
const GROSS: u64 = 5_102_040;
const SLOTS: u32 = 3;
const BUDGET: u64 = 20 * USDC;
const STUDY_ID: [u8; 16] = [1u8; 16];

struct Run {
    env: TestEnv,
    sponsor: Keypair,
    verifier: Keypair,
}

impl Run {
    /// Config at 200 bps, a vault holding `BUDGET`, and no study yet.
    fn funded() -> Self {
        let mut env = TestEnv::with_config(FEE_BPS);
        let sponsor = env.open_vault();
        env.fund_vault(&sponsor, BUDGET);
        let verifier = env.attestor.insecure_clone();
        env.svm.airdrop(&verifier.pubkey(), 10_000_000_000).unwrap();
        Self {
            env,
            sponsor,
            verifier,
        }
    }

    /// `funded()` plus a study of `SLOTS` rewards of `REWARD`.
    fn with_study() -> Self {
        let mut run = Self::funded();
        run.create_study(STUDY_ID, REWARD, SLOTS).unwrap();
        run
    }

    fn vault(&self) -> Pubkey {
        reward_vault_pda(&self.sponsor.pubkey())
    }

    fn study_key(&self) -> Pubkey {
        study_pda(&self.vault(), &STUDY_ID)
    }

    fn study(&self) -> Study {
        self.env.anchor_account(&self.study_key())
    }

    fn create_study(&mut self, id: [u8; 16], reward: u64, slots: u32) -> TxResult {
        let ix = ix_create_study(&self.sponsor.pubkey(), id, reward, slots);
        let sponsor = self.sponsor.insecure_clone();
        self.env.send(ix, &[&sponsor])
    }

    fn participant(&mut self) -> Keypair {
        let wallet = self.env.funded_wallet();
        self.env
            .send(ix_register_participant(&wallet.pubkey()), &[&wallet])
            .unwrap();
        wallet
    }

    fn reference(&self, wallet: &Pubkey) -> [u8; 32] {
        reward_ref(&self.study_key(), wallet)
    }

    fn allocate_with(&mut self, signer: &Keypair, wallet: &Pubkey, reference: [u8; 32]) -> TxResult {
        let ix = ix_allocate_reward(&signer.pubkey(), &self.vault(), &self.study_key(), wallet, reference);
        self.env.send(ix, &[signer])
    }

    fn allocate(&mut self, wallet: &Pubkey) -> TxResult {
        let verifier = self.verifier.insecure_clone();
        let reference = self.reference(wallet);
        self.allocate_with(&verifier, wallet, reference)
    }

    fn pay_out(&mut self, wallet: &Pubkey) -> TxResult {
        let ix = ix_pay_reward(
            &self.verifier.pubkey(),
            &self.vault(),
            self.reference(wallet),
            wallet,
            &self.env.usdc_mint,
            &self.env.treasury,
        );
        let verifier = self.verifier.insecure_clone();
        self.env.send(ix, &[&verifier])
    }

    fn reward(&self, wallet: &Pubkey) -> Reward {
        self.env
            .anchor_account(&reward_pda(&self.vault(), &self.reference(wallet)))
    }

    fn usdc_of(&self, wallet: &Pubkey) -> u64 {
        self.env
            .token_balance(&get_associated_token_address(wallet, &self.env.usdc_mint))
    }

    fn close(&mut self) -> TxResult {
        let ix = ix_close_study(&self.sponsor.pubkey(), &self.study_key());
        let sponsor = self.sponsor.insecure_clone();
        self.env.send(ix, &[&sponsor])
    }

    /// Free, locked and every study's reserved budget add up to the vault's tokens.
    fn assert_books_balance(&self) {
        let vault = self.env.reward_vault(&self.sponsor.pubkey());
        let tokens = self.env.token_balance(&vault_token_pda(&self.vault()));
        let reserved = self
            .env
            .svm
            .get_account(&self.study_key())
            .map_or(0, |_| self.study().reserved_units);
        assert_eq!(vault.free_balance + vault.locked_balance + reserved, tokens);
    }
}

#[test]
fn create_study_reserves_the_grossed_up_budget() {
    let run = Run::with_study();

    let study = run.study();
    assert_eq!(study.reward_units, REWARD);
    assert_eq!(study.gross_units, GROSS);
    assert_eq!(study.fee_bps, FEE_BPS);
    assert_eq!(study.reserved_units, GROSS * u64::from(SLOTS));
    assert_eq!(
        run.env.reward_vault(&run.sponsor.pubkey()).free_balance,
        BUDGET - GROSS * u64::from(SLOTS)
    );
    run.assert_books_balance();
}

#[test]
fn create_study_needs_the_whole_budget_free() {
    let mut run = Run::funded();
    assert_error(
        run.create_study(STUDY_ID, REWARD, 4),
        PollinyError::InsufficientFreeBalance,
    );
    assert_error(run.create_study(STUDY_ID, 0, 1), PollinyError::InvalidStudy);
    assert_error(run.create_study(STUDY_ID, REWARD, 0), PollinyError::InvalidStudy);
}

#[test]
fn only_the_vault_owner_creates_a_study() {
    let mut run = Run::funded();
    let stranger = run.env.funded_wallet();
    let mut ix = ix_create_study(&run.sponsor.pubkey(), STUDY_ID, REWARD, 1);
    ix.accounts[0].pubkey = stranger.pubkey();
    assert_error(run.env.send(ix, &[&stranger]), PollinyError::Unauthorized);
}

#[test]
fn reward_pays_the_exact_amount_at_once() {
    let mut run = Run::with_study();
    let wallet = run.participant();

    run.allocate(&wallet.pubkey()).unwrap();
    run.assert_books_balance();
    run.pay_out(&wallet.pubkey()).unwrap();

    assert_eq!(run.usdc_of(&wallet.pubkey()), REWARD);
    assert_eq!(run.env.token_balance(&run.env.treasury), GROSS - REWARD);
    assert_eq!(run.reward(&wallet.pubkey()).status, RewardStatus::Paid);
    assert_eq!(run.study().rewards_allocated, 1);
    run.assert_books_balance();
}

#[test]
fn one_reward_per_wallet_per_study() {
    let mut run = Run::with_study();
    let wallet = run.participant();
    let other = run.participant();
    run.allocate(&wallet.pubkey()).unwrap();

    assert_account_in_use(run.allocate(&wallet.pubkey()));

    let verifier = run.verifier.insecure_clone();
    let made_up = [9u8; 32];
    assert_error(
        run.allocate_with(&verifier, &wallet.pubkey(), made_up),
        PollinyError::InvalidRewardRef,
    );
    let others_ref = run.reference(&other.pubkey());
    assert_error(
        run.allocate_with(&verifier, &wallet.pubkey(), others_ref),
        PollinyError::InvalidRewardRef,
    );
    assert_eq!(run.study().rewards_allocated, 1);
}

#[test]
fn a_full_study_allocates_nothing_more() {
    let mut run = Run::with_study();
    for _ in 0..SLOTS {
        let wallet = run.participant();
        run.allocate(&wallet.pubkey()).unwrap();
    }
    let late = run.participant();
    let sponsor = run.sponsor.insecure_clone();
    run.env.fund_vault(&sponsor, BUDGET);

    assert_error(run.allocate(&late.pubkey()), PollinyError::StudyFull);
    assert_eq!(run.study().reserved_units, 0);
    assert!(run.env.reward_vault(&run.sponsor.pubkey()).free_balance > GROSS);
}

#[test]
fn only_the_verifier_allocates() {
    let mut run = Run::with_study();
    let wallet = run.participant();
    let sponsor = run.sponsor.insecure_clone();
    let reference = run.reference(&wallet.pubkey());

    assert_error(
        run.allocate_with(&sponsor, &wallet.pubkey(), reference),
        PollinyError::Unauthorized,
    );
}

#[test]
fn an_unregistered_wallet_gets_no_reward() {
    let mut run = Run::with_study();
    let wallet = run.env.funded_wallet();

    assert_error(run.allocate(&wallet.pubkey()), PollinyError::ParticipantNotRegistered);
}

#[test]
fn fee_change_after_creation_keeps_the_promised_reward() {
    let mut run = Run::with_study();
    let wallet = run.participant();
    let admin = run.env.admin.insecure_clone();
    let update = ix_update_config(&admin.pubkey(), &run.verifier.pubkey(), 300);
    run.env.send(update, &[&admin]).unwrap();

    run.allocate(&wallet.pubkey()).unwrap();
    run.pay_out(&wallet.pubkey()).unwrap();

    assert_eq!(run.usdc_of(&wallet.pubkey()), REWARD);
}

#[test]
fn allocated_rewards_cannot_be_withdrawn() {
    let mut run = Run::with_study();
    let wallet = run.participant();
    run.allocate(&wallet.pubkey()).unwrap();

    let to = run.env.usdc_account(&run.sponsor.pubkey());
    let free = run.env.reward_vault(&run.sponsor.pubkey()).free_balance;
    let withdraw = ix_withdraw(&run.sponsor.pubkey(), &run.vault(), &run.env.usdc_mint, &to, free + 1);
    let sponsor = run.sponsor.insecure_clone();
    assert_error(
        run.env.send(withdraw, &[&sponsor]),
        PollinyError::InsufficientFreeBalance,
    );

    run.pay_out(&wallet.pubkey()).unwrap();
    assert_eq!(run.usdc_of(&wallet.pubkey()), REWARD);
}

#[test]
fn closing_returns_the_unallocated_budget_and_keeps_allocated_rewards() {
    let mut run = Run::with_study();
    let paid_later = run.participant();
    let too_late = run.participant();
    run.allocate(&paid_later.pubkey()).unwrap();

    run.close().unwrap();

    let study = run.study();
    assert!(study.closed);
    assert_eq!(study.reserved_units, 0);
    assert_eq!(
        run.env.reward_vault(&run.sponsor.pubkey()).free_balance,
        BUDGET - GROSS
    );
    assert_error(run.allocate(&too_late.pubkey()), PollinyError::StudyClosed);
    assert_error(run.close(), PollinyError::StudyClosed);
    run.assert_books_balance();

    run.pay_out(&paid_later.pubkey()).unwrap();
    assert_eq!(run.usdc_of(&paid_later.pubkey()), REWARD);
}

#[test]
fn retired_instructions_are_not_dispatched() {
    let mut run = Run::with_study();
    let verifier = run.verifier.insecure_clone();
    for discriminator in [
        [99, 228, 146, 227, 219, 125, 73, 168],
        [212, 246, 181, 124, 1, 92, 94, 23],
        [198, 28, 146, 6, 97, 168, 11, 87],
    ] {
        let ix = Instruction::new_with_bytes(polliny::ID, &discriminator, vec![]);
        assert_error(run.env.send(ix, &[&verifier]), AnchorError::InstructionFallbackNotFound);
    }
}
