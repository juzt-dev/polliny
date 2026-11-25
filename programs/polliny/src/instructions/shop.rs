use anchor_lang::prelude::*;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::errors::PollinyError;
use crate::state::{Config, Shop, BPS_DENOMINATOR};

fn validate_terms(commission_bps: u16, hold_seconds: i64) -> Result<()> {
    require!(commission_bps <= BPS_DENOMINATOR, PollinyError::InvalidBps);
    require!(hold_seconds >= 0, PollinyError::InvalidHold);
    Ok(())
}

#[derive(Accounts)]
pub struct CreateShop<'info> {
    #[account(mut)]
    pub authority: Signer<'info>,
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        init,
        payer = authority,
        space = 8 + Shop::INIT_SPACE,
        seeds = [Shop::SEED, authority.key().as_ref()],
        bump
    )]
    pub shop: Account<'info, Shop>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(
        init,
        payer = authority,
        seeds = [Shop::VAULT_SEED, shop.key().as_ref()],
        bump,
        token::mint = usdc_mint,
        token::authority = shop
    )]
    pub vault: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub system_program: Program<'info, System>,
}

pub fn handle_create_shop(
    ctx: Context<CreateShop>,
    commission_bps: u16,
    hold_seconds: i64,
) -> Result<()> {
    validate_terms(commission_bps, hold_seconds)?;
    ctx.accounts.shop.set_inner(Shop {
        authority: ctx.accounts.authority.key(),
        commission_bps,
        hold_seconds,
        free_balance: 0,
        locked_balance: 0,
        orders_locked: 0,
        orders_cancelled: 0,
        orders_unfunded: 0,
        amount_released: 0,
        bump: ctx.bumps.shop,
        vault_bump: ctx.bumps.vault,
    });
    Ok(())
}

#[derive(Accounts)]
pub struct UpdateShop<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [Shop::SEED, shop.authority.as_ref()],
        bump = shop.bump,
        has_one = authority @ PollinyError::Unauthorized
    )]
    pub shop: Account<'info, Shop>,
}

pub fn handle_update_shop(
    ctx: Context<UpdateShop>,
    commission_bps: u16,
    hold_seconds: i64,
) -> Result<()> {
    validate_terms(commission_bps, hold_seconds)?;
    let shop = &mut ctx.accounts.shop;
    shop.commission_bps = commission_bps;
    shop.hold_seconds = hold_seconds;
    Ok(())
}

#[derive(Accounts)]
pub struct Deposit<'info> {
    pub authority: Signer<'info>,
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [Shop::SEED, shop.authority.as_ref()],
        bump = shop.bump,
        has_one = authority @ PollinyError::Unauthorized
    )]
    pub shop: Account<'info, Shop>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, token::mint = usdc_mint, token::authority = authority)]
    pub from: Account<'info, TokenAccount>,
    #[account(mut, seeds = [Shop::VAULT_SEED, shop.key().as_ref()], bump = shop.vault_bump)]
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

    let shop = &mut ctx.accounts.shop;
    shop.free_balance = shop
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
        seeds = [Shop::SEED, shop.authority.as_ref()],
        bump = shop.bump,
        has_one = authority @ PollinyError::Unauthorized
    )]
    pub shop: Account<'info, Shop>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, seeds = [Shop::VAULT_SEED, shop.key().as_ref()], bump = shop.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(mut, token::mint = usdc_mint)]
    pub to: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
}

pub fn handle_withdraw(ctx: Context<Withdraw>, amount: u64) -> Result<()> {
    let shop = &ctx.accounts.shop;
    require!(
        amount <= shop.free_balance,
        PollinyError::InsufficientFreeBalance
    );

    let bump = [shop.bump];
    let shop_seeds: [&[u8]; 3] = [Shop::SEED, shop.authority.as_ref(), &bump];
    let signer_seeds = &[&shop_seeds[..]];
    token::transfer_checked(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            TransferChecked {
                from: ctx.accounts.vault.to_account_info(),
                mint: ctx.accounts.usdc_mint.to_account_info(),
                to: ctx.accounts.to.to_account_info(),
                authority: shop.to_account_info(),
            },
            signer_seeds,
        ),
        amount,
        ctx.accounts.usdc_mint.decimals,
    )?;

    let shop = &mut ctx.accounts.shop;
    shop.free_balance -= amount;
    Ok(())
}
