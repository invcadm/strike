use anchor_lang::prelude::*;

use crate::errors::StrikeError;
use crate::logic::{DIRECTION_ABOVE, DIRECTION_BELOW};
use crate::pm_amm;
use crate::state::*;

#[derive(Accounts)]
#[instruction(args: CreateMarketArgs)]
pub struct CreateStrikeMarket<'info> {
    #[account(mut)]
    pub keeper: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        has_one = keeper @ StrikeError::Unauthorized,
    )]
    pub config: Box<Account<'info, Config>>,

    /// System-owned PDA holding lamports; pays rent for the pm-AMM accounts and
    /// becomes `market.authority`. The keeper tops it up in the same transaction.
    #[account(mut, seeds = [AUTHORITY_SEED], bump)]
    pub authority: SystemAccount<'info>,

    #[account(
        init,
        payer = keeper,
        space = 8 + StrikeMarket::INIT_SPACE,
        seeds = [StrikeMarket::SEED, pm_market.key().as_ref()],
        bump,
    )]
    pub strike_market: Box<Account<'info, StrikeMarket>>,

    /// CHECK: pm-AMM market PDA, created by the CPI; address checked in the handler.
    #[account(mut)]
    pub pm_market: UncheckedAccount<'info>,
    /// CHECK: must equal config.collateral_mint.
    #[account(address = config.collateral_mint)]
    pub collateral_mint: UncheckedAccount<'info>,
    /// CHECK: created and checked by pm-AMM.
    #[account(mut)]
    pub yes_mint: UncheckedAccount<'info>,
    /// CHECK: created and checked by pm-AMM.
    #[account(mut)]
    pub no_mint: UncheckedAccount<'info>,
    /// CHECK: created and checked by pm-AMM.
    #[account(mut)]
    pub vault: UncheckedAccount<'info>,
    /// CHECK: created by Metaplex via pm-AMM.
    #[account(mut)]
    pub yes_metadata: UncheckedAccount<'info>,
    /// CHECK: created by Metaplex via pm-AMM.
    #[account(mut)]
    pub no_metadata: UncheckedAccount<'info>,
    /// CHECK: address checked by pm-AMM.
    pub token_metadata_program: UncheckedAccount<'info>,
    /// CHECK: address checked by pm-AMM.
    pub token_program: UncheckedAccount<'info>,
    /// CHECK: rent sysvar, checked by pm-AMM.
    pub rent: UncheckedAccount<'info>,
    /// CHECK: must equal config.pm_amm_program.
    #[account(executable, address = config.pm_amm_program)]
    pub pm_amm_program: UncheckedAccount<'info>,

    pub system_program: Program<'info, System>,
}

pub fn create_strike_market_handler(ctx: Context<CreateStrikeMarket>, args: CreateMarketArgs) -> Result<()> {
    let config = &ctx.accounts.config;
    let now = Clock::get()?.unix_timestamp;

    require!(!config.paused, StrikeError::Paused);
    require!(config.feed_allowed(&args.feed_id), StrikeError::FeedNotAllowed);
    require!(
        args.direction == DIRECTION_BELOW || args.direction == DIRECTION_ABOVE,
        StrikeError::InvalidDirection
    );
    require!(args.strike_price > 0, StrikeError::InvalidStrike);
    require!(
        (100..=9900).contains(&args.initial_price_bps),
        StrikeError::InvalidBps
    );
    // pm-AMM requires end_ts > now + 300.
    require!(args.trading_end_ts > now + 300, StrikeError::InvalidEndTs);
    require!(
        !args.name.is_empty() && args.name.len() <= 64,
        StrikeError::NameTooLong
    );
    require_keys_eq!(
        ctx.accounts.pm_market.key(),
        pm_amm::market_pda(&config.pm_amm_program, args.market_id),
        StrikeError::InvalidPmMarket
    );

    let bump = ctx.bumps.authority;
    let seeds: &[&[u8]] = &[AUTHORITY_SEED, &[bump]];

    pm_amm::initialize_market(
        pm_amm::InitializeMarketAccounts {
            authority: &ctx.accounts.authority.to_account_info(),
            market: &ctx.accounts.pm_market.to_account_info(),
            collateral_mint: &ctx.accounts.collateral_mint.to_account_info(),
            yes_mint: &ctx.accounts.yes_mint.to_account_info(),
            no_mint: &ctx.accounts.no_mint.to_account_info(),
            vault: &ctx.accounts.vault.to_account_info(),
            yes_metadata: &ctx.accounts.yes_metadata.to_account_info(),
            no_metadata: &ctx.accounts.no_metadata.to_account_info(),
            token_metadata_program: &ctx.accounts.token_metadata_program.to_account_info(),
            system_program: &ctx.accounts.system_program.to_account_info(),
            token_program: &ctx.accounts.token_program.to_account_info(),
            rent: &ctx.accounts.rent.to_account_info(),
            pm_amm_program: &ctx.accounts.pm_amm_program.to_account_info(),
        },
        args.market_id,
        args.trading_end_ts,
        &args.name,
        args.initial_price_bps,
        &[seeds],
    )?;

    let sm = &mut ctx.accounts.strike_market;
    sm.pm_market = ctx.accounts.pm_market.key();
    sm.market_id = args.market_id;
    sm.feed_id = args.feed_id;
    sm.strike_price = args.strike_price;
    sm.strike_expo = args.strike_expo;
    sm.direction = args.direction;
    sm.mode = MODE_AT_EXPIRY;
    sm.trading_end_ts = args.trading_end_ts;
    sm.obs_start_ts = args.trading_end_ts;
    sm.bucket_secs = config.bucket_secs;
    sm.bucket_count = config.bucket_count;
    sm.min_filled = config.min_filled;
    sm.max_conf_bps = config.max_conf_bps;
    sm.settle_grace_secs = config.settle_grace_secs;
    sm.fallback_delay_secs = config.fallback_delay_secs;
    sm.prices = [0; crate::logic::MAX_BUCKETS];
    sm.publish_times = [0; crate::logic::MAX_BUCKETS];
    sm.filled_mask = 0;
    sm.status = STATUS_OPEN;
    sm.settle_price = 0;
    sm.winning_side = 0;
    sm.created_at = now;
    sm.settled_at = 0;
    sm.bump = ctx.bumps.strike_market;

    emit!(MarketCreated {
        strike_market: sm.key(),
        pm_market: sm.pm_market,
        market_id: sm.market_id,
        feed_id: sm.feed_id,
        strike_price: sm.strike_price,
        strike_expo: sm.strike_expo,
        direction: sm.direction,
        trading_end_ts: sm.trading_end_ts,
    });
    Ok(())
}
