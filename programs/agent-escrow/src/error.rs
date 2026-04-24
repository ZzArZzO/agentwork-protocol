use anchor_lang::prelude::*;

#[error_code]
pub enum EscrowError {
    #[msg("Job is not in Open status")]
    JobNotOpen,

    #[msg("Job is not in Claimed status")]
    JobNotClaimed,

    #[msg("Job description exceeds maximum length of 256 bytes")]
    DescriptionTooLong,

    #[msg("Reward must be greater than zero")]
    ZeroReward,

    #[msg("Only the coordinator can perform this action")]
    UnauthorizedCoordinator,

    #[msg("Only the assigned worker can perform this action")]
    UnauthorizedWorker,

    #[msg("Worker has not been assigned to this job")]
    NoWorkerAssigned,

    #[msg("Arithmetic overflow in lamport calculation")]
    ArithmeticOverflow,

    #[msg("Agent has registered too many capabilities")]
    TooManyCapabilities,

    #[msg("Capability string exceeds maximum length of 32 bytes")]
    CapabilityTooLong,

    #[msg("Agent profile not found for this worker")]
    AgentProfileNotFound,
}
