use anchor_lang::prelude::*;

/// Basis-point denominator: 10_000 bps = 100%.
pub const BPS_DENOMINATOR: u16 = 10_000;

/// Global program settings, one per deployment.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    /// Backend signer allowed to lock and cancel commissions.
    pub attestor: Pubkey,
    /// Platform fee taken from each released commission.
    pub fee_bps: u16,
    /// USDC token account that receives platform fees.
    pub treasury: Pubkey,
    pub usdc_mint: Pubkey,
    pub bump: u8,
}

impl Config {
    pub const SEED: &'static [u8] = b"config";
}

/// A merchant's commission budget and reputation counters.
#[account]
#[derive(InitSpace)]
pub struct Shop {
    pub authority: Pubkey,
    pub commission_bps: u16,
    /// Seconds a locked commission waits before it can be released.
    pub hold_seconds: i64,
    /// Vault tokens the shop may withdraw or lock for new commissions.
    pub free_balance: u64,
    /// Vault tokens reserved for commissions not yet released or cancelled.
    pub locked_balance: u64,
    pub orders_locked: u64,
    pub orders_cancelled: u64,
    pub orders_unfunded: u64,
    pub amount_released: u64,
    pub bump: u8,
    pub vault_bump: u8,
}

impl Shop {
    pub const SEED: &'static [u8] = b"shop";
    pub const VAULT_SEED: &'static [u8] = b"vault";
}

/// A registered agent wallet and its earnings counters.
#[account]
#[derive(InitSpace)]
pub struct Agent {
    pub wallet: Pubkey,
    pub created_at: i64,
    /// Orders locked for this agent (unfunded orders excluded).
    pub orders: u64,
    pub amount_earned: u64,
    pub bump: u8,
}

impl Agent {
    pub const SEED: &'static [u8] = b"agent";
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum CommissionStatus {
    Locked,
    Cancelled,
    Released,
    /// The shop could not cover the commission when the order was attested.
    Unfunded,
}

/// One attested order's commission, keyed by shop and order reference.
#[account]
#[derive(InitSpace)]
pub struct Commission {
    pub shop: Pubkey,
    /// Agent wallet that earns the commission.
    pub agent: Pubkey,
    pub order_ref: [u8; 32],
    pub order_subtotal: u64,
    pub amount: u64,
    /// Platform fee snapshotted from `Config` at lock time, so later config
    /// changes cannot touch commissions that are already locked.
    pub fee_bps: u16,
    pub status: CommissionStatus,
    pub locked_at: i64,
    pub unlock_ts: i64,
    pub bump: u8,
}

impl Commission {
    pub const SEED: &'static [u8] = b"commission";
}

/// A research study's reward budget, reserved out of the sponsor's shop vault.
/// Rewards of a study are Commission accounts with a fixed amount, so the
/// existing `release` pays them out.
#[account]
#[derive(InitSpace)]
pub struct Study {
    pub shop: Pubkey,
    pub study_id: [u8; 16],
    /// What each participant receives.
    pub reward_units: u64,
    /// What each allocation locks: the reward plus the fee at `fee_bps`.
    pub gross_units: u64,
    /// `Config.fee_bps` when the study was created; every reward pays at this fee.
    pub fee_bps: u16,
    pub max_rewards: u32,
    pub rewards_allocated: u32,
    /// Vault tokens still held for this study's unallocated rewards.
    pub reserved_units: u64,
    pub closed: bool,
    pub bump: u8,
}

impl Study {
    pub const SEED: &'static [u8] = b"study";
    pub const REWARD_REF_DOMAIN: &'static [u8] = b"research";
}
