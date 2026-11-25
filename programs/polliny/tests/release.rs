#![allow(clippy::result_large_err)]

mod common;

use {
    anchor_lang::prelude::Pubkey,
    anchor_spl::associated_token::get_associated_token_address,
    common::*,
    polliny::{
        errors::PollinyError,
        state::{Agent, Commission, CommissionStatus},
    },
    solana_keypair::Keypair,
    solana_signer::Signer,
};

const HOLD: i64 = 3 * 24 * 60 * 60;
const SUBTOTAL: u64 = 20_000_000;
const AMOUNT: u64 = 3_000_000;
const ORDER: [u8; 32] = [9u8; 32];

struct Fixture {
    env: TestEnv,
    shop_authority: Keypair,
    agent: Keypair,
}

impl Fixture {
    /// Fee 200 bps, a funded shop, one registered agent and a locked `ORDER`.
    fn with_locked() -> Self {
        let mut env = TestEnv::with_config(200);
        let shop_authority = env.create_shop(1_000, HOLD);
        env.fund_shop(&shop_authority, 20 * USDC);
        let attestor = env.attestor.insecure_clone();
        env.svm.airdrop(&attestor.pubkey(), 10_000_000_000).unwrap();
        let agent = env.funded_wallet();
        env.send(ix_register_agent(&agent.pubkey()), &[&agent])
            .unwrap();
        let lock = ix_lock_commission(
            &attestor.pubkey(),
            &shop_pda(&shop_authority.pubkey()),
            &agent.pubkey(),
            ORDER,
            SUBTOTAL,
            AMOUNT,
        );
        env.send(lock, &[&attestor]).unwrap();
        Self {
            env,
            shop_authority,
            agent,
        }
    }

    fn shop_key(&self) -> Pubkey {
        shop_pda(&self.shop_authority.pubkey())
    }

    fn agent_ata(&self) -> Pubkey {
        get_associated_token_address(&self.agent.pubkey(), &self.env.usdc_mint)
    }

    fn release_ix(&self, payer: &Keypair) -> anchor_lang::solana_program::instruction::Instruction {
        ix_release(
            &payer.pubkey(),
            &self.shop_key(),
            ORDER,
            &self.agent.pubkey(),
            &self.env.usdc_mint,
            &self.env.treasury,
        )
    }

    fn release_by(&mut self, payer: &Keypair) -> TxResult {
        let ix = self.release_ix(payer);
        self.env.send(ix, &[payer])
    }

    /// Released by the agent itself.
    fn release(&mut self) -> TxResult {
        let agent = self.agent.insecure_clone();
        self.release_by(&agent)
    }

    fn commission(&self) -> Commission {
        self.env
            .anchor_account(&commission_pda(&self.shop_key(), &ORDER))
    }

    fn agent_account(&self) -> Agent {
        self.env.anchor_account(&agent_pda(&self.agent.pubkey()))
    }

    fn partial_refund(&mut self, refund: u64) {
        let attestor = self.env.attestor.insecure_clone();
        let ix = ix_cancel_commission(&attestor.pubkey(), &self.shop_key(), ORDER, refund);
        self.env.send(ix, &[&attestor]).unwrap();
    }
}

#[test]
fn release_before_unlock_fails() {
    let mut f = Fixture::with_locked();
    f.env.warp(HOLD - 1);

    assert_error(f.release(), PollinyError::StillHeld);

    assert_eq!(f.commission().status, CommissionStatus::Locked);
    assert_eq!(f.env.token_balance(&f.env.treasury), 0);
    assert_eq!(
        f.env.shop(&f.shop_authority.pubkey()).locked_balance,
        AMOUNT
    );
}

#[test]
fn release_after_unlock_pays_agent_and_fee() {
    let mut f = Fixture::with_locked();
    f.env.warp(HOLD);

    f.release().unwrap();

    assert_eq!(f.env.token_balance(&f.agent_ata()), 2_940_000);
    assert_eq!(f.env.token_balance(&f.env.treasury), 60_000);
    assert_eq!(f.env.token_balance(&vault_pda(&f.shop_key())), 17_000_000);
    assert_eq!(f.commission().status, CommissionStatus::Released);

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.locked_balance, 0);
    assert_eq!(shop.free_balance, 17_000_000);
    assert_eq!(shop.amount_released, AMOUNT);
    // Cumulative: release does not change the locked-orders counter.
    assert_eq!(shop.orders_locked, 1);

    let agent = f.agent_account();
    assert_eq!(agent.amount_earned, 2_940_000);
    // Already counted at lock.
    assert_eq!(agent.orders, 1);
}

