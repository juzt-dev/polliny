use anchor_lang::prelude::*;

#[error_code]
pub enum PollinyError {
    #[msg("Signer is not allowed to perform this action")]
    Unauthorized,
    #[msg("Basis points must be at most 10000")]
    InvalidBps,
    #[msg("Reward vault's free balance is too low")]
    InsufficientFreeBalance = 3,
    #[msg("Reward is not allocated")]
    NotAllocated,
    #[msg("Reward is not payable yet")]
    NotPayableYet,
    #[msg("Participant is not registered")]
    ParticipantNotRegistered = 7,
    #[msg("Arithmetic overflow")]
    MathOverflow,
    #[msg("A study needs a positive reward and at least one participant")]
    InvalidStudy = 10,
    #[msg("The study is closed")]
    StudyClosed,
    #[msg("Every reward of the study is already allocated")]
    StudyFull,
    #[msg("The reward reference does not match the study and wallet")]
    InvalidRewardRef,
}
