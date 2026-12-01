use anchor_lang::prelude::*;

#[error_code]
pub enum StrikeError {
    #[msg("Signer is not allowed to do this")]
    Unauthorized,
    #[msg("Market creation is paused")]
    Paused,
    #[msg("Price feed is not in the allow list")]
    FeedNotAllowed,
    #[msg("Direction must be 0 (Below) or 1 (Above)")]
    InvalidDirection,
    #[msg("Strike price must be positive")]
    InvalidStrike,
    #[msg("initial_price_bps must be in [100, 9900]")]
    InvalidBps,
    #[msg("trading_end_ts must be at least 300s in the future")]
    InvalidEndTs,
    #[msg("Name must be 1..=64 bytes")]
    NameTooLong,
    #[msg("Price update is for a different feed")]
    WrongFeed,
    #[msg("Price update is not fully verified")]
    NotFullyVerified,
    #[msg("publish_time is outside the bucket")]
    PublishTimeOutsideBucket,
    #[msg("Bucket index is out of range")]
    BucketOutOfRange,
    #[msg("Confidence interval too wide or price not positive")]
    ConfidenceTooWide,
    #[msg("Bucket already holds an equal or earlier update")]
    NotEarlierThanStored,
    #[msg("Observation window (plus grace) has not closed")]
    WindowNotClosed,
    #[msg("Not enough filled buckets to settle")]
    InsufficientObservations,
    #[msg("Market already settled")]
    AlreadySettled,
    #[msg("Fallback settlement is not available")]
    FallbackNotAvailable,
    #[msg("Price exponent cannot be normalized")]
    ExpoMismatch,
    #[msg("Account is not a Pyth PriceUpdateV2 owned by a Pyth receiver")]
    InvalidPriceAccount,
    #[msg("Invalid config parameter")]
    InvalidConfig,
    #[msg("pm-AMM market address does not match market_id")]
    InvalidPmMarket,
    #[msg("Invalid side")]
    InvalidSide,
}
