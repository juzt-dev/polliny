mod common;

use {
    anchor_lang::{error::ErrorCode as AnchorError, prelude::Pubkey},
    anchor_spl::token::spl_token,
    common::*,
    litesvm_token::get_spl_account,
    polliny::errors::PollinyError,
    solana_signer::Signer,
};

#[test]
fn init_config_sets_fields() {
    let mut env = TestEnv::new();
    let admin = env.admin.insecure_clone();
    let (mint, treasury, attestor) = (env.usdc_mint, env.treasury, env.attestor.pubkey());

    let ix = ix_init_config(&admin.pubkey(), &mint, &treasury, &attestor, 200);
    env.send(ix, &[&admin]).unwrap();

    let config = env.config();
    assert_eq!(config.admin, admin.pubkey());
    assert_eq!(config.attestor, attestor);
    assert_eq!(config.fee_bps, 200);
    assert_eq!(config.treasury, treasury);
    assert_eq!(config.usdc_mint, mint);
    let (_, bump) = Pubkey::find_program_address(&[b"config"], &polliny::ID);
    assert_eq!(config.bump, bump);

    let again = ix_init_config(&admin.pubkey(), &mint, &treasury, &attestor, 300);
    assert_account_in_use(env.send(again, &[&admin]));
    assert_eq!(env.config().fee_bps, 200);
}

#[test]
fn init_config_requires_upgrade_authority() {
    let mut env = TestEnv::new();
    let (mint, treasury, attestor) = (env.usdc_mint, env.treasury, env.attestor.pubkey());

    let squatter = env.funded_wallet();
    let ix = ix_init_config(&squatter.pubkey(), &mint, &treasury, &attestor, 200);
    assert_error(env.send(ix, &[&squatter]), PollinyError::Unauthorized);
    assert!(env.svm.get_account(&config_pda()).is_none());

    let admin = env.admin.insecure_clone();
    let ix = ix_init_config(&admin.pubkey(), &mint, &treasury, &attestor, 200);
    env.send(ix, &[&admin]).unwrap();
    assert_eq!(env.config().admin, admin.pubkey());
}

#[test]
fn init_config_rejects_fee_over_10000() {
    let mut env = TestEnv::new();
    let admin = env.admin.insecure_clone();
    let (mint, treasury, attestor) = (env.usdc_mint, env.treasury, env.attestor.pubkey());

    let ix = ix_init_config(&admin.pubkey(), &mint, &treasury, &attestor, 10_001);
    assert_error(env.send(ix, &[&admin]), PollinyError::InvalidBps);
}

#[test]
fn update_config_admin_only() {
    let mut env = TestEnv::with_config(200);
    let admin = env.admin.insecure_clone();
    let new_attestor = Pubkey::new_unique();

    let stranger = env.funded_wallet();
    let ix = ix_update_config(&stranger.pubkey(), &new_attestor, 300);
    assert_error(env.send(ix, &[&stranger]), PollinyError::Unauthorized);

    let ix = ix_update_config(&admin.pubkey(), &new_attestor, 10_001);
    assert_error(env.send(ix, &[&admin]), PollinyError::InvalidBps);

    let ix = ix_update_config(&admin.pubkey(), &new_attestor, 300);
    env.send(ix, &[&admin]).unwrap();
    let config = env.config();
    assert_eq!(config.attestor, new_attestor);
    assert_eq!(config.fee_bps, 300);
}

#[test]
fn create_reward_vault_sets_fields_and_vault() {
    let mut env = TestEnv::with_config(200);
    let authority = env.open_vault();
    let reward_vault_key = reward_vault_pda(&authority.pubkey());

    let reward_vault = env.reward_vault(&authority.pubkey());
    assert_eq!(reward_vault.authority, authority.pubkey());
    assert_eq!(reward_vault.free_balance, 0);
    assert_eq!(reward_vault.locked_balance, 0);
    assert_eq!(reward_vault.amount_released, 0);

    let vault_key = vault_token_pda(&reward_vault_key);
    let vault = get_spl_account::<spl_token::state::Account>(&env.svm, &vault_key).unwrap();
    assert_eq!(vault.mint, env.usdc_mint);
    assert_eq!(vault.owner, reward_vault_key);
    assert_eq!(vault.amount, 0);
}

