//! Hand-built CPIs into pm-AMM (`GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y`).
//! Discriminators and account order come from pm-AMM's published IDL (idl/pm_amm.json).

use anchor_lang::prelude::*;
use anchor_lang::solana_program::instruction::{AccountMeta, Instruction};
use anchor_lang::solana_program::program::invoke_signed;

pub const PM_AMM_PROGRAM_ID: Pubkey = pubkey!("GV1FMGHRYBjQLaghE5fnGuYCuCcpdt3GD5xEX3TwN16y");
pub const MARKET_SEED: &[u8] = b"market";

const IX_INITIALIZE_MARKET: [u8; 8] = [35, 35, 189, 193, 155, 48, 170, 203];
const IX_RESOLVE_MARKET: [u8; 8] = [155, 23, 80, 173, 46, 74, 23, 239];

pub fn market_pda(program_id: &Pubkey, market_id: u64) -> Pubkey {
    Pubkey::find_program_address(&[MARKET_SEED, &market_id.to_le_bytes()], program_id).0
}

pub struct InitializeMarketAccounts<'a, 'info> {
    pub authority: &'a AccountInfo<'info>,
    pub market: &'a AccountInfo<'info>,
    pub collateral_mint: &'a AccountInfo<'info>,
    pub yes_mint: &'a AccountInfo<'info>,
    pub no_mint: &'a AccountInfo<'info>,
    pub vault: &'a AccountInfo<'info>,
    pub yes_metadata: &'a AccountInfo<'info>,
    pub no_metadata: &'a AccountInfo<'info>,
    pub token_metadata_program: &'a AccountInfo<'info>,
    pub system_program: &'a AccountInfo<'info>,
    pub token_program: &'a AccountInfo<'info>,
    pub rent: &'a AccountInfo<'info>,
    pub pm_amm_program: &'a AccountInfo<'info>,
}

pub fn initialize_market(
    a: InitializeMarketAccounts,
    market_id: u64,
    end_ts: i64,
    name: &str,
    initial_price_bps: u16,
    signer_seeds: &[&[&[u8]]],
) -> Result<()> {
    let mut data = Vec::with_capacity(8 + 8 + 8 + 4 + name.len() + 2);
    data.extend_from_slice(&IX_INITIALIZE_MARKET);
    data.extend_from_slice(&market_id.to_le_bytes());
    data.extend_from_slice(&end_ts.to_le_bytes());
    data.extend_from_slice(&(name.len() as u32).to_le_bytes());
    data.extend_from_slice(name.as_bytes());
    data.extend_from_slice(&initial_price_bps.to_le_bytes());

    let ix = Instruction {
        program_id: a.pm_amm_program.key(),
        accounts: vec![
            AccountMeta::new(a.authority.key(), true),
            AccountMeta::new(a.market.key(), false),
            AccountMeta::new_readonly(a.collateral_mint.key(), false),
            AccountMeta::new(a.yes_mint.key(), false),
            AccountMeta::new(a.no_mint.key(), false),
            AccountMeta::new(a.vault.key(), false),
            AccountMeta::new(a.yes_metadata.key(), false),
            AccountMeta::new(a.no_metadata.key(), false),
            AccountMeta::new_readonly(a.token_metadata_program.key(), false),
            AccountMeta::new_readonly(a.system_program.key(), false),
            AccountMeta::new_readonly(a.token_program.key(), false),
            AccountMeta::new_readonly(a.rent.key(), false),
        ],
        data,
    };
    invoke_signed(
        &ix,
        &[
            a.authority.clone(),
            a.market.clone(),
            a.collateral_mint.clone(),
            a.yes_mint.clone(),
            a.no_mint.clone(),
            a.vault.clone(),
            a.yes_metadata.clone(),
            a.no_metadata.clone(),
            a.token_metadata_program.clone(),
            a.system_program.clone(),
            a.token_program.clone(),
            a.rent.clone(),
            a.pm_amm_program.clone(),
        ],
        signer_seeds,
    )?;
    Ok(())
}

/// `winning_side` uses pm-AMM's stored encoding (1 = YES, 2 = NO); the instruction
/// argument is the Borsh `Side` enum (0 = Yes, 1 = No).
pub fn resolve_market<'info>(
    authority: &AccountInfo<'info>,
    market: &AccountInfo<'info>,
    pm_amm_program: &AccountInfo<'info>,
    winning_side: u8,
    signer_seeds: &[&[&[u8]]],
) -> Result<()> {
    let side_arg: u8 = if winning_side == crate::logic::SIDE_YES { 0 } else { 1 };
    let mut data = IX_RESOLVE_MARKET.to_vec();
    data.push(side_arg);
    let ix = Instruction {
        program_id: pm_amm_program.key(),
        accounts: vec![
            AccountMeta::new_readonly(authority.key(), true),
            AccountMeta::new(market.key(), false),
        ],
        data,
    };
    invoke_signed(
        &ix,
        &[authority.clone(), market.clone(), pm_amm_program.clone()],
        signer_seeds,
    )?;
    Ok(())
}