#[test]
fn release_by_third_party_works() {
    let mut f = Fixture::with_locked();
    f.env.warp(HOLD);
    let stranger = f.env.funded_wallet();

    f.release_by(&stranger).unwrap();

    assert_eq!(f.env.token_balance(&f.agent_ata()), 2_940_000);
    assert_eq!(f.env.token_balance(&f.env.treasury), 60_000);
    // The stranger owns nothing of the payout.
    let stranger_ata = get_associated_token_address(&stranger.pubkey(), &f.env.usdc_mint);
    assert!(f.env.svm.get_account(&stranger_ata).is_none());
}

#[test]
fn release_uses_fee_snapshotted_at_lock() {
    let mut f = Fixture::with_locked();
    assert_eq!(f.commission().fee_bps, 200);
    // The admin raises the platform fee to 100% after the commission is locked.
    let admin = f.env.admin.insecure_clone();
    let attestor = f.env.attestor.pubkey();
    let ix = ix_update_config(&admin.pubkey(), &attestor, 10_000);
    f.env.send(ix, &[&admin]).unwrap();
    assert_eq!(f.env.config().fee_bps, 10_000);
    f.env.warp(HOLD);

    f.release().unwrap();

    assert_eq!(f.env.token_balance(&f.agent_ata()), 2_940_000);
    assert_eq!(f.env.token_balance(&f.env.treasury), 60_000);
    assert_eq!(f.agent_account().amount_earned, 2_940_000);
}

#[test]
fn release_twice_fails() {
    let mut f = Fixture::with_locked();
    f.env.warp(HOLD);
    f.release().unwrap();

    assert_error(f.release(), PollinyError::NotLocked);

    assert_eq!(f.env.token_balance(&f.agent_ata()), 2_940_000);
    assert_eq!(f.env.token_balance(&f.env.treasury), 60_000);
    assert_eq!(f.agent_account().amount_earned, 2_940_000);
}

#[test]
fn release_after_partial_refund_uses_reduced_amount() {
    let mut f = Fixture::with_locked();
    f.partial_refund(5_000_000);
    assert_eq!(f.commission().amount, 2_250_000);
    f.env.warp(HOLD);

    f.release().unwrap();

    assert_eq!(f.env.token_balance(&f.agent_ata()), 2_205_000);
    assert_eq!(f.env.token_balance(&f.env.treasury), 45_000);
    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.locked_balance, 0);
    assert_eq!(shop.free_balance, 17_750_000);
    assert_eq!(shop.amount_released, 2_250_000);
    assert_eq!(f.agent_account().amount_earned, 2_205_000);
}

#[test]
fn release_of_zero_amount_commission_succeeds() {
    let mut f = Fixture::with_locked();
    // 3_000_000 * 1 / 20_000_000 rounds down to 0.
    f.partial_refund(SUBTOTAL - 1);
    assert_eq!(f.commission().amount, 0);
    f.env.warp(HOLD);

    f.release().unwrap();

    assert_eq!(f.commission().status, CommissionStatus::Released);
    assert_eq!(f.env.token_balance(&f.agent_ata()), 0);
    assert_eq!(f.env.token_balance(&f.env.treasury), 0);
    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.locked_balance, 0);
    assert_eq!(shop.amount_released, 0);
    assert_eq!(f.agent_account().amount_earned, 0);
}

#[test]
fn release_to_a_foreign_token_account_fails() {
    let mut f = Fixture::with_locked();
    f.env.warp(HOLD);
    let thief = f.env.funded_wallet();
    let thief_ata = f.env.usdc_account(&thief.pubkey());

    let mut ix = f.release_ix(&thief);
    let agent_ata = f.agent_ata();
    let meta = ix
        .accounts
        .iter_mut()
        .find(|m| m.pubkey == agent_ata)
        .expect("agent token account in the instruction");
    meta.pubkey = thief_ata;

    assert!(f.env.send(ix, &[&thief]).is_err());

    assert_eq!(f.env.token_balance(&thief_ata), 0);
    assert_eq!(f.commission().status, CommissionStatus::Locked);
}

#[test]
fn release_non_locked_commission_fails() {
    // Cancelled.
    let mut f = Fixture::with_locked();
    f.partial_refund(SUBTOTAL);
    f.env.warp(HOLD);
    assert_error(f.release(), PollinyError::NotLocked);
    assert_eq!(f.env.token_balance(&f.env.treasury), 0);
}
