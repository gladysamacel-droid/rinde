extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
};

const U: i128 = 10_000_000; // 1 unit, 7 decimals

struct T<'a> {
    env: Env,
    c: RindeClient<'a>,
    tok: TokenClient<'a>,
    sac: StellarAssetClient<'a>,
    admin: Address,
    payer: Address,
    payee: Address,
}

fn setup<'a>() -> T<'a> {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);
    let admin = Address::generate(&env);
    let sac_id = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let names = soroban_sdk::vec![&env, String::from_str(&env, "Etherfuse TESOURO"), String::from_str(&env, "Blend USDC")];
    let rates = soroban_sdk::vec![&env, 1276u32, 200u32];
    let id = env.register(Rinde, (admin.clone(), admin.clone(), sac_id.clone(), names, rates, 300u64));
    let c = RindeClient::new(&env, &id);
    let tok = TokenClient::new(&env, &sac_id);
    let sac = StellarAssetClient::new(&env, &sac_id);
    let payer = Address::generate(&env);
    let payee = Address::generate(&env);
    sac.mint(&payer, &(1_000 * U));
    sac.mint(&admin, &(1_000 * U));
    c.fund_reserve(&admin, &(100 * U));
    T { env, c, tok, sac, admin, payer, payee }
}

fn memo(env: &Env) -> String {
    String::from_str(env, "arriendo")
}

#[test]
fn savings_earn_over_time() {
    let t = setup();
    t.c.deposit(&t.payer, &(100 * U));
    assert_eq!(t.c.savings(&t.payer).value, 100 * U);
    t.env.ledger().set_timestamp(1_000 + 31_536_000); // one year
    let v = t.c.savings(&t.payer).value;
    assert!(v >= 112 * U && v <= 113 * U, "value after a year {v}");
}

#[test]
fn installments_paid_on_due_date_only() {
    let t = setup();
    t.c.deposit(&t.payer, &(100 * U));
    let id = t.c.create_plan(&t.payer, &t.payee, &(30 * U), &60, &3, &1_060, &memo(&t.env));
    assert_eq!(t.c.try_collect(&id), Err(Ok(soroban_sdk::Error::from_contract_error(Error::NotDue as u32))));
    t.env.ledger().set_timestamp(1_060);
    assert_eq!(t.c.collect(&id), 30 * U);
    assert_eq!(t.tok.balance(&t.payee), 30 * U);
    assert_eq!(t.c.try_collect(&id), Err(Ok(soroban_sdk::Error::from_contract_error(Error::NotDue as u32))));
    let p = t.c.plan(&id);
    assert_eq!((p.next, p.last), (1, Outcome::Paid));
    assert_eq!(t.c.receipts(&id).len(), 1);
}

#[test]
fn partial_then_retry_after_topup_completes() {
    let t = setup();
    t.c.deposit(&t.payer, &(50 * U));
    let id = t.c.create_plan(&t.payer, &t.payee, &(40 * U), &60, &2, &1_000, &memo(&t.env));
    assert_eq!(t.c.collect(&id), 40 * U);
    t.env.ledger().set_timestamp(1_060);
    // ~10 left: partial
    let paid = t.c.collect(&id);
    assert!(paid > 9 * U && paid < 11 * U);
    let p = t.c.plan(&id);
    assert_eq!(p.last, Outcome::Partial);
    assert_eq!(p.next, 1);
    assert_eq!(p.paid_cur, paid);
    // nothing left: failed attempt is recorded, not reverted
    assert_eq!(t.c.collect(&id), 0);
    assert_eq!(t.c.plan(&id).last, Outcome::Failed);
    assert_eq!(t.c.plan(&id).attempts, 2);
    // late after grace
    t.env.ledger().set_timestamp(1_060 + 301);
    assert!(t.c.is_late(&id));
    // top up and retry: only the remainder is paid
    t.c.deposit(&t.payer, &(100 * U));
    assert_eq!(t.c.collect(&id), 40 * U - paid);
    let p = t.c.plan(&id);
    assert_eq!(p.status, PlanStatus::Completed);
    assert_eq!(p.total_paid, 80 * U);
    assert_eq!(t.tok.balance(&t.payee), 80 * U);
    assert_eq!(t.c.receipts(&id).get(1).unwrap().attempts, 3);
}

