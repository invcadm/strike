use anchor_lang::prelude::*;

use crate::errors::StrikeError;
use crate::logic;
use crate::pyth;
use crate::state::*;

#[derive(Accounts)]
pub struct RecordObservation<'info> {
    #[account(mut)]
    pub strike_market: Box<Account<'info, StrikeMarket>>,

    /// CHECK: owner must be a Pyth receiver; contents parsed and validated in the handler.
    pub price_update: UncheckedAccount<'info>,
}

/// Permissionless. Writes `bucket` if it is empty, or replaces it when the new update
/// has an earlier publish_time (canonical rule: earliest update in the bucket wins).
pub fn record_observation_handler(ctx: Context<RecordObservation>, bucket: u8) -> Result<()> {
    let sm = &mut ctx.accounts.strike_market;
    require!(sm.status == STATUS_OPEN, StrikeError::AlreadySettled);
    require!(bucket < sm.bucket_count, StrikeError::BucketOutOfRange);

    let info = ctx.accounts.price_update.to_account_info();
    require!(pyth::is_pyth_receiver(info.owner), StrikeError::InvalidPriceAccount);
    let update = pyth::parse_price_update(&info.try_borrow_data()?)?;

    require!(update.fully_verified, StrikeError::NotFullyVerified);
    require!(update.feed_id == sm.feed_id, StrikeError::WrongFeed);
    require!(
        logic::bucket_index(sm.obs_start_ts, sm.bucket_secs, sm.bucket_count, update.publish_time)
            == Some(bucket),
        StrikeError::PublishTimeOutsideBucket
    );
    require!(
        logic::conf_ok(update.price, update.conf, sm.max_conf_bps),
        StrikeError::ConfidenceTooWide
    );
    let price = logic::normalize_price(update.price, update.exponent, sm.strike_expo)
        .ok_or(StrikeError::ExpoMismatch)?;

    let bit = 1u64 << bucket;
    let filled = sm.filled_mask & bit != 0;
    require!(
        logic::should_write(filled, sm.publish_times[bucket as usize], update.publish_time),
        StrikeError::NotEarlierThanStored
    );

    sm.prices[bucket as usize] = price;
    sm.publish_times[bucket as usize] = update.publish_time;
    sm.filled_mask |= bit;

    emit!(ObservationRecorded {
        strike_market: sm.key(),
        bucket,
        price,
        publish_time: update.publish_time,
        replaced: filled,
        source: info.key(),
    });
    Ok(())
}
