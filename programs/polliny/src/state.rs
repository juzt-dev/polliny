use anchor_lang::prelude::*;

/// Basis-point denominator: 10_000 bps = 100%.
pub const BPS_DENOMINATOR: u16 = 10_000;

/// Global program settings, one per deployment.
#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    /// Backend signer allowed to allocate study rewards.
    pub attestor: Pubkey,
    /// Platform fee taken from each paid reward.
    pub fee_bps: u16,
    /// USDC token account that receives platform fees.
    pub treasury: Pubkey,
    pub usdc_mint: Pubkey,
    pub bump: u8,
}

impl Config {
    pub const SEED: &'static [u8] = b"config";
}

/// A sponsor's USDC budget. Keep the discriminator and layout of deployed accounts.
#[account(discriminator = [57, 31, 123, 216, 254, 72, 11, 77])]
#[derive(InitSpace)]
pub struct RewardVault {
    pub authority: Pubkey,
    /// Reserved bytes in the deployed layout.
    pub reserved_terms: [u8; 10],
    /// Vault tokens the sponsor may withdraw or reserve for studies.
    pub free_balance: u64,
    /// Vault tokens allocated to participants but not yet paid.
    pub locked_balance: u64,
    pub rewards_allocated: u64,
    pub reserved_counters: [u8; 16],
    pub amount_released: u64,
    pub bump: u8,
    pub vault_bump: u8,
}

impl RewardVault {
    pub const SEED: &'static [u8] = b"shop";
    pub const VAULT_SEED: &'static [u8] = b"vault";
}

/// A registered participant wallet and its reward totals.
#[account(discriminator = [47, 166, 112, 147, 155, 197, 86, 7])]
#[derive(InitSpace)]
pub struct Participant {
    pub wallet: Pubkey,
    pub created_at: i64,
    /// Rewards allocated to this wallet.
    pub rewards_allocated: u64,
    pub amount_earned: u64,
    pub bump: u8,
}

impl Participant {
    pub const SEED: &'static [u8] = b"agent";
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Copy, PartialEq, Eq, Debug, InitSpace)]
pub enum RewardStatus {
    Allocated,
    // Preserve the deployed enum's ordinal positions.
    Reserved1,
    Paid,
    Reserved3,
}

/// One allocation, keyed by the sponsor's reward vault and reward reference.
#[account(discriminator = [152, 254, 124, 223, 255, 105, 124, 133])]
#[derive(InitSpace)]
pub struct Reward {
    pub reward_vault: Pubkey,
    /// Participant wallet that receives the reward.
    pub participant: Pubkey,
    pub reference: [u8; 32],
    pub reward_units: u64,
    pub amount: u64,
    /// Snapshotted fee so later config changes cannot affect an existing allocation.
    pub fee_bps: u16,
    pub status: RewardStatus,
    pub allocated_at: i64,
    /// Earliest payout time stored on the allocation.
    pub payable_at: i64,
    pub bump: u8,
}

impl Reward {
    pub const SEED: &'static [u8] = b"commission";
}

/// A research study's reward budget, reserved out of the sponsor's vault.
#[account]
#[derive(InitSpace)]
pub struct Study {
    pub reward_vault: Pubkey,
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
