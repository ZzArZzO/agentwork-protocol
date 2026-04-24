use anchor_lang::prelude::*;

#[derive(AnchorSerialize, AnchorDeserialize, Clone, PartialEq, Eq)]
pub enum JobStatus {
    Open,
    Claimed,
    Completed,
    Cancelled,
}

impl Default for JobStatus {
    fn default() -> Self {
        JobStatus::Open
    }
}

#[account]
#[derive(Default)]
pub struct Job {
    pub id: u64,                 // 8
    pub coordinator: Pubkey,     // 32
    pub worker: Option<Pubkey>,  // 1 + 32 = 33
    pub reward_lamports: u64,    // 8
    pub description: String,     // 4 + MAX_DESC_LEN
    pub status: JobStatus,       // 1
    pub created_at: i64,         // 8
    pub bump: u8,                // 1
}

pub const MAX_DESC_LEN: usize = 256;

impl Job {
    pub const BASE_LEN: usize =
        8       // Anchor discriminator
        + 8     // id
        + 32    // coordinator
        + 33    // worker: Option<Pubkey>
        + 8     // reward_lamports
        + 4 + MAX_DESC_LEN  // description
        + 1     // status
        + 8     // created_at
        + 1;    // bump
    // Total: 359 bytes
}
