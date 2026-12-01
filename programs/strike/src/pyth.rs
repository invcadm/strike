//! Minimal reader for Pyth `PriceUpdateV2` accounts (pyth-solana-receiver-sdk layout).
//! Parsed by hand so the program does not depend on the receiver SDK's Anchor version.

use anchor_lang::prelude::*;

use crate::errors::StrikeError;

pub const PRICE_UPDATE_V2_DISCRIMINATOR: [u8; 8] = [34, 241, 35, 99, 157, 126, 244, 205];

/// Pyth Core receiver (upgraded in place Aug 2026).
pub const PYTH_RECEIVER_CORE: Pubkey = pubkey!("rec5EKMGg6MxZYaMdyBfgwp4d5rB9T1VQH5pJv5LtFJ");
/// Pyth Core Compatible receiver. Its push feeds update SOL/ETH/BTC on devnet.
pub const PYTH_RECEIVER_COMPAT: Pubkey = pubkey!("rec2HHDDnjLfj4kE7VyEtFA1HPGQLK33259532cRyHp");

pub fn is_pyth_receiver(owner: &Pubkey) -> bool {
    *owner == PYTH_RECEIVER_CORE || *owner == PYTH_RECEIVER_COMPAT
}

#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub struct PriceUpdate {
    pub fully_verified: bool,
    pub feed_id: [u8; 32],
    pub price: i64,
    pub conf: u64,
    pub exponent: i32,
    pub publish_time: i64,
}

fn take<const N: usize>(data: &[u8], o: &mut usize) -> Result<[u8; N]> {
    let end = o.checked_add(N).ok_or(StrikeError::InvalidPriceAccount)?;
    let s = data.get(*o..end).ok_or(StrikeError::InvalidPriceAccount)?;
    *o = end;
    let mut out = [0u8; N];
    out.copy_from_slice(s);
    Ok(out)
}

/// Layout: disc(8) | write_authority(32) | verification_level(enum: 0=Partial{u8}, 1=Full)
/// | feed_id(32) | price i64 | conf u64 | exponent i32 | publish_time i64 | ...
pub fn parse_price_update(data: &[u8]) -> Result<PriceUpdate> {
    let mut o = 0usize;
    let disc: [u8; 8] = take(data, &mut o)?;
    require!(disc == PRICE_UPDATE_V2_DISCRIMINATOR, StrikeError::InvalidPriceAccount);
    o += 32; // write_authority
    let [tag] = take::<1>(data, &mut o)?;
    let fully_verified = match tag {
        0 => {
            o += 1; // num_signatures
            false
        }
        1 => true,
        _ => return err!(StrikeError::InvalidPriceAccount),
    };
    let feed_id: [u8; 32] = take(data, &mut o)?;
    let price = i64::from_le_bytes(take(data, &mut o)?);
    let conf = u64::from_le_bytes(take(data, &mut o)?);
    let exponent = i32::from_le_bytes(take(data, &mut o)?);
    let publish_time = i64::from_le_bytes(take(data, &mut o)?);
    Ok(PriceUpdate {
        fully_verified,
        feed_id,
        price,
        conf,
        exponent,
        publish_time,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn sample(tag: u8) -> Vec<u8> {
        let mut d = PRICE_UPDATE_V2_DISCRIMINATOR.to_vec();
        d.extend_from_slice(&[9u8; 32]);
        d.push(tag);
        if tag == 0 {
            d.push(5);
        }
        d.extend_from_slice(&[7u8; 32]);
        d.extend_from_slice(&7_306_200_000i64.to_le_bytes());
        d.extend_from_slice(&2_590_000u64.to_le_bytes());
        d.extend_from_slice(&(-8i32).to_le_bytes());
        d.extend_from_slice(&1_796_134_897i64.to_le_bytes());
        d.extend_from_slice(&[0u8; 40]);
        d
    }

    #[test]
    fn parses_full_and_partial() {
        let full = parse_price_update(&sample(1)).unwrap();
        assert!(full.fully_verified);
        assert_eq!(full.feed_id, [7u8; 32]);
        assert_eq!(full.price, 7_306_200_000);
        assert_eq!(full.conf, 2_590_000);
        assert_eq!(full.exponent, -8);
        assert_eq!(full.publish_time, 1_796_134_897);
        let partial = parse_price_update(&sample(0)).unwrap();
        assert!(!partial.fully_verified);
        assert_eq!(partial.price, full.price);
        assert_eq!(partial.publish_time, full.publish_time);
    }

    #[test]
    fn rejects_bad_data() {
        let mut bad = sample(1);
        bad[0] ^= 1;
        assert!(parse_price_update(&bad).is_err());
        assert!(parse_price_update(&sample(1)[..60]).is_err());
        assert!(parse_price_update(&sample(2)).is_err());
    }
}
