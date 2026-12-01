//! Pure settlement math. No Solana types, so it is unit-tested with plain `cargo test`.

pub const DIRECTION_BELOW: u8 = 0;
pub const DIRECTION_ABOVE: u8 = 1;

/// pm-AMM `Market.winning_side` encoding.
pub const SIDE_YES: u8 = 1;
pub const SIDE_NO: u8 = 2;

pub const MAX_BUCKETS: usize = 60;
pub const MAX_EXPO_DIFF: u32 = 18;

/// Index of the bucket containing `publish_time`, or `None` if outside the window.
/// Bucket `b` covers `[obs_start + b*bucket_secs, obs_start + (b+1)*bucket_secs)`.
pub fn bucket_index(obs_start: i64, bucket_secs: u32, bucket_count: u8, publish_time: i64) -> Option<u8> {
    if bucket_secs == 0 || publish_time < obs_start {
        return None;
    }
    let idx = (publish_time - obs_start) / bucket_secs as i64;
    if idx < bucket_count as i64 {
        Some(idx as u8)
    } else {
        None
    }
}

/// `[start, end)` of bucket `b`.
pub fn bucket_range(obs_start: i64, bucket_secs: u32, b: u8) -> (i64, i64) {
    let start = obs_start + b as i64 * bucket_secs as i64;
    (start, start + bucket_secs as i64)
}

pub fn window_end(obs_start: i64, bucket_secs: u32, bucket_count: u8) -> i64 {
    obs_start + bucket_secs as i64 * bucket_count as i64
}

/// Rescale a Pyth fixed-point price from `from_expo` to `to_expo`.
/// Going to a coarser exponent truncates toward zero. Returns `None` on overflow
/// or when the exponents are more than `MAX_EXPO_DIFF` apart.
pub fn normalize_price(price: i64, from_expo: i32, to_expo: i32) -> Option<i64> {
    if from_expo == to_expo {
        return Some(price);
    }
    let diff = from_expo.abs_diff(to_expo);
    if diff > MAX_EXPO_DIFF {
        return None;
    }
    let factor = 10i64.checked_pow(diff)?;
    if from_expo > to_expo {
        price.checked_mul(factor)
    } else {
        Some(price / factor)
    }
}

/// Accept only positive prices whose confidence is at most `max_conf_bps` of the price.
pub fn conf_ok(price: i64, conf: u64, max_conf_bps: u16) -> bool {
    if price <= 0 {
        return false;
    }
    (conf as u128) * 10_000 <= (price as u128) * (max_conf_bps as u128)
}

/// Canonical rule: the earliest update inside a bucket wins.
pub fn should_write(bucket_filled: bool, stored_publish_time: i64, new_publish_time: i64) -> bool {
    !bucket_filled || new_publish_time < stored_publish_time
}

/// Lower median of the filled buckets. `None` if no bucket is filled.
pub fn lower_median(prices: &[i64], filled_mask: u64, bucket_count: u8) -> Option<i64> {
    let mut buf = [0i64; MAX_BUCKETS];
    let mut n = 0usize;
    for (i, p) in prices.iter().enumerate().take(bucket_count as usize) {
        if filled_mask & (1u64 << i) != 0 {
            buf[n] = *p;
            n += 1;
        }
    }
    if n == 0 {
        return None;
    }
    let vals = &mut buf[..n];
    vals.sort_unstable();
    Some(vals[(n - 1) / 2])
}

pub fn filled_count(filled_mask: u64, bucket_count: u8) -> u32 {
    let mask = if bucket_count as u32 >= 64 {
        u64::MAX
    } else {
        (1u64 << bucket_count) - 1
    };
    (filled_mask & mask).count_ones()
}

