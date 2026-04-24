use anchor_lang::prelude::*;
use crate::state::agent_profile::{AgentProfile, MAX_CAPABILITIES, MAX_CAPABILITY_LEN};
use crate::error::EscrowError;

#[derive(Accounts)]
pub struct RegisterAgent<'info> {
    #[account(mut)]
    pub owner: Signer<'info>,

    #[account(
        init,
        payer = owner,
        space = AgentProfile::BASE_LEN,
        seeds = [b"agent-profile", owner.key().as_ref()],
        bump,
    )]
    pub agent_profile: Account<'info, AgentProfile>,

    pub system_program: Program<'info, System>,
}

pub fn register_agent(ctx: Context<RegisterAgent>, capabilities: Vec<String>) -> Result<()> {
    require!(
        capabilities.len() <= MAX_CAPABILITIES,
        EscrowError::TooManyCapabilities
    );

    for cap in &capabilities {
        require!(
            cap.len() <= MAX_CAPABILITY_LEN,
            EscrowError::CapabilityTooLong
        );
    }

    let profile = &mut ctx.accounts.agent_profile;
    profile.owner                 = ctx.accounts.owner.key();
    profile.capabilities          = capabilities.clone();
    profile.jobs_completed        = 0;
    profile.jobs_failed           = 0;
    profile.reputation_score      = 0;
    profile.total_earned_lamports = 0;
    profile.registered_at         = Clock::get()?.unix_timestamp;
    profile.bump                  = ctx.bumps.agent_profile;

    emit!(AgentRegistered {
        owner: ctx.accounts.owner.key(),
        capabilities,
    });

    Ok(())
}

#[event]
pub struct AgentRegistered {
    pub owner: Pubkey,
    pub capabilities: Vec<String>,
}
