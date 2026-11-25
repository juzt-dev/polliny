#![allow(clippy::result_large_err)]

mod common;

use {
    anchor_lang::{prelude::Pubkey, solana_program::instruction::Instruction, AccountSerialize},
    common::*,
    polliny::{
        errors::PollinyError,
        state::{Commission, CommissionStatus},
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
    /// A shop with `free` USDC deposited, an attestor with fee money, and one
    /// registered agent whose order `ORDER` is locked (or Unfunded if `free` is short).
    fn with_locked(free: u64) -> Self {
        let mut env = TestEnv::with_config(200);
        let shop_authority = env.create_shop(1_000, HOLD);
        env.fund_shop(&shop_authority, free);
        let attestor = env.attestor.pubkey();
        env.svm.airdrop(&attestor, 10_000_000_000).unwrap();
        let agent = env.funded_wallet();
        env.send(ix_register_agent(&agent.pubkey()), &[&agent])
            .unwrap();

        let attestor = env.attestor.insecure_clone();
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

    fn cancel_ix(&self, signer: &Keypair, refund: u64) -> Instruction {
        ix_cancel_commission(&signer.pubkey(), &self.shop_key(), ORDER, refund)
    }

    fn cancel(&mut self, refund: u64) -> TxResult {
        let attestor = self.env.attestor.insecure_clone();
        let ix = self.cancel_ix(&attestor, refund);
        self.env.send(ix, &[&attestor])
    }

    fn commission(&self) -> Commission {
        self.env
            .anchor_account(&commission_pda(&self.shop_key(), &ORDER))
    }

    /// Overwrites the stored status, standing in for instructions that do not exist yet.
    fn force_status(&mut self, status: CommissionStatus) {
        let address = commission_pda(&self.shop_key(), &ORDER);
        let mut commission = self.commission();
        commission.status = status;
        let mut account = self.env.svm.get_account(&address).unwrap();
        let mut data = Vec::new();
        commission.try_serialize(&mut data).unwrap();
        account.data[..data.len()].copy_from_slice(&data);
        self.env.svm.set_account(address, account).unwrap();
    }
}

#[test]
fn full_cancel_returns_budget() {
    let mut f = Fixture::with_locked(20 * USDC);

    f.cancel(SUBTOTAL).unwrap();

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, 20 * USDC);
    assert_eq!(shop.locked_balance, 0);
    assert_eq!(shop.orders_cancelled, 1);
    assert_eq!(shop.orders_locked, 1);
    assert_eq!(f.commission().status, CommissionStatus::Cancelled);
    // Only bookkeeping moved; the tokens never left the vault.
    assert_eq!(f.env.token_balance(&vault_pda(&f.shop_key())), 20 * USDC);
}

#[test]
fn refund_above_subtotal_is_a_full_cancel() {
    let mut f = Fixture::with_locked(20 * USDC);

    f.cancel(SUBTOTAL + 1).unwrap();

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, 20 * USDC);
    assert_eq!(shop.locked_balance, 0);
    assert_eq!(f.commission().status, CommissionStatus::Cancelled);
}

#[test]
fn partial_refund_reduces_proportionally() {
    let mut f = Fixture::with_locked(20 * USDC);
    let unlock_ts = f.commission().unlock_ts;

    f.cancel(5_000_000).unwrap();

    let c = f.commission();
    assert_eq!(c.amount, 2_250_000);
    assert_eq!(c.order_subtotal, 15_000_000);
    assert_eq!(c.status, CommissionStatus::Locked);
    assert_eq!(c.unlock_ts, unlock_ts);

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, 17_750_000);
    assert_eq!(shop.locked_balance, 2_250_000);
    assert_eq!(shop.orders_cancelled, 0);
}

#[test]
fn partial_refund_rounds_down() {
    let mut f = Fixture::with_locked(20 * USDC);

    // 3_000_000 * (20_000_000 - 1) / 20_000_000 = 2_999_999.85 -> 2_999_999
    f.cancel(1).unwrap();

    let c = f.commission();
    assert_eq!(c.amount, 2_999_999);
    assert_eq!(c.order_subtotal, SUBTOTAL - 1);
    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, 17 * USDC + 1);
    assert_eq!(shop.locked_balance, 2_999_999);
}

