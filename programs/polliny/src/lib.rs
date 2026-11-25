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
}
