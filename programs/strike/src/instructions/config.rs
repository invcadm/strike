use anchor_lang::prelude::*;

use crate::errors::StrikeError;
use crate::logic::MAX_BUCKETS;
use crate::state::{Config, ConfigParams, MAX_FEEDS};

#[derive(Accounts)]
pub struct InitConfig<'info> {
    /// One-time payer. The final admin is supplied as an instruction argument so
    /// initialization can atomically install a cold key or multisig PDA.
    #[account(mut)]
    pub payer: Signer<'info>,

    #[account(
        init,
        payer = payer,
        space = 8 + Config::INIT_SPACE,
        seeds = [Config::SEED],
        bump,
    )]
    pub config: Account<'info, Config>,

    pub system_program: Program<'info, System>,
}

#[derive(Accounts)]
pub struct UpdateConfig<'info> {
    pub admin: Signer<'info>,

    #[account(
        mut,
        seeds = [Config::SEED],
        bump = config.bump,
        has_one = admin @ StrikeError::Unauthorized,
    )]
    pub config: Account<'info, Config>,
}

pub fn apply_params(config: &mut Config, p: &ConfigParams) -> Result<()> {
    require!(p.allowed_feeds.len() <= MAX_FEEDS, StrikeError::InvalidConfig);
    require!(p.bucket_secs > 0, StrikeError::InvalidConfig);
    require!(
        p.bucket_count > 0 && p.bucket_count as usize <= MAX_BUCKETS,
        StrikeError::InvalidConfig
    );
    require!(
        p.min_filled > 0 && p.min_filled <= p.bucket_count,
        StrikeError::InvalidConfig
    );
    require!(
        p.max_conf_bps > 0 && p.max_conf_bps <= 10_000,
        StrikeError::InvalidConfig
    );

    config.keeper = p.keeper;
    config.pm_amm_program = p.pm_amm_program;
    config.collateral_mint = p.collateral_mint;
    config.allowed_feeds = [[0u8; 32]; MAX_FEEDS];
    for (i, f) in p.allowed_feeds.iter().enumerate() {
        config.allowed_feeds[i] = *f;
    }
    config.feed_count = p.allowed_feeds.len() as u8;
    config.bucket_secs = p.bucket_secs;
    config.bucket_count = p.bucket_count;
    config.min_filled = p.min_filled;
    config.max_conf_bps = p.max_conf_bps;
    config.settle_grace_secs = p.settle_grace_secs;
    config.fallback_delay_secs = p.fallback_delay_secs;
    Ok(())
}

pub fn init_config_handler(ctx: Context<InitConfig>, params: ConfigParams, admin: Pubkey) -> Result<()> {
    require!(admin != Pubkey::default(), StrikeError::InvalidConfig);
    let config = &mut ctx.accounts.config;
    config.admin = admin;
    config.paused = false;
    config.bump = ctx.bumps.config;
    apply_params(config, &params)
}

pub fn update_config_handler(ctx: Context<UpdateConfig>, params: ConfigParams) -> Result<()> {
    apply_params(&mut ctx.accounts.config, &params)
}

pub fn set_paused_handler(ctx: Context<UpdateConfig>, paused: bool) -> Result<()> {
    ctx.accounts.config.paused = paused;
    Ok(())
}

pub fn set_admin_handler(ctx: Context<UpdateConfig>, new_admin: Pubkey) -> Result<()> {
    ctx.accounts.config.admin = new_admin;
    Ok(())
}
