use anchor_lang::prelude::*;

use crate::errors::StrikeError;
use crate::logic::{self, SIDE_NO, SIDE_YES};
use crate::pm_amm;
use crate::state::*;

#[derive(Accounts)]
pub struct Settle<'info> {
    #[account(seeds = [Config::SEED], bump = config.bump)]
    pub config: Box<Account<'info, Config>>,

    #[account(mut, has_one = pm_market)]
    pub strike_market: Box<Account<'info, StrikeMarket>>,

    /// CHECK: signer PDA for the pm-AMM resolve CPI.
    #[account(seeds = [AUTHORITY_SEED], bump)]
    pub authority: SystemAccount<'info>,

    /// CHECK: matched against strike_market.pm_market; validated by pm-AMM.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,

    /// CHECK: must equal config.pm_amm_program.
    #[account(executable, address = config.pm_amm_program)]
    pub pm_amm_program: UncheckedAccount<'info>,
}

#[derive(Accounts)]
pub struct FallbackSettle<'info> {
    pub admin: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        has_one = admin @ StrikeError::Unauthorized,
    )]
    pub config: Box<Account<'info, Config>>,

    #[account(mut, has_one = pm_market)]
    pub strike_market: Box<Account<'info, StrikeMarket>>,

    /// CHECK: signer PDA for the pm-AMM resolve CPI.
    #[account(seeds = [AUTHORITY_SEED], bump)]
    pub authority: SystemAccount<'info>,

    /// CHECK: matched against strike_market.pm_market; validated by pm-AMM.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,

    /// CHECK: must equal config.pm_amm_program.
    #[account(executable, address = config.pm_amm_program)]
    pub pm_amm_program: UncheckedAccount<'info>,
}

/// Permissionless. Median of the filled buckets decides the outcome; resolves pm-AMM by CPI.
pub fn settle_handler(ctx: Context<Settle>) -> Result<()> {
    let now = Clock::get()?.unix_timestamp;
    let sm = &mut ctx.accounts.strike_market;
    require!(sm.status == STATUS_OPEN, StrikeError::AlreadySettled);

    let end = logic::window_end(sm.obs_start_ts, sm.bucket_secs, sm.bucket_count);
    require!(
        now >= end + sm.settle_grace_secs as i64,
        StrikeError::WindowNotClosed
    );
    let filled = logic::filled_count(sm.filled_mask, sm.bucket_count);
    require!(
        filled >= sm.min_filled as u32,
        StrikeError::InsufficientObservations
    );
    let median = logic::lower_median(&sm.prices, sm.filled_mask, sm.bucket_count)
        .ok_or(StrikeError::InsufficientObservations)?;
    let side = logic::verdict(sm.direction, median, sm.strike_price);

    sm.status = STATUS_SETTLED;
    sm.settle_price = median;
    sm.winning_side = side;
    sm.settled_at = now;

    let bump = ctx.bumps.authority;
    let seeds: &[&[u8]] = &[AUTHORITY_SEED, &[bump]];
    pm_amm::resolve_market(
        &ctx.accounts.authority.to_account_info(),
        &ctx.accounts.pm_market.to_account_info(),
        &ctx.accounts.pm_amm_program.to_account_info(),
        side,
        &[seeds],
    )?;

    emit!(MarketSettled {
        strike_market: sm.key(),
        pm_market: sm.pm_market,
        settle_price: median,
        filled: filled as u8,
        winning_side: side,
        fallback: false,
    });
    Ok(())
}

/// Admin escape hatch, only when the oracle window failed to collect `min_filled`
/// observations and `fallback_delay_secs` have passed since the window closed.
pub fn fallback_settle_handler(ctx: Context<FallbackSettle>, side: u8) -> Result<()> {
    require!(side == SIDE_YES || side == SIDE_NO, StrikeError::InvalidSide);
    let now = Clock::get()?.unix_timestamp;
    let sm = &mut ctx.accounts.strike_market;
    require!(sm.status == STATUS_OPEN, StrikeError::AlreadySettled);

    let end = logic::window_end(sm.obs_start_ts, sm.bucket_secs, sm.bucket_count);
    let filled = logic::filled_count(sm.filled_mask, sm.bucket_count);
    require!(
        now >= end + sm.fallback_delay_secs as i64 && filled < sm.min_filled as u32,
        StrikeError::FallbackNotAvailable
    );

    sm.status = STATUS_FALLBACK_SETTLED;
    sm.winning_side = side;
    sm.settled_at = now;

    let bump = ctx.bumps.authority;
    let seeds: &[&[u8]] = &[AUTHORITY_SEED, &[bump]];
    pm_amm::resolve_market(
        &ctx.accounts.authority.to_account_info(),
        &ctx.accounts.pm_market.to_account_info(),
        &ctx.accounts.pm_amm_program.to_account_info(),
        side,
        &[seeds],
    )?;

    emit!(MarketSettled {
        strike_market: sm.key(),
        pm_market: sm.pm_market,
        settle_price: 0,
        filled: filled as u8,
        winning_side: side,
        fallback: true,
    });
    Ok(())
}
