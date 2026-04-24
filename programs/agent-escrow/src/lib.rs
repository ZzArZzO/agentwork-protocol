use anchor_lang::prelude::*;

pub mod error;
pub mod state;
pub mod instructions;

use instructions::*;

declare_id!("8fyDbgDaSdBXh8hbo7thF2xqAKRSeucm9oB7j4p5Udvf");

#[program]
pub mod agent_escrow {
    use super::*;

    pub fn post_job(
        ctx: Context<PostJob>,
        job_id: u64,
        reward_lamports: u64,
        description: String,
    ) -> Result<()> {
        instructions::post_job::post_job(ctx, job_id, reward_lamports, description)
    }

    pub fn claim_job(ctx: Context<ClaimJob>) -> Result<()> {
        instructions::claim_job::claim_job(ctx)
    }

    pub fn complete_job(ctx: Context<CompleteJob>) -> Result<()> {
        instructions::complete_job::complete_job(ctx)
    }

    pub fn cancel_job(ctx: Context<CancelJob>) -> Result<()> {
        instructions::cancel_job::cancel_job(ctx)
    }

    pub fn register_agent(ctx: Context<RegisterAgent>, capabilities: Vec<String>) -> Result<()> {
        instructions::register_agent::register_agent(ctx, capabilities)
    }

    pub fn update_reputation(ctx: Context<UpdateReputation>, reward_lamports: u64) -> Result<()> {
        instructions::update_reputation::update_reputation(ctx, reward_lamports)
    }
}