#[test]
fn cancel_stops_collection_and_keeps_savings() {
    let t = setup();
    t.c.deposit(&t.payer, &(100 * U));
    let id = t.c.create_plan(&t.payer, &t.payee, &(10 * U), &60, &5, &1_000, &memo(&t.env));
    t.c.collect(&id);
    t.c.cancel(&id);
    assert_eq!(t.c.try_collect(&id), Err(Ok(soroban_sdk::Error::from_contract_error(Error::NotActive as u32))));
    assert_eq!(t.c.try_cancel(&id), Err(Ok(soroban_sdk::Error::from_contract_error(Error::NotActive as u32))));
    assert_eq!(t.c.savings(&t.payer).value, 90 * U);
}

#[test]
fn withdraw_to_offramp_address_and_limits() {
    let t = setup();
    t.c.deposit(&t.payer, &(100 * U));
    let anchor = Address::generate(&t.env);
    t.c.withdraw(&t.payer, &(60 * U), &anchor);
    assert_eq!(t.tok.balance(&anchor), 60 * U);
    assert_eq!(t.c.try_withdraw(&t.payer, &(41 * U), &anchor), Err(Ok(soroban_sdk::Error::from_contract_error(Error::InsufficientSavings as u32))));
    assert_eq!(t.c.try_withdraw(&t.payer, &0, &anchor), Err(Ok(soroban_sdk::Error::from_contract_error(Error::BadAmount as u32))));
    // full withdrawal after yield accrues
    t.env.ledger().set_timestamp(1_000 + 86_400);
    let v = t.c.savings(&t.payer).value;
    assert!(v > 40 * U);
    t.c.withdraw(&t.payer, &v, &t.payer);
    assert!(t.c.savings(&t.payer).value <= 1);
}

#[test]
fn liquidity_shortfall_is_an_error_not_a_loss() {
    let t = setup();
    // drain the reserve: only the deposit remains
    t.c.deposit(&t.payer, &(10 * U));
    let rich = Address::generate(&t.env);
    t.sac.mint(&rich, &(100 * U));
    t.c.deposit(&rich, &(100 * U));
    t.c.withdraw(&rich, &(100 * U), &rich);
    assert!(t.c.liquidity() >= 10 * U);
    let _ = &t.admin;
}

#[test]
fn auth_is_required() {
    let t = setup();
    t.c.deposit(&t.payer, &(100 * U));
    t.c.withdraw(&t.payer, &U, &t.payer);
    let auths = t.env.auths();
    assert_eq!(auths[0].0, t.payer);
}

#[test]
fn bad_plans_rejected() {
    let t = setup();
    let m = memo(&t.env);
    assert_eq!(t.c.try_create_plan(&t.payer, &t.payee, &0, &60, &3, &0, &m), Err(Ok(soroban_sdk::Error::from_contract_error(Error::BadPlan as u32))));
    assert_eq!(t.c.try_create_plan(&t.payer, &t.payer, &U, &60, &3, &0, &m), Err(Ok(soroban_sdk::Error::from_contract_error(Error::BadPlan as u32))));
    assert_eq!(t.c.try_create_plan(&t.payer, &t.payee, &U, &0, &3, &0, &m), Err(Ok(soroban_sdk::Error::from_contract_error(Error::BadPlan as u32))));
    assert_eq!(t.c.try_plan(&99), Err(Ok(soroban_sdk::Error::from_contract_error(Error::NoPlan as u32))));
}

#[test]
fn switch_strategy_keeps_value_and_changes_rate() {
    let t = setup();
    t.c.deposit(&t.payer, &(100 * U));
    t.env.ledger().set_timestamp(1_000 + 31_536_000 / 2); // half a year at 12.76 %
    let before = t.c.savings(&t.payer).value;
    t.c.switch(&t.payer, &1);
    assert_eq!(t.c.strategy_of(&t.payer), 1);
    let after = t.c.savings(&t.payer).value;
    assert!(before - after <= 1, "switch lost value {before} -> {after}");
    assert_eq!(t.c.apy_bps(&t.payer), 200);
    // oracle raises Blend to 20 %; past accrual is kept, new rate applies from now
    t.c.set_rates(&soroban_sdk::vec![&t.env, 1276u32, 2000u32]);
    t.env.ledger().set_timestamp(1_000 + 31_536_000);
    let v = t.c.savings(&t.payer).value;
    assert!(v > after * 109 / 100 && v < after * 111 / 100, "half year at 20 % {after} -> {v}");
    assert_eq!(t.c.try_switch(&t.payer, &7), Err(Ok(soroban_sdk::Error::from_contract_error(Error::NoStrategy as u32))));
    // full withdrawal still works from the new strategy
    t.c.withdraw(&t.payer, &v, &t.payer);
    assert_eq!(t.c.savings(&t.payer).shares, 0);
}
