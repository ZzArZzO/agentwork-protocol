use anchor_lang::prelude::*;
use crate::state::job::{Job, JobStatus};
use crate::error::EscrowError;

#[derive(Accounts)]
pub struct ClaimJob<'info> {
    pub worker: Signer<'info>,

    #[account(
        mut,
        seeds = [
            b"job",
            job.coordinator.as_ref(),
            &job.id.to_le_bytes(),
        ],
        bump = job.bump,
        constraint = job.status == JobStatus::Open @ EscrowError::JobNotOpen,
        constraint = job.worker.is_none() @ EscrowError::JobNotOpen,
    )]
    pub job: Account<'info, Job>,
}

pub fn claim_job(ctx: Context<ClaimJob>) -> Result<()> {
    let job = &mut ctx.accounts.job;
    job.worker = Some(ctx.accounts.worker.key());
    job.status = JobStatus::Claimed;

    emit!(JobClaimed {
        job_id: job.id,
        worker: ctx.accounts.worker.key(),
    });

    Ok(())
}

#[event]
pub struct JobClaimed {
    pub job_id: u64,
    pub worker: Pubkey,
}
