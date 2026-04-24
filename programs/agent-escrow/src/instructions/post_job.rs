use anchor_lang::prelude::*;
use anchor_lang::system_program::{self, Transfer};
use crate::state::job::{Job, JobStatus, MAX_DESC_LEN};
use crate::error::EscrowError;

#[derive(Accounts)]
#[instruction(job_id: u64)]
pub struct PostJob<'info> {
    #[account(mut)]
    pub coordinator: Signer<'info>,

    /// Job PDA — also acts as the SOL escrow (reward lamports stored beyond rent).
    /// Seeds: ["job", coordinator_pubkey, job_id_le_bytes]
    #[account(
        init,
        payer = coordinator,
        space = Job::BASE_LEN,
        seeds = [
            b"job",
            coordinator.key().as_ref(),
            &job_id.to_le_bytes(),
        ],
        bump,
    )]
    pub job: Account<'info, Job>,

    pub system_program: Program<'info, System>,
}

pub fn post_job(
    ctx: Context<PostJob>,
    job_id: u64,
    reward_lamports: u64,
    description: String,
) -> Result<()> {
    require!(reward_lamports > 0, EscrowError::ZeroReward);
    require!(description.len() <= MAX_DESC_LEN, EscrowError::DescriptionTooLong);

    let job = &mut ctx.accounts.job;
    job.id              = job_id;
    job.coordinator     = ctx.accounts.coordinator.key();
    job.worker          = None;
    job.reward_lamports = reward_lamports;
    job.description     = description;
    job.status          = JobStatus::Open;
    job.created_at      = Clock::get()?.unix_timestamp;
    job.bump            = ctx.bumps.job;

    // Transfer reward lamports from coordinator into job PDA (beyond rent already covered by init)
    system_program::transfer(
        CpiContext::new(
            ctx.accounts.system_program.to_account_info(),
            Transfer {
                from: ctx.accounts.coordinator.to_account_info(),
                to:   ctx.accounts.job.to_account_info(),
            },
        ),
        reward_lamports,
    )?;

    emit!(JobPosted {
        job_id,
        coordinator: ctx.accounts.coordinator.key(),
        reward_lamports,
    });

    Ok(())
}

#[event]
pub struct JobPosted {
    pub job_id: u64,
    pub coordinator: Pubkey,
    pub reward_lamports: u64,
}
