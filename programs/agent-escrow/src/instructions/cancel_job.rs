use anchor_lang::prelude::*;
use crate::state::job::{Job, JobStatus};
use crate::error::EscrowError;

#[derive(Accounts)]
pub struct CancelJob<'info> {
    #[account(mut)]
    pub coordinator: Signer<'info>,

    #[account(
        mut,
        seeds = [
            b"job",
            coordinator.key().as_ref(),
            &job.id.to_le_bytes(),
        ],
        bump = job.bump,
        has_one = coordinator @ EscrowError::UnauthorizedCoordinator,
        constraint = job.status == JobStatus::Open @ EscrowError::JobNotOpen,
    )]
    pub job: Account<'info, Job>,
}

pub fn cancel_job(ctx: Context<CancelJob>) -> Result<()> {
    let reward = ctx.accounts.job.reward_lamports;

    require!(
        ctx.accounts.job.to_account_info().lamports() >= reward,
        EscrowError::ArithmeticOverflow
    );

    // Return reward lamports from job PDA → coordinator
    **ctx.accounts.job.to_account_info().try_borrow_mut_lamports()? -= reward;
    **ctx.accounts.coordinator.to_account_info().try_borrow_mut_lamports()? += reward;

    ctx.accounts.job.status = JobStatus::Cancelled;

    emit!(JobCancelled {
        job_id:          ctx.accounts.job.id,
        coordinator:     ctx.accounts.coordinator.key(),
        reward_lamports: reward,
    });

    Ok(())
}

#[event]
pub struct JobCancelled {
    pub job_id: u64,
    pub coordinator: Pubkey,
    pub reward_lamports: u64,
}
