use anchor_lang::prelude::*;

use crate::state::Participant;

#[derive(Accounts)]
pub struct RegisterParticipant<'info> {
    #[account(mut)]
    pub wallet: Signer<'info>,
    #[account(
        init,
        payer = wallet,
        space = 8 + Participant::INIT_SPACE,
        seeds = [Participant::SEED, wallet.key().as_ref()],
        bump
    )]
    pub participant: Account<'info, Participant>,
    pub system_program: Program<'info, System>,
}

pub fn handle_register_participant(ctx: Context<RegisterParticipant>) -> Result<()> {
    ctx.accounts.participant.set_inner(Participant {
        wallet: ctx.accounts.wallet.key(),
        created_at: Clock::get()?.unix_timestamp,
        rewards_allocated: 0,
        amount_earned: 0,
        bump: ctx.bumps.participant,
    });
    Ok(())
}
