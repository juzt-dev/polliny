#![allow(clippy::result_large_err)]

mod common;

use {
    common::*,
    polliny::{
        errors::PollinyError,
        state::{Agent, Commission, CommissionStatus},
    },
    solana_keypair::Keypair,
    solana_signer::Signer,
};

const HOLD: i64 = 3 * 24 * 60 * 60;

struct Fixture {
    env: TestEnv,
    shop_authority: Keypair,
    agent: Keypair,
}

impl Fixture {
    fn new(free: u64) -> Self {
        let mut env = TestEnv::with_config(200);
        let shop_authority = env.create_shop(1_000, HOLD);
        if free > 0 {
            env.fund_shop(&shop_authority, free);
        }
        let agent = env.funded_wallet();
        env.send(ix_register_agent(&agent.pubkey()), &[&agent])
            .unwrap();
        Self {
            env,
            shop_authority,
            agent,
        }
    }

    fn shop_key(&self) -> anchor_lang::prelude::Pubkey {
        shop_pda(&self.shop_authority.pubkey())
    }

    fn lock_ix(
        &self,
        signer: &Keypair,
        order_ref: [u8; 32],
        subtotal: u64,
        amount: u64,
    ) -> anchor_lang::solana_program::instruction::Instruction {
        ix_lock_commission(
            &signer.pubkey(),
            &self.shop_key(),
            &self.agent.pubkey(),
            order_ref,
            subtotal,
            amount,
        )
    }

    fn lock(&mut self, order_ref: [u8; 32], subtotal: u64, amount: u64) -> TxResult {
        let attestor = self.env.attestor.insecure_clone();
        let ix = self.lock_ix(&attestor, order_ref, subtotal, amount);
        self.env.send(ix, &[&attestor])
    }

    fn commission(&self, order_ref: &[u8; 32]) -> Commission {
        self.env
            .anchor_account(&commission_pda(&self.shop_key(), order_ref))
    }
}

/// The attestor pays for its own transactions in these tests.
fn fund_attestor(env: &mut TestEnv) {
    let attestor = env.attestor.pubkey();
    env.svm.airdrop(&attestor, 10_000_000_000).unwrap();
}

#[test]
fn register_agent_is_permissionless() {
    let mut env = TestEnv::with_config(200);
    let wallet = env.funded_wallet();
    let now = env.now();

    env.send(ix_register_agent(&wallet.pubkey()), &[&wallet])
        .unwrap();
    let agent: Agent = env.anchor_account(&agent_pda(&wallet.pubkey()));
    assert_eq!(agent.wallet, wallet.pubkey());
    assert_eq!(agent.created_at, now);
    assert_eq!(agent.orders, 0);
    assert_eq!(agent.amount_earned, 0);

    let again = ix_register_agent(&wallet.pubkey());
    assert_account_in_use(env.send(again, &[&wallet]));
}

#[test]
fn lock_moves_free_to_locked() {
    let mut f = Fixture::new(20 * USDC);
    fund_attestor(&mut f.env);
    let now = f.env.now();
    let order_ref = [7u8; 32];

    f.lock(order_ref, 30 * USDC, 3 * USDC).unwrap();

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, 17_000_000);
    assert_eq!(shop.locked_balance, 3_000_000);
    assert_eq!(shop.orders_locked, 1);
    assert_eq!(shop.orders_unfunded, 0);

    let agent: Agent = f.env.anchor_account(&agent_pda(&f.agent.pubkey()));
    assert_eq!(agent.orders, 1);

    let c = f.commission(&order_ref);
    assert_eq!(c.shop, f.shop_key());
    assert_eq!(c.agent, f.agent.pubkey());
    assert_eq!(c.order_ref, order_ref);
    assert_eq!(c.order_subtotal, 30 * USDC);
    assert_eq!(c.amount, 3 * USDC);
    assert_eq!(c.fee_bps, 200);
    assert_eq!(c.status, CommissionStatus::Locked);
    assert_eq!(c.locked_at, now);
    assert_eq!(c.unlock_ts, now + HOLD);

    // Funds stay in the vault; only the bookkeeping moved.
    assert_eq!(f.env.token_balance(&vault_pda(&f.shop_key())), 20 * USDC);
}

#[test]
fn lock_requires_attestor() {
    let mut f = Fixture::new(20 * USDC);
    let stranger = f.env.funded_wallet();
    let ix = f.lock_ix(&stranger, [1u8; 32], 30 * USDC, 3 * USDC);
    assert_error(f.env.send(ix, &[&stranger]), PollinyError::Unauthorized);

    // The shop authority is not the attestor either.
    let authority = f.shop_authority.insecure_clone();
    let ix = f.lock_ix(&authority, [1u8; 32], 30 * USDC, 3 * USDC);
    assert_error(f.env.send(ix, &[&authority]), PollinyError::Unauthorized);

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, 20 * USDC);
    assert_eq!(shop.orders_locked, 0);
}

#[test]
fn lock_unregistered_agent_fails() {
    let mut f = Fixture::new(20 * USDC);
    fund_attestor(&mut f.env);
    let stranger = f.env.funded_wallet();
    let attestor = f.env.attestor.insecure_clone();

    let ix = ix_lock_commission(
        &attestor.pubkey(),
        &f.shop_key(),
        &stranger.pubkey(),
        [2u8; 32],
        30 * USDC,
        3 * USDC,
    );
    assert_error(
        f.env.send(ix, &[&attestor]),
        PollinyError::AgentNotRegistered,
    );
    assert_eq!(f.env.shop(&f.shop_authority.pubkey()).orders_locked, 0);
}

#[test]
fn lock_unfunded_records_unfunded() {
    let mut f = Fixture::new(USDC);
    fund_attestor(&mut f.env);
    let order_ref = [3u8; 32];

    f.lock(order_ref, 30 * USDC, 3 * USDC).unwrap();

    let c = f.commission(&order_ref);
    assert_eq!(c.status, CommissionStatus::Unfunded);
    assert_eq!(c.fee_bps, 200);
    assert_eq!(c.order_subtotal, 30 * USDC);
    assert_eq!(c.amount, 3 * USDC);

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, USDC);
    assert_eq!(shop.locked_balance, 0);
    assert_eq!(shop.orders_unfunded, 1);
    assert_eq!(shop.orders_locked, 0);

    let agent: Agent = f.env.anchor_account(&agent_pda(&f.agent.pubkey()));
    assert_eq!(agent.orders, 0);
}

#[test]
fn lock_same_order_twice_fails() {
    let mut f = Fixture::new(20 * USDC);
    fund_attestor(&mut f.env);
    let order_ref = [4u8; 32];

    f.lock(order_ref, 30 * USDC, 3 * USDC).unwrap();
    assert_account_in_use(f.lock(order_ref, 30 * USDC, 3 * USDC));

    let shop = f.env.shop(&f.shop_authority.pubkey());
    assert_eq!(shop.free_balance, 17 * USDC);
    assert_eq!(shop.orders_locked, 1);
}
