use anchor_lang::prelude::*;
use crate::state::job::{Job, JobStatus};
use crate::error::EscrowError;

#[derive(Accounts)]
pub struct CompleteJob<'info> {
    pub coordinator: Signer<'info>,

    /// CHECK: validated against job.worker via constraint
    #[account(
        mut,
        constraint = Some(worker.key()) == job.worker @ EscrowError::UnauthorizedWorker,
    )]
    pub worker: UncheckedAccount<'info>,

    #[account(
        mut,
        seeds = [
            b"job",
            coordinator.key().as_ref(),
            &job.id.to_le_bytes(),
        ],
        bump = job.bump,
        has_one = coordinator @ EscrowError::UnauthorizedCoordinator,
        constraint = job.status == JobStatus::Claimed @ EscrowError::JobNotClaimed,
    )]
    pub job: Account<'info, Job>,
}

pub fn complete_job(ctx: Context<CompleteJob>) -> Result<()> {
    let reward = ctx.accounts.job.reward_lamports;

    require!(
        ctx.accounts.job.to_account_info().lamports() >= reward,
        EscrowError::ArithmeticOverflow
    );

    // Transfer reward lamports from job PDA → worker via direct lamport manipulation.
    // The job account is a PDA owned by this program, so we can modify its lamports.
    **ctx.accounts.job.to_account_info().try_borrow_mut_lamports()? -= reward;
    **ctx.accounts.worker.to_account_info().try_borrow_mut_lamports()? += reward;

    ctx.accounts.job.status = JobStatus::Completed;

    emit!(JobCompleted {
        job_id:          ctx.accounts.job.id,
        worker:          ctx.accounts.worker.key(),
        reward_lamports: reward,
    });

    Ok(())
}

#[event]
pub struct JobCompleted {
    pub job_id: u64,
    pub worker: Pubkey,
    pub reward_lamports: u64,
}
