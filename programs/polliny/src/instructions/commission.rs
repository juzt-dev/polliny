use anchor_lang::prelude::*;

use crate::errors::PollinyError;
use crate::state::{Agent, Commission, CommissionStatus, Config, Shop};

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
        status,
        locked_at: now,
        unlock_ts,
        bump: ctx.bumps.commission,
    });
    agent.try_serialize(&mut &mut agent_info.try_borrow_mut_data()?[..])?;
    Ok(())
}