#[test]
fn successive_partial_refunds_then_full_cancel() {
    let mut f = Fixture::with_locked(20 * USDC);

    f.cancel(10_000_000).unwrap();
    assert_eq!(f.commission().amount, 1_500_000);
    f.cancel(5_000_000).unwrap();
    let c = f.commission();
    assert_eq!(c.amount, 750_000);
    assert_eq!(c.order_subtotal, 5_000_000);

    f.cancel(5_000_000).unwrap();
    assert_eq!(f.commission().status, CommissionStatus::Cancelled);
    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, 20 * USDC);
    assert_eq!(shop.locked_balance, 0);
    assert_eq!(shop.orders_cancelled, 1);
}

#[test]
fn zero_refund_is_invalid() {
    let mut f = Fixture::with_locked(20 * USDC);

    assert_error(f.cancel(0), PollinyError::InvalidRefund);

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.locked_balance, AMOUNT);
    assert_eq!(f.commission().status, CommissionStatus::Locked);
}

#[test]
fn cancel_non_locked_fails() {
    // Cancelled: a second cancel is rejected.
    let mut f = Fixture::with_locked(20 * USDC);
    f.cancel(SUBTOTAL).unwrap();
    assert_error(f.cancel(SUBTOTAL), PollinyError::NotLocked);
    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, 20 * USDC);
    assert_eq!(shop.orders_cancelled, 1);

    // Released (set directly until the release instruction exists).
    let mut f = Fixture::with_locked(20 * USDC);
    f.force_status(CommissionStatus::Released);
    assert_error(f.cancel(SUBTOTAL), PollinyError::NotLocked);
    assert_eq!(
        f.env.shop(&f.shop_authority.pubkey()).locked_balance,
        AMOUNT
    );

    // Unfunded: the shop could not cover the commission when it was attested.
    let mut f = Fixture::with_locked(USDC);
    assert_eq!(f.commission().status, CommissionStatus::Unfunded);
    assert_error(f.cancel(SUBTOTAL), PollinyError::NotLocked);
    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, USDC);
    assert_eq!(shop.locked_balance, 0);
    assert_eq!(shop.orders_cancelled, 0);
}

#[test]
fn cancel_requires_attestor() {
    let mut f = Fixture::with_locked(20 * USDC);
    let stranger = f.env.funded_wallet();
    let ix = f.cancel_ix(&stranger, SUBTOTAL);
    assert_error(f.env.send(ix, &[&stranger]), PollinyError::Unauthorized);

    // The shop authority is not the attestor either.
    let authority = f.shop_authority.insecure_clone();
    let ix = f.cancel_ix(&authority, SUBTOTAL);
    assert_error(f.env.send(ix, &[&authority]), PollinyError::Unauthorized);

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.locked_balance, AMOUNT);
    assert_eq!(f.commission().status, CommissionStatus::Locked);
}

#[test]
fn cancel_after_hold_window_fails() {
    let mut f = Fixture::with_locked(20 * USDC);
    let unlock_ts = f.commission().unlock_ts;
    f.env.warp(unlock_ts - f.env.now());
    assert_eq!(f.env.now(), unlock_ts);

    assert_error(f.cancel(SUBTOTAL), PollinyError::HoldWindowPassed);

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.locked_balance, AMOUNT);
    assert_eq!(f.commission().status, CommissionStatus::Locked);

    // At the same instant the agent can release.
    let agent = f.agent.insecure_clone();
    let release = ix_release(
        &agent.pubkey(),
        &f.shop_key(),
        ORDER,
        &agent.pubkey(),
        &f.env.usdc_mint,
        &f.env.treasury,
    );
    f.env.send(release, &[&agent]).unwrap();
    assert_eq!(f.commission().status, CommissionStatus::Released);
}

#[test]
fn cancel_just_before_hold_window_succeeds() {
    let mut f = Fixture::with_locked(20 * USDC);
    let unlock_ts = f.commission().unlock_ts;
    f.env.warp(unlock_ts - 1 - f.env.now());
    assert_eq!(f.env.now(), unlock_ts - 1);

    f.cancel(5_000_000).unwrap();

    let c = f.commission();
    assert_eq!(c.amount, 2_250_000);
    assert_eq!(c.status, CommissionStatus::Locked);
}
