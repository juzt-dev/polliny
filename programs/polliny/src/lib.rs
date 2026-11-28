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

    // Keep the wire format so existing clients can still open a reward vault.
    #[instruction(discriminator = [83, 215, 157, 151, 185, 162, 84, 154])]
    pub fn open_reward_vault(ctx: Context<OpenRewardVault>, _reserved: [u8; 10]) -> Result<()> {
        instructions::vault::handle_open_reward_vault(ctx)
    }

    pub fn deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
        instructions::vault::handle_deposit(ctx, amount)
    }

    pub fn withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
        instructions::vault::handle_withdraw(ctx, amount)
    }

    #[instruction(discriminator = [135, 157, 66, 195, 2, 113, 175, 30])]
    pub fn register_participant(ctx: Context<RegisterParticipant>) -> Result<()> {
        instructions::participant::handle_register_participant(ctx)
    }

    #[instruction(discriminator = [253, 249, 15, 206, 28, 127, 193, 241])]
    pub fn pay_reward(ctx: Context<PayReward>) -> Result<()> {
        instructions::reward::handle_pay_reward(ctx)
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
