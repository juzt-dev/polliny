use anchor_lang::prelude::*;
use solana_sha256_hasher::hashv;

use crate::errors::PollinyError;
use crate::state::{Agent, Commission, CommissionStatus, Config, Shop, Study, BPS_DENOMINATOR};

/// Smallest gross amount whose payout at `fee_bps` (as `release` computes it)
/// is exactly `reward`. The payout grows by 0 or 1 per unit of gross, so an
/// exact gross always exists below 100% fee.
pub fn gross_for_payout(reward: u64, fee_bps: u16) -> Result<u64> {
    require!(fee_bps < BPS_DENOMINATOR, PollinyError::InvalidBps);
    let fee = u128::from(fee_bps);
    let bps = u128::from(BPS_DENOMINATOR);
    let reward = u128::from(reward);
    let payout = |gross: u128| gross - gross * fee / bps;
    let mut gross = (reward * bps / (bps - fee)).max(reward);
    while payout(gross) < reward {
        gross += 1;
    }
    while gross > reward && payout(gross - 1) >= reward {
        gross -= 1;
    }
    require!(payout(gross) == reward, PollinyError::MathOverflow);
    u64::try_from(gross).map_err(|_| error!(PollinyError::MathOverflow))
}

/// The only reward reference a wallet can have in a study.
pub fn reward_ref(study: &Pubkey, wallet: &Pubkey) -> [u8; 32] {
    hashv(&[Study::REWARD_REF_DOMAIN, study.as_ref(), wallet.as_ref()]).to_bytes()
}

#[derive(Accounts)]
#[instruction(study_id: [u8; 16])]
pub struct CreateStudy<'info> {
    #[account(mut)]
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
    #[account(
        init,
        payer = authority,
        space = 8 + Study::INIT_SPACE,
        seeds = [Study::SEED, shop.key().as_ref(), study_id.as_ref()],
        bump
    )]
    pub study: Account<'info, Study>,
    pub system_program: Program<'info, System>,
}

/// Sponsor-signed: reserves `max_rewards` grossed-up rewards out of the free balance.
pub fn handle_create_study(
    ctx: Context<CreateStudy>,
    study_id: [u8; 16],
    reward_units: u64,
    max_rewards: u32,
) -> Result<()> {
    require!(reward_units > 0 && max_rewards > 0, PollinyError::InvalidStudy);
    let fee_bps = ctx.accounts.config.fee_bps;
    let gross_units = gross_for_payout(reward_units, fee_bps)?;
    let budget = gross_units
        .checked_mul(u64::from(max_rewards))
        .ok_or(PollinyError::MathOverflow)?;

    let shop = &mut ctx.accounts.shop;
    require!(budget <= shop.free_balance, PollinyError::InsufficientFreeBalance);
    shop.free_balance -= budget;

    ctx.accounts.study.set_inner(Study {
        shop: shop.key(),
        study_id,
        reward_units,
        gross_units,
        fee_bps,
        max_rewards,
        rewards_allocated: 0,
        reserved_units: budget,
        closed: false,
        bump: ctx.bumps.study,
    });
    Ok(())
}

#[derive(Accounts)]
#[instruction(reward_ref: [u8; 32])]
pub struct AllocateReward<'info> {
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
    #[account(
        mut,
        seeds = [Study::SEED, shop.key().as_ref(), study.study_id.as_ref()],
        bump = study.bump,
        has_one = shop
    )]
    pub study: Account<'info, Study>,
    /// CHECK: only its key is used, as the agent PDA seed and the reward's recipient.
    pub agent_wallet: UncheckedAccount<'info>,
    /// CHECK: deserialized as `Agent` in the handler, as in `lock_commission`.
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
        seeds = [Commission::SEED, shop.key().as_ref(), reward_ref.as_ref()],
        bump
    )]
    pub commission: Account<'info, Commission>,
    pub system_program: Program<'info, System>,
}

/// Verifier-signed: allocates the study's fixed reward to a registered wallet,
/// at most once per wallet, out of the study's reserved budget. The reward has
/// no hold: it can be paid out at once and can no longer be cancelled.
pub fn handle_allocate_reward(ctx: Context<AllocateReward>, reward_ref_arg: [u8; 32]) -> Result<()> {
    let study_key = ctx.accounts.study.key();
    let wallet = ctx.accounts.agent_wallet.key();
    require!(
        reward_ref_arg == reward_ref(&study_key, &wallet),
        PollinyError::InvalidRewardRef
    );

    let agent_info = ctx.accounts.agent.to_account_info();
    let mut agent = Agent::try_deserialize(&mut &agent_info.try_borrow_data()?[..])
        .map_err(|_| error!(PollinyError::AgentNotRegistered))?;

    let study = &mut ctx.accounts.study;
    require!(!study.closed, PollinyError::StudyClosed);
    require!(study.rewards_allocated < study.max_rewards, PollinyError::StudyFull);
    let gross = study.gross_units;
    study.reserved_units = study
        .reserved_units
        .checked_sub(gross)
        .ok_or(PollinyError::StudyFull)?;
    study.rewards_allocated += 1;

    let shop = &mut ctx.accounts.shop;
    shop.locked_balance = shop
        .locked_balance
        .checked_add(gross)
        .ok_or(PollinyError::MathOverflow)?;
    shop.orders_locked = shop
        .orders_locked
        .checked_add(1)
        .ok_or(PollinyError::MathOverflow)?;
    agent.orders = agent
        .orders
        .checked_add(1)
        .ok_or(PollinyError::MathOverflow)?;

    let now = Clock::get()?.unix_timestamp;
    ctx.accounts.commission.set_inner(Commission {
        shop: shop.key(),
        agent: wallet,
        order_ref: reward_ref_arg,
        order_subtotal: study.reward_units,
        amount: gross,
        fee_bps: study.fee_bps,
        status: CommissionStatus::Locked,
        locked_at: now,
        unlock_ts: now,
        bump: ctx.bumps.commission,
    });
    agent.try_serialize(&mut &mut agent_info.try_borrow_mut_data()?[..])?;
    Ok(())
}

#[derive(Accounts)]
pub struct CloseStudy<'info> {
    pub authority: Signer<'info>,
    #[account(
        mut,
        seeds = [Shop::SEED, shop.authority.as_ref()],
        bump = shop.bump,
        has_one = authority @ PollinyError::Unauthorized
    )]
    pub shop: Account<'info, Shop>,
    #[account(
        mut,
        seeds = [Study::SEED, shop.key().as_ref(), study.study_id.as_ref()],
        bump = study.bump,
        has_one = shop
    )]
    pub study: Account<'info, Study>,
}

/// Sponsor-signed: stops new allocations and returns the unallocated budget
/// to the free balance. Allocated rewards stay payable.
pub fn handle_close_study(ctx: Context<CloseStudy>) -> Result<()> {
    let study = &mut ctx.accounts.study;
    require!(!study.closed, PollinyError::StudyClosed);
    let shop = &mut ctx.accounts.shop;
    shop.free_balance = shop
        .free_balance
        .checked_add(study.reserved_units)
        .ok_or(PollinyError::MathOverflow)?;
    study.reserved_units = 0;
    study.closed = true;
    Ok(())
}
