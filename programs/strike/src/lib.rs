#![allow(unexpected_cfgs)]
#![allow(clippy::too_many_arguments, clippy::diverging_sub_expression)]

//! # Strike
//!
//! Pyth settlement engine for pm-AMM. Strike creates pm-AMM markets with a PDA as
//! `market.authority`, collects Pyth observations into fixed time buckets after trading
//! closes, and resolves the market from the median. No human picks the outcome, except
//! the gated, logged `fallback_settle` when the oracle window fails.

pub mod errors;
pub mod instructions;
pub mod logic;
pub mod pm_amm;
pub mod pyth;
pub mod state;

use anchor_lang::prelude::*;

pub use instructions::*;
pub use state::*;

declare_id!("7QuZhWuq8vzLV1CwJqVBMGFE1GoCLRDjwTSKEomSqQaC");

#[program]
pub mod strike {
    use super::*;

    pub fn init_config(ctx: Context<InitConfig>, params: ConfigParams, admin: Pubkey) -> Result<()> {
        instructions::config::init_config_handler(ctx, params, admin)
    }

    /// Only affects markets created after the change.
    pub fn update_config(ctx: Context<UpdateConfig>, params: ConfigParams) -> Result<()> {
        instructions::config::update_config_handler(ctx, params)
    }

    /// Blocks `create_strike_market` only. Never blocks observations or settlement.
    pub fn set_paused(ctx: Context<UpdateConfig>, paused: bool) -> Result<()> {
        instructions::config::set_paused_handler(ctx, paused)
    }

    pub fn set_admin(ctx: Context<UpdateConfig>, new_admin: Pubkey) -> Result<()> {
        instructions::config::set_admin_handler(ctx, new_admin)
    }

    pub fn create_strike_market(
        ctx: Context<CreateStrikeMarket>,
        args: CreateMarketArgs,
    ) -> Result<()> {
        instructions::create_strike_market::create_strike_market_handler(ctx, args)
    }

    pub fn record_observation(ctx: Context<RecordObservation>, bucket: u8) -> Result<()> {
        instructions::record_observation::record_observation_handler(ctx, bucket)
    }

    pub fn settle(ctx: Context<Settle>) -> Result<()> {
        instructions::settle::settle_handler(ctx)
    }

    pub fn fallback_settle(ctx: Context<FallbackSettle>, side: u8) -> Result<()> {
        instructions::settle::fallback_settle_handler(ctx, side)
    }

    pub fn sweep_fees(ctx: Context<SweepFees>, amount: u64) -> Result<()> {
        instructions::sweep_fees::sweep_fees_handler(ctx, amount)
    }
}
