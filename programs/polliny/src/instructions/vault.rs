use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::errors::PollinyError;
use crate::state::{Config, RewardVault};

#[derive(Accounts)]
pub struct OpenRewardVault<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = authority,
        space = 8 + RewardVault::INIT_SPACE,
        seeds = [RewardVault::SEED, authority.key().as_ref()],
        bump
    )]
    pub reward_vault: Account<'info, RewardVault>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = authority,
        seeds = [RewardVault::VAULT_SEED, reward_vault.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = reward_vault
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_open_reward_vault(ctx: Context<OpenRewardVault>) -> Result<()> {
    ctx.accounts.reward_vault.set_inner(RewardVault {
        authority: ctx.accounts.authority.key(),
        reserved_terms: [0; 10],
        free_balance: 0,
        locked_balance: 0,
        rewards_allocated: 0,
        reserved_counters: [0; 16],
        amount_released: 0,
        bump: ctx.bumps.reward_vault,
        vault_bump: ctx.bumps.vault,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [RewardVault::SEED, reward_vault.authority.as_ref()],
        bump = reward_vault.bump,
        has_one = authority @ PollinyError::Unauthorized
    )]
    pub reward_vault: Account<'info, RewardVault>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = authority)]
    pub from: Account<'info, TokenAccount>,
    #[account(mut, seeds = [RewardVault::VAULT_SEED, reward_vault.key().as_ref()], bump = reward_vault.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_deposit(ctx: Context<Deposit>, amount: u64) -> Result<()> {
    let accounts = &ctx.accounts;
    token::transfer_checked(
        CpiContext::new(
            accounts.token_program.key(),
            TransferChecked {
                from: accounts.from.to_account_info(),
                mint: accounts.usdc_mint.to_account_info(),
                to: accounts.vault.to_account_info(),
                authority: accounts.authority.to_account_info(),
            },
        ),
        amount,
        accounts.usdc_mint.decimals,
    )?;

    let reward_vault = &mut ctx.accounts.reward_vault;
    reward_vault.free_balance = reward_vault
        .free_balance
        .checked_add(amount)
        .ok_or(PollinyError::MathOverflow)?;
    Ok(())
}

#[derive(Accounts)]
pub struct Withdraw<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [RewardVault::SEED, reward_vault.authority.as_ref()],
        bump = reward_vault.bump,
        has_one = authority @ PollinyError::Unauthorized
    )]
    pub reward_vault: Account<'info, RewardVault>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, seeds = [RewardVault::VAULT_SEED, reward_vault.key().as_ref()], bump = reward_vault.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = usdc_mint)]
    pub to: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
    let reward_vault = &ctx.accounts.reward_vault;
    require!(
        amount <= reward_vault.free_balance,
        PollinyError::InsufficientFreeBalance
    );

    let bump = [reward_vault.bump];
    let reward_vault_seeds: [&[u8]; 3] = [RewardVault::SEED, reward_vault.authority.as_ref(), &bump];
    let signer_seeds = &[&reward_vault_seeds[..]];
    token::transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.to.to_account_info(),
                authority: reward_vault.to_account_info(),
            },
            signer_seeds,
        ),
        amount,
        ctx.accounts.usdc_mint.decimals,
    )?;

    let reward_vault = &mut ctx.accounts.reward_vault;
    reward_vault.free_balance -= amount;
    Ok(())
}
