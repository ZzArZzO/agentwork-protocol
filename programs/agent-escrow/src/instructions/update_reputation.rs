use anchor_lang::prelude::*;
use crate::state::agent_profile::AgentProfile;
use crate::state::job::Job;
use crate::error::EscrowError;

#[derive(Accounts)]
pub struct UpdateReputation<'info> {
    pub coordinator: Signer<'info>,

    /// CHECK: address validated via constraint on agent_profile (agent_profile.owner == worker.key())
    pub worker: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [b"agent-profile", worker.key().as_ref()],
        bump = agent_profile.bump,
        constraint = agent_profile.owner == worker.key() @ EscrowError::UnauthorizedWorker,
    )]
    pub agent_profile: Account<'info, AgentProfile>,

    #[account(
        has_one = coordinator @ EscrowError::UnauthorizedCoordinator,
    )]
    pub job: Account<'info, Job>,
}

pub fn update_reputation(ctx: Context<UpdateReputation>, reward_lamports: u64) -> Result<()> {
    let profile = &mut ctx.accounts.agent_profile;

    profile.jobs_completed = profile.jobs_completed
        .checked_add(1)
        .ok_or(EscrowError::ArithmeticOverflow)?;

    profile.total_earned_lamports = profile.total_earned_lamports
        .checked_add(reward_lamports)
        .ok_or(EscrowError::ArithmeticOverflow)?;

    profile.reputation_score =
        AgentProfile::compute_reputation(profile.jobs_completed, profile.jobs_failed);

    emit!(ReputationUpdated {
        worker:          ctx.accounts.worker.key(),
        jobs_completed:  profile.jobs_completed,
        reputation_score: profile.reputation_score,
    });

    Ok(())
}

#[event]
pub struct ReputationUpdated {
    pub worker: Pubkey,
    pub jobs_completed: u64,
    pub reputation_score: u16,
}
