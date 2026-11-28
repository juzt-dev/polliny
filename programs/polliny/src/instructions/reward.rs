use anchor_lang::prelude::*;
use anchor_spl::associated_token::AssociatedToken;
use anchor_spl::token::{self, Mint, Token, TokenAccount, TransferChecked};

use crate::errors::PollinyError;
use crate::state::{Participant, Reward, RewardStatus, Config, RewardVault, BPS_DENOMINATOR};

/// Permissionless: anyone can pay an allocated reward once it is payable.
#[derive(Accounts)]
pub struct PayReward<'info> {
    /// Pays rent for the participant's token account if it does not exist yet.
    #[account(mut)]
    pub payer: Signer<'info>,
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Account<'info, Config>,
    #[account(
        mut,
        seeds = [RewardVault::SEED, reward_vault.authority.as_ref()],
        bump = reward_vault.bump
    )]
    pub reward_vault: Account<'info, RewardVault>,
    #[account(
        mut,
        seeds = [Reward::SEED, reward_vault.key().as_ref(), reward.reference.as_ref()],
        bump = reward.bump,
        has_one = reward_vault
    )]
    pub reward: Account<'info, Reward>,
    /// CHECK: pinned to the reward's participant, so funds cannot be redirected.
    #[account(address = reward.participant)]
    pub participant_wallet: UncheckedAccount<'info>,
    #[account(
        mut,
        seeds = [Participant::SEED, participant_wallet.key().as_ref()],
        bump = participant.bump
    )]
    pub participant: Account<'info, Participant>,
    #[account(address = config.usdc_mint)]
    pub usdc_mint: Account<'info, Mint>,
    #[account(mut, seeds = [RewardVault::VAULT_SEED, reward_vault.key().as_ref()], bump = reward_vault.vault_bump)]
    pub vault: Account<'info, TokenAccount>,
    #[account(
        init_if_needed,
        payer = payer,
        associated_token::mint = usdc_mint,
        associated_token::authority = participant_wallet
    )]
    pub participant_token: Account<'info, TokenAccount>,
    #[account(mut, address = config.treasury)]
    pub treasury: Account<'info, TokenAccount>,
    pub token_program: Program<'info, Token>,
    pub associated_token_program: Program<'info, AssociatedToken>,
    pub system_program: Program<'info, System>,
}

/// Pays the participant and the treasury from the sponsor's token vault.
pub fn handle_pay_reward(ctx: Context<PayReward>) -> Result<()> {
    let reward = &mut ctx.accounts.reward;
    require!(
        reward.status == RewardStatus::Allocated,
        PollinyError::NotAllocated
    );
    require!(
        Clock::get()?.unix_timestamp >= reward.payable_at,
        PollinyError::NotPayableYet
    );

    let amount = reward.amount;
    let fee = u64::try_from(
        u128::from(amount)
            .checked_mul(u128::from(reward.fee_bps))
            .ok_or(PollinyError::MathOverflow)?
            / u128::from(BPS_DENOMINATOR),
    )
    .map_err(|_| PollinyError::MathOverflow)?;
    let payout = amount.checked_sub(fee).ok_or(PollinyError::MathOverflow)?;
    reward.status = RewardStatus::Paid;

    let reward_vault = &mut ctx.accounts.reward_vault;
    reward_vault.locked_balance = reward_vault
        .locked_balance
        .checked_sub(amount)
        .ok_or(PollinyError::MathOverflow)?;
    reward_vault.amount_released = reward_vault
        .amount_released
        .checked_add(amount)
        .ok_or(PollinyError::MathOverflow)?;
    let participant = &mut ctx.accounts.participant;
    participant.amount_earned = participant
        .amount_earned
        .checked_add(payout)
        .ok_or(PollinyError::MathOverflow)?;

    let bump = [reward_vault.bump];
    let reward_vault_authority = reward_vault.authority;
    let reward_vault_seeds: [&[u8]; 3] = [RewardVault::SEED, reward_vault_authority.as_ref(), &bump];
    let signer_seeds = &[&reward_vault_seeds[..]];
    let decimals = ctx.accounts.usdc_mint.decimals;
    for (to, value) in [
        (ctx.accounts.participant_token.to_account_info(), payout),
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
                    authority: ctx.accounts.reward_vault.to_account_info(),
                },
                signer_seeds,
            ),
            value,
            decimals,
        )?;
    }
    Ok(())
}
