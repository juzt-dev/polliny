use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::errors::PollinyError;
use crate::state::{Agent, Commission, CommissionStatus, Config, Shop, BPS_DENOMINATOR};

#[derive(Accounts)]
#[instruction(order_ref: [u8; 32])]
pub struct LockCommission<'info> {
    #[account(mut, address = config.attestor @ PollinyError::Unauthorized)]
    pub attestor: Signer<'info>,
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [Shop::SEED, shop.authority.as_ref()],
        bump = shop.bump
    )]
    pub shop: Account<'info, Shop>,
    /// CHECK: only its key is used, as the agent PDA seed and the commission's agent.
    pub agent_wallet: UncheckedAccount<'info>,
    /// CHECK: a program-owned account is deserialized as `Agent` in the handler;
    /// anything else fails as `AgentNotRegistered` (an `Account<Agent>` would
    /// fail with Anchor's generic AccountNotInitialized instead).
    #[account(
        mut,
        seeds = [Agent::SEED, agent_wallet.key().as_ref()],
        bump,
        owner = crate::ID @ PollinyError::AgentNotRegistered
    )]
    pub agent: UncheckedAccount<'info>,
    #[account(
        init,
        payer = attestor,
        space = 8 + Commission::INIT_SPACE,
        seeds = [Commission::SEED, shop.key().as_ref(), order_ref.as_ref()],
        bump
    )]
    pub commission: Account<'info, Commission>,
    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct CancelCommission<'info> {
    #[account(address = config.attestor @ PollinyError::Unauthorized)]
    pub attestor: Signer<'info>,
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [Shop::SEED, shop.authority.as_ref()],
        bump = shop.bump
    )]
    pub shop: Account<'info, Shop>,
    #[account(
        mut,
        seeds = [Commission::SEED, shop.key().as_ref(), commission.order_ref.as_ref()],
        bump = commission.bump,
        has_one = shop
    )]
    pub commission: Account<'info, Commission>,
}

/// Returns locked budget to the shop's free balance. Bookkeeping only: the
/// tokens already sit in the vault. `refund_amount >= order_subtotal` cancels
/// the commission; a smaller refund scales it down proportionally.
pub fn handle_cancel_commission(ctx: Context<CancelCommission>, refund_amount: u64) -> Result<()> {
    require!(refund_amount > 0, PollinyError::InvalidRefund);
    let commission = &mut ctx.accounts.commission;
    require!(
        commission.status == CommissionStatus::Locked,
        PollinyError::NotLocked
    );
    // Mirror of `release` (`now >= unlock_ts`): exactly one of the two is
    // possible at any instant, so the hold window cannot be clawed back.
    require!(
        Clock::get()?.unix_timestamp < commission.unlock_ts,
        PollinyError::HoldWindowPassed
    );
    let shop = &mut ctx.accounts.shop;

    if refund_amount >= commission.order_subtotal {
        shop.locked_balance = shop
            .locked_balance
            .checked_sub(commission.amount)
            .ok_or(PollinyError::MathOverflow)?;
        shop.free_balance = shop
            .free_balance
            .checked_add(commission.amount)
            .ok_or(PollinyError::MathOverflow)?;
        shop.orders_cancelled = shop
            .orders_cancelled
            .checked_add(1)
            .ok_or(PollinyError::MathOverflow)?;
        commission.status = CommissionStatus::Cancelled;
        return Ok(());
    }

    let remaining_subtotal = commission.order_subtotal - refund_amount;
    let new_amount = u64::try_from(
        u128::from(commission.amount)
            .checked_mul(u128::from(remaining_subtotal))
            .ok_or(PollinyError::MathOverflow)?
            / u128::from(commission.order_subtotal),
    )
    .map_err(|_| PollinyError::MathOverflow)?;
    let returned = commission
        .amount
        .checked_sub(new_amount)
        .ok_or(PollinyError::MathOverflow)?;

    shop.locked_balance = shop
        .locked_balance
        .checked_sub(returned)
        .ok_or(PollinyError::MathOverflow)?;
    shop.free_balance = shop
        .free_balance
        .checked_add(returned)
        .ok_or(PollinyError::MathOverflow)?;
    commission.amount = new_amount;
    commission.order_subtotal = remaining_subtotal;
    Ok(())
}

