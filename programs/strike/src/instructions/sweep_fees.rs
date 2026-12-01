use anchor_lang::prelude::*;
use anchor_spl::token::{self, Token, TokenAccount, Transfer};

use crate::errors::StrikeError;
use crate::state::*;

#[derive(Accounts)]
pub struct SweepFees<'info> {
    pub admin: Signer<'info>,

    #[account(
        seeds = [Config::SEED],
        bump = config.bump,
        has_one = admin @ StrikeError::Unauthorized,
    )]
    pub config: Box<Account<'info, Config>>,

    /// CHECK: signer PDA that owns the creator-fee token account.
    #[account(seeds = [AUTHORITY_SEED], bump)]
    pub authority: SystemAccount<'info>,

    #[account(
        mut,
        token::mint = config.collateral_mint,
        token::authority = authority,
    )]
    pub fee_account: Box<Account<'info, TokenAccount>>,

    #[account(mut, token::mint = config.collateral_mint)]
    pub destination: Box<Account<'info, TokenAccount>>,

    pub token_program: Program<'info, Token>,
}

pub fn sweep_fees_handler(ctx: Context<SweepFees>, amount: u64) -> Result<()> {
    let bump = ctx.bumps.authority;
    let seeds: &[&[u8]] = &[AUTHORITY_SEED, &[bump]];
    token::transfer(
        CpiContext::new_with_signer(
            ctx.accounts.token_program.key(),
            Transfer {
                from: ctx.accounts.fee_account.to_account_info(),
                to: ctx.accounts.destination.to_account_info(),
                authority: ctx.accounts.authority.to_account_info(),
            },
            &[seeds],
        ),
        amount,
    )
}
