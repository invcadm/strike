use anchor_lang::prelude::*;

use crate::logic::MAX_BUCKETS;

pub const MAX_FEEDS: usize = 8;

pub const STATUS_OPEN: u8 = 0;
pub const STATUS_SETTLED: u8 = 1;
pub const STATUS_FALLBACK_SETTLED: u8 = 2;

pub const MODE_AT_EXPIRY: u8 = 0;

#[account]
#[derive(InitSpace)]
pub struct Config {
    pub admin: Pubkey,
    pub keeper: Pubkey,
    pub pm_amm_program: Pubkey,
    pub collateral_mint: Pubkey,
    pub allowed_feeds: [[u8; 32]; MAX_FEEDS],
    pub feed_count: u8,
    pub bucket_secs: u32,
    pub bucket_count: u8,
    pub min_filled: u8,
    pub max_conf_bps: u16,
    pub settle_grace_secs: u32,
    pub fallback_delay_secs: u32,
    pub paused: bool,
    pub bump: u8,
}

impl Config {
    pub const SEED: &'static [u8] = b"config";

    pub fn feed_allowed(&self, feed_id: &[u8; 32]) -> bool {
        self.allowed_feeds[..self.feed_count as usize]
            .iter()
            .any(|f| f == feed_id)
    }
}

/// Seeds of the system-owned PDA that signs pm-AMM CPIs and becomes `market.authority`.
pub const AUTHORITY_SEED: &[u8] = b"authority";

#[account]
#[derive(InitSpace)]
pub struct StrikeMarket {
    pub pm_market: Pubkey,
    pub market_id: u64,
    pub feed_id: [u8; 32],
    pub strike_price: i64,
    pub strike_expo: i32,
    pub direction: u8,
    pub mode: u8,
    pub trading_end_ts: i64,
    pub obs_start_ts: i64,
    // Copied from Config at creation so later config changes cannot touch a live market.
    pub bucket_secs: u32,
    pub bucket_count: u8,
    pub min_filled: u8,
    pub max_conf_bps: u16,
    pub settle_grace_secs: u32,
    pub fallback_delay_secs: u32,
    pub prices: [i64; MAX_BUCKETS],
    pub publish_times: [i64; MAX_BUCKETS],
    pub filled_mask: u64,
    pub status: u8,
    pub settle_price: i64,
    pub winning_side: u8,
    pub created_at: i64,
    pub settled_at: i64,
    pub bump: u8,
}

impl StrikeMarket {
    pub const SEED: &'static [u8] = b"strike";
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct ConfigParams {
    pub keeper: Pubkey,
    pub pm_amm_program: Pubkey,
    pub collateral_mint: Pubkey,
    pub allowed_feeds: Vec<[u8; 32]>,
    pub bucket_secs: u32,
    pub bucket_count: u8,
    pub min_filled: u8,
    pub max_conf_bps: u16,
    pub settle_grace_secs: u32,
    pub fallback_delay_secs: u32,
}

#[derive(AnchorSerialize, AnchorDeserialize, Clone, Debug)]
pub struct CreateMarketArgs {
    pub market_id: u64,
    pub feed_id: [u8; 32],
    pub strike_price: i64,
    pub strike_expo: i32,
    pub direction: u8,
    pub trading_end_ts: i64,
    pub initial_price_bps: u16,
    pub name: String,
}

#[event]
pub struct MarketCreated {
    pub strike_market: Pubkey,
    pub pm_market: Pubkey,
    pub market_id: u64,
    pub feed_id: [u8; 32],
    pub strike_price: i64,
    pub strike_expo: i32,
    pub direction: u8,
    pub trading_end_ts: i64,
}

#[event]
pub struct ObservationRecorded {
    pub strike_market: Pubkey,
    pub bucket: u8,
    pub price: i64,
    pub publish_time: i64,
    pub replaced: bool,
    pub source: Pubkey,
}

#[event]
pub struct MarketSettled {
    pub strike_market: Pubkey,
    pub pm_market: Pubkey,
    pub settle_price: i64,
    pub filled: u8,
    pub winning_side: u8,
    pub fallback: bool,
}
