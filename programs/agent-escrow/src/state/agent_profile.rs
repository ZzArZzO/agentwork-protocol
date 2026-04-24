use anchor_lang::prelude::*;

pub const MAX_CAPABILITIES: usize = 10;
pub const MAX_CAPABILITY_LEN: usize = 32;

#[account]
pub struct AgentProfile {
    pub owner: Pubkey,                  // 32
    pub capabilities: Vec<String>,      // 4 + MAX_CAPABILITIES * (4 + MAX_CAPABILITY_LEN)
    pub jobs_completed: u64,            // 8
    pub jobs_failed: u64,               // 8
    pub reputation_score: u16,          // 2  (0–1000)
    pub total_earned_lamports: u64,     // 8
    pub registered_at: i64,             // 8
    pub bump: u8,                       // 1
}

impl AgentProfile {
    pub const BASE_LEN: usize =
        8       // Anchor discriminator
        + 32    // owner
        + 4 + MAX_CAPABILITIES * (4 + MAX_CAPABILITY_LEN)  // capabilities Vec<String>
        + 8     // jobs_completed
        + 8     // jobs_failed
        + 2     // reputation_score
        + 8     // total_earned_lamports
        + 8     // registered_at
        + 1;    // bump
    // Total: 8 + 32 + (4 + 10*(4+32)) + 8 + 8 + 2 + 8 + 8 + 1 = 439 bytes

    /// Compute reputation score from completed/failed counts.
    /// score = (jobs_completed * 10).saturating_sub(jobs_failed * 25), clamped to [0, 1000].
    pub fn compute_reputation(jobs_completed: u64, jobs_failed: u64) -> u16 {
        let score = (jobs_completed * 10).saturating_sub(jobs_failed * 25);
        score.min(1000) as u16
    }
}
