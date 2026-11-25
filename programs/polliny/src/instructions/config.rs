use anchor_lang::prelude::*;
use anchor_spl::token::{Mint, TokenAccount};

use crate::errors::PollinyError;
use crate::program::Polliny;
use crate::state::{Config, BPS_DENOMINATOR};

/// Only the program's upgrade authority (the deployer) may create the Config,
/// so nobody can front-run it after deploy and pick the attestor or treasury.
#[derive(Accounts)]
pub struct InitConfig<'info> {
    #[account(mut)]
    pub admin: Signer<'info>,
    #[account(
        init,
        payer = admin,
        space = 8 + Config::INIT_SPACE,
        seeds = [Config::SEED],
        bump
    )]
    pub config: Account<'info, Config>,
    pub usdc_mint: Account<'info, Mint>,
    #[account(token::mint = usdc_mint)]
    pub treasury: Account<'info, TokenAccount>,
    #[account(
        constraint = program.programdata_address()? == Some(program_data.key())
            @ PollinyError::Unauthorized
    )]
    pub program: Program<'info, Polliny>,
    #[account(
        constraint = program_data.upgrade_authority_address == Some(admin.key())
            @ PollinyError::Unauthorized
    )]
    pub program_data: Account<'info, ProgramData>,
    pub system_program: Program<'info, System>,
}

pub fn handle_init_config(ctx: Context<InitConfig>, attestor: Pubkey, fee_bps: u16) -> Result<()> {
    require!(fee_bps <= BPS_DENOMINATOR, PollinyError::InvalidBps);
    ctx.accounts.config.set_inner(Config {
        admin: ctx.accounts.admin.key(),
        attestor,
        fee_bps,
        treasury: ctx.accounts.treasury.key(),
        usdc_mint: ctx.accounts.usdc_mint.key(),
        bump: ctx.bumps.config,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,
    #[account(
        mut,
        seeds = [Config::SEED],
        bump = config.bump,
        has_one = admin @ PollinyError::Unauthorized
    )]
    pub config: Account<'info, Config>,
}

pub fn handle_update_config(
    ctx: Context<UpdateConfig>,
    attestor: Pubkey,
    fee_bps: u16,
) -> Result<()> {
    require!(fee_bps <= BPS_DENOMINATOR, PollinyError::InvalidBps);
    let config = &mut ctx.accounts.config;
    config.attestor = attestor;
    config.fee_bps = fee_bps;
    Ok(())
}
