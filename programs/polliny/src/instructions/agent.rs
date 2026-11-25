use anchor_lang::prelude::*;

use crate::state::Agent;

#[derive(Accounts)]
pub struct RegisterAgent<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    #[account(
        init,
        payer = wallet,
        space = 8 + Agent::INIT_SPACE,
        seeds = [Agent::SEED, wallet.key().as_ref()],
        bump
    )]
    pub agent: Account<'info, Agent>,
    pub system_program: Program<'info, System>,
}

pub fn handle_register_agent(ctx: Context<RegisterAgent>) -> Result<()> {
    ctx.accounts.agent.set_inner(Agent {
        wallet: ctx.accounts.wallet.key(),
        created_at: Clock::get()?.unix_timestamp,
        orders: 0,
        amount_earned: 0,
        bump: ctx.bumps.agent,
    });
    Ok(())
}
