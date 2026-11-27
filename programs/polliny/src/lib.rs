pub mod errors;
pub mod instructions;
pub mod state;

use anchor_lang::prelude::*;

pub use instructions::*;
pub use state::*;

declare_id!("97tN7SVTjskDDehMgZWFC2VVN9uRvVH1XC7HT7cbRq4B");

#[program]
pub mod polliny {
    use super::*;

    pub fn init_config(ctx: Context<InitConfig>, attestor: Pubkey, fee_bps: u16) -> Result<()> {
        instructions::config::handle_init_config(ctx, attestor, fee_bps)
    }

    pub fn update_config(ctx: Context<UpdateConfig>, attestor: Pubkey, fee_bps: u16) -> Result<()> {
        instructions::config::handle_update_config(ctx, attestor, fee_bps)
    }

    pub fn create_shop(
        ctx: Context<CreateShop>,
        commission_bps: u16,
        hold_seconds: i64,
    ) -> Result<()> {
        instructions::shop::handle_create_shop(ctx, commission_bps, hold_seconds)
    }

    pub fn update_shop(
        ctx: Context<UpdateShop>,
        commission_bps: u16,
        hold_seconds: i64,
    ) -> Result<()> {
        instructions::shop::handle_update_shop(ctx, commission_bps, hold_seconds)
    }

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::shop::handle_deposit(ctx, amount)
    }

    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        instructions::shop::handle_withdraw(ctx, amount)
    }

    pub fn register_agent(ctx: Context<RegisterAgent>) -> Result<()> {
        instructions::agent::handle_register_agent(ctx)
    }

    pub fn lock_commission(
        ctx: Context<LockCommission>,
        order_ref: [u8; 32],
        order_subtotal: u64,
        amount: u64,
    ) -> Result<()> {
        instructions::commission::handle_lock_commission(ctx, order_ref, order_subtotal, amount)
    }

    pub fn cancel_commission(ctx: Context<CancelCommission>, refund_amount: u64) -> Result<()> {
        instructions::commission::handle_cancel_commission(ctx, refund_amount)
    }

    pub fn release(ctx: Context<Release>) -> Result<()> {
        instructions::commission::handle_release(ctx)
    }

    pub fn create_study(
        ctx: Context<CreateStudy>,
        study_id: [u8; 16],
        reward_units: u64,
        max_rewards: u32,
    ) -> Result<()> {
        instructions::study::handle_create_study(ctx, study_id, reward_units, max_rewards)
    }

    pub fn allocate_reward(ctx: Context<AllocateReward>, reward_ref: [u8; 32]) -> Result<()> {
        instructions::study::handle_allocate_reward(ctx, reward_ref)
    }

    pub fn close_study(ctx: Context<CloseStudy>) -> Result<()> {
        instructions::study::handle_close_study(ctx)
    }
}