/// Below: YES iff median < strike. Above: YES iff median > strike. A tie settles NO.
pub fn verdict(direction: u8, median: i64, strike: i64) -> u8 {
    let yes = match direction {
        DIRECTION_BELOW => median < strike,
        DIRECTION_ABOVE => median > strike,
        _ => false,
    };
    if yes {
        SIDE_YES
    } else {
        SIDE_NO
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn bucket_boundaries() {
        let s = 1_000;
        assert_eq!(bucket_index(s, 60, 30, s), Some(0));
        assert_eq!(bucket_index(s, 60, 30, s + 59), Some(0));
        assert_eq!(bucket_index(s, 60, 30, s + 60), Some(1));
        assert_eq!(bucket_index(s, 60, 30, s + 30 * 60 - 1), Some(29));
        assert_eq!(bucket_index(s, 60, 30, s + 30 * 60), None);
        assert_eq!(bucket_index(s, 60, 30, s - 1), None);
        assert_eq!(bucket_index(s, 0, 30, s), None);
        assert_eq!(bucket_index(s, 60, 0, s), None);
        assert_eq!(bucket_index(-500, 60, 30, -500), Some(0));
        assert_eq!(bucket_range(s, 60, 2), (s + 120, s + 180));
        assert_eq!(window_end(s, 60, 30), s + 1800);
    }

    #[test]
    fn normalize() {
        assert_eq!(normalize_price(12_345, -8, -8), Some(12_345));
        assert_eq!(normalize_price(12_345, -6, -8), Some(1_234_500));
        assert_eq!(normalize_price(12_345, -8, -6), Some(123));
        assert_eq!(normalize_price(-12_345, -8, -6), Some(-123));
        assert_eq!(normalize_price(i64::MAX, -6, -8), None);
        assert_eq!(normalize_price(1, -30, -8), None);
        assert_eq!(normalize_price(1, 0, -18), Some(1_000_000_000_000_000_000));
    }

    #[test]
    fn confidence() {
        // 0.5% of 10_000 = 50
        assert!(conf_ok(10_000, 50, 50));
        assert!(!conf_ok(10_000, 51, 50));
        assert!(!conf_ok(0, 0, 50));
        assert!(!conf_ok(-10_000, 1, 50));
        assert!(conf_ok(i64::MAX, u64::MAX / 20_000, 1));
    }

    #[test]
    fn replacement_rule() {
        assert!(should_write(false, 0, 123));
        assert!(should_write(true, 130, 125));
        assert!(!should_write(true, 125, 125));
        assert!(!should_write(true, 125, 130));
    }

    #[test]
    fn median_cases() {
        let mut p = [0i64; 60];
        p[..5].copy_from_slice(&[5, 1, 4, 2, 3]);
        assert_eq!(lower_median(&p, 0b11111, 5), Some(3));
        // even count -> lower median
        assert_eq!(lower_median(&p, 0b01111, 5), Some(2)); // {5,1,4,2}
        assert_eq!(lower_median(&p, 0, 5), None);
        // bits beyond bucket_count are ignored
        assert_eq!(lower_median(&p, 0b100000, 5), None);
        let eq = [7i64; 60];
        assert_eq!(lower_median(&eq, u64::MAX, 60), Some(7));
        let mut ext = [0i64; 60];
        ext[0] = i64::MIN;
        ext[1] = i64::MAX;
        ext[2] = 0;
        assert_eq!(lower_median(&ext, 0b111, 3), Some(0));
        assert_eq!(lower_median(&ext, 0b011, 3), Some(i64::MIN));
    }

    #[test]
    fn counts() {
        assert_eq!(filled_count(0b1011, 4), 3);
        assert_eq!(filled_count(0b1011, 2), 2);
        assert_eq!(filled_count(u64::MAX, 60), 60);
        assert_eq!(filled_count(u64::MAX, 64), 64);
    }

    #[test]
    fn verdicts() {
        assert_eq!(verdict(DIRECTION_BELOW, 99, 100), SIDE_YES);
        assert_eq!(verdict(DIRECTION_BELOW, 101, 100), SIDE_NO);
        assert_eq!(verdict(DIRECTION_BELOW, 100, 100), SIDE_NO);
        assert_eq!(verdict(DIRECTION_ABOVE, 101, 100), SIDE_YES);
        assert_eq!(verdict(DIRECTION_ABOVE, 99, 100), SIDE_NO);
        assert_eq!(verdict(DIRECTION_ABOVE, 100, 100), SIDE_NO);
        assert_eq!(verdict(7, 1, 100), SIDE_NO);
    }
}