#[test]
fn create_reward_vault_rejects_other_mint() {
    let mut env = TestEnv::with_config(200);
    let other_mint = env.other_mint();
    let authority = env.funded_wallet();

    let ix = ix_open_reward_vault(&authority.pubkey(), &other_mint);
    assert_error(env.send(ix, &[&authority]), AnchorError::ConstraintAddress);
}

#[test]
fn deposit_moves_tokens_to_vault() {
    let mut env = TestEnv::with_config(200);
    let authority = env.open_vault();
    let from = env.usdc_account(&authority.pubkey());
    env.mint_usdc(&from, 30 * USDC);

    let ix = ix_deposit(&authority.pubkey(), &env.usdc_mint, &from, 20_000_000);
    env.send(ix, &[&authority]).unwrap();

    let vault = vault_token_pda(&reward_vault_pda(&authority.pubkey()));
    assert_eq!(env.token_balance(&vault), 20_000_000);
    assert_eq!(env.token_balance(&from), 10_000_000);
    let reward_vault = env.reward_vault(&authority.pubkey());
    assert_eq!(reward_vault.free_balance, 20_000_000);
    assert_eq!(reward_vault.locked_balance, 0);
}

#[test]
fn deposit_rejects_other_mint() {
    let mut env = TestEnv::with_config(200);
    let authority = env.open_vault();
    let other_mint = env.other_mint();
    let from = env.token_account_for(&other_mint, &authority.pubkey());

    let ix = ix_deposit(&authority.pubkey(), &other_mint, &from, 1);
    assert_error(env.send(ix, &[&authority]), AnchorError::ConstraintAddress);
    assert_eq!(env.reward_vault(&authority.pubkey()).free_balance, 0);
}

#[test]
fn withdraw_only_from_free_balance() {
    let mut env = TestEnv::with_config(200);
    let authority = env.open_vault();
    env.fund_vault(&authority, 20_000_000);
    let reward_vault_key = reward_vault_pda(&authority.pubkey());
    let mint = env.usdc_mint;
    let to = env.usdc_account(&authority.pubkey());

    let ix = ix_withdraw(&authority.pubkey(), &reward_vault_key, &mint, &to, 25_000_000);
    let res = env.send(ix, &[&authority]);
    assert_error(res, PollinyError::InsufficientFreeBalance);

    let ix = ix_withdraw(&authority.pubkey(), &reward_vault_key, &mint, &to, 5_000_000);
    env.send(ix, &[&authority]).unwrap();

    assert_eq!(env.reward_vault(&authority.pubkey()).free_balance, 15_000_000);
    assert_eq!(env.token_balance(&vault_token_pda(&reward_vault_key)), 15_000_000);
    assert_eq!(env.token_balance(&to), 5_000_000);
}

#[test]
fn withdraw_by_non_authority_fails() {
    let mut env = TestEnv::with_config(200);
    let authority = env.open_vault();
    env.fund_vault(&authority, 20_000_000);
    let reward_vault_key = reward_vault_pda(&authority.pubkey());

    let thief = env.funded_wallet();
    let to = env.usdc_account(&thief.pubkey());
    let ix = ix_withdraw(&thief.pubkey(), &reward_vault_key, &env.usdc_mint, &to, 5_000_000);
    assert_error(env.send(ix, &[&thief]), PollinyError::Unauthorized);

    assert_eq!(env.reward_vault(&authority.pubkey()).free_balance, 20_000_000);
    assert_eq!(env.token_balance(&vault_token_pda(&reward_vault_key)), 20_000_000);
}