pub fn handle_lock_commission(
    ctx: Context<LockCommission>,
    order_ref: [u8; 32],
    order_subtotal: u64,
    amount: u64,
) -> Result<()> {
    let agent_info = ctx.accounts.agent.to_account_info();
    let mut agent = Agent::try_deserialize(&mut &agent_info.try_borrow_data()?[..])
        .map_err(|_| error!(PollinyError::AgentNotRegistered))?;

    let now = Clock::get()?.unix_timestamp;
    let shop = &mut ctx.accounts.shop;
    let unlock_ts = now
        .checked_add(shop.hold_seconds)
        .ok_or(PollinyError::MathOverflow)?;

    // An underfunded shop does not fail the attestation: the order is recorded
    // as Unfunded so the backend and the reputation counters see it.
    let status = if amount <= shop.free_balance {
        shop.free_balance -= amount;
        shop.locked_balance = shop
            .locked_balance
            .checked_add(amount)
            .ok_or(PollinyError::MathOverflow)?;
        shop.orders_locked = shop
            .orders_locked
            .checked_add(1)
            .ok_or(PollinyError::MathOverflow)?;
        agent.orders = agent
            .orders
            .checked_add(1)
            .ok_or(PollinyError::MathOverflow)?;
        CommissionStatus::Locked
    } else {
        shop.orders_unfunded = shop
            .orders_unfunded
            .checked_add(1)
            .ok_or(PollinyError::MathOverflow)?;
        CommissionStatus::Unfunded
    };

    ctx.accounts.commission.set_inner(Commission {
        shop: shop.key(),
        agent: ctx.accounts.agent_wallet.key(),
        order_ref,
        order_subtotal,
        amount,
        fee_bps: ctx.accounts.config.fee_bps,
        status,
        locked_at: now,
        unlock_ts,
        bump: ctx.bumps.commission,
    });
    agent.try_serialize(&mut &mut agent_info.try_borrow_mut_data()?[..])?;
    Ok(())
}

/// Permissionless: anyone can pay out a commission once its hold has passed.
#[derive(Accounts)]
pub struct Release<'info> {
    /// Pays rent for the agent's token account if it does not exist yet.
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [Shop::SEED, shop.authority.as_ref()],
        bump = shop.bump
    )]
    pub shop: Account<'info, Shop>,
    #[account(
        mut,
        seeds = [Commission::SEED, shop.key().as_ref(), commission.order_ref.as_ref()],
        bump = commission.bump,
        has_one = shop
    )]
    pub commission: Account<'info, Commission>,
    /// CHECK: pinned to the commission's agent, so funds cannot be redirected.
    #[account(address = commission.agent)]
    pub agent_wallet: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [Agent::SEED, agent_wallet.key().as_ref()],
        bump = agent.bump
    )]
    pub agent: Account<'info, Agent>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, seeds = [Shop::VAULT_SEED, shop.key().as_ref()], bump = shop.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = usdc_mint,
        associated_token::authority = agent_wallet
    )]
    pub agent_token: Account<'info, TokenAccount>,
    #[account(mut, address = config.treasury)]
    pub treasury: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

/// Pays `amount - fee` to the agent and `fee` to the treasury out of the shop
/// vault. Zero-value transfers are skipped (a partial refund can round the
/// commission down to 0).
pub fn handle_release(ctx: Context<Release>) -> Result<()> {
    let commission = &mut ctx.accounts.commission;
    require!(
        commission.status == CommissionStatus::Locked,
        PollinyError::NotLocked
    );
    require!(
        Clock::get()?.unix_timestamp >= commission.unlock_ts,
        PollinyError::StillHeld
    );

    let amount = commission.amount;
    let fee = u64::try_from(
        u128::from(amount)
            .checked_mul(u128::from(commission.fee_bps))
            .ok_or(PollinyError::MathOverflow)?
            / u128::from(BPS_DENOMINATOR),
    )
    .map_err(|_| PollinyError::MathOverflow)?;
    let payout = amount.checked_sub(fee).ok_or(PollinyError::MathOverflow)?;
    commission.status = CommissionStatus::Released;

    let shop = &mut ctx.accounts.shop;
    shop.locked_balance = shop
        .locked_balance
        .checked_sub(amount)
        .ok_or(PollinyError::MathOverflow)?;
    shop.amount_released = shop
        .amount_released
        .checked_add(amount)
        .ok_or(PollinyError::MathOverflow)?;
    let agent = &mut ctx.accounts.agent;
    agent.amount_earned = agent
        .amount_earned
        .checked_add(payout)
        .ok_or(PollinyError::MathOverflow)?;

    let bump = [shop.bump];
    let shop_authority = shop.authority;
    let shop_seeds: [&[u8]; 3] = [Shop::SEED, shop_authority.as_ref(), &bump];
    let signer_seeds = &[&shop_seeds[..]];
    let decimals = ctx.accounts.usdc_mint.decimals;
    for (to, value) in [
        (ctx.accounts.agent_token.to_account_info(), payout),
        (ctx.accounts.treasury.to_account_info(), fee),
    ] {
        if value == 0 {
            continue;
        }
        token::transfer_checked(
            CpiContext::new_with_signer(
                ctx.accounts.token_program.key(),
                TransferChecked {
                    from: ctx.accounts.vault.to_account_info(),
                    mint: ctx.accounts.usdc_mint.to_account_info(),
                    to,
                    authority: ctx.accounts.shop.to_account_info(),
                },
                signer_seeds,
            ),
            value,
            decimals,
        )?;
    }
    Ok(())
}
