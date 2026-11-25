use anchor_lang::prelude::*;

#[error_code]
pub enum PollinyError {
    #[msg("Signer is not allowed to perform this action")]
    Unauthorized,
    #[msg("Basis points must be at most 10000")]
    InvalidBps,
    #[msg("Hold period must not be negative")]
    InvalidHold,
    #[msg("Shop free balance is too low")]
    InsufficientFreeBalance,
    #[msg("Commission is not locked")]
    NotLocked,
    #[msg("Commission is still in its hold period")]
    StillHeld,
    #[msg("Refund amount is invalid")]
    InvalidRefund,
    #[msg("Agent is not registered")]
    AgentNotRegistered,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("Hold period has ended; the commission can no longer be cancelled")]
    HoldWindowPassed,
}
