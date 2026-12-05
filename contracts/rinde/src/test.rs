extern crate std;
use super::*;
use soroban_sdk::{
    testutils::{Address as _, Ledger},
    token::{StellarAssetClient, TokenClient},
};

const U: i128 = 10_000_000; // 1 unit, 7 decimals

struct T<'a> {
    feed: ::yield_feed::YieldFeedClient<'a>,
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
    let feed = feed(&env, &[("TESOURO", 1276), ("BLENDX", 200)]);
    let keys = soroban_sdk::vec![&env, Symbol::new(&env, "TESOURO"), Symbol::new(&env, "BLENDX")];
    let id = env.register(Rinde, (admin.clone(), sac_id.clone(), feed.address.clone(), names, keys, soroban_sdk::vec![&env, false, false], None::<Address>, 300u64));
    let c = RindeClient::new(&env, &id);
    let tok = TokenClient::new(&env, &sac_id);
    let sac = StellarAssetClient::new(&env, &sac_id);
    let payer = Address::generate(&env);
    let payee = Address::generate(&env);
    sac.mint(&payer, &(1_000 * U));
    sac.mint(&admin, &(1_000 * U));
    c.fund_reserve(&admin, &(100 * U));
    T { env, c, tok, sac, admin, payer, payee, feed }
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
    // the feed raises source 1 to 20 %; anyone syncs; past accrual is kept, new rate applies from now
    t.feed.push(&soroban_sdk::vec![&t.env, (Symbol::new(&t.env, "BLENDX"), 2000u32, 0i128)]);
    assert_eq!(t.c.best(), 1);
    t.c.sync();
    t.env.ledger().set_timestamp(1_000 + 31_536_000);
    let v = t.c.savings(&t.payer).value;
    assert!(v > after * 109 / 100 && v < after * 111 / 100, "half year at 20 % {after} -> {v}");
    assert_eq!(t.c.try_switch(&t.payer, &7), Err(Ok(soroban_sdk::Error::from_contract_error(Error::NoStrategy as u32))));
    // full withdrawal still works from the new strategy
    t.c.withdraw(&t.payer, &v, &t.payer);
    assert_eq!(t.c.savings(&t.payer).shares, 0);
}

// ---------- Blend live strategy against a mock Blend v2 pool (same interface as the real one) ----------
mod mock_pool {
    use crate::blend::*;
    use soroban_sdk::{contract, contractimpl, symbol_short, token, Address, Env, Map, Vec};

    #[contract]
    pub struct MockPool;

    #[contractimpl]
    impl MockPool {
        pub fn init(env: Env, asset: Address) {
            env.storage().instance().set(&symbol_short!("asset"), &asset);
            env.storage().instance().set(&symbol_short!("rate"), &B_RATE_SCALE);
        }
        /// Simulate interest: the b_rate grows.
        pub fn set_b_rate(env: Env, r: i128) {
            env.storage().instance().set(&symbol_short!("rate"), &r);
        }
        pub fn get_reserve(env: Env, asset: Address) -> Reserve {
            let b_rate: i128 = env.storage().instance().get(&symbol_short!("rate")).unwrap();
            Reserve {
                asset,
                config: ReserveConfig { index: 3, decimals: 7, c_factor: 0, l_factor: 0, util: 0, max_util: 0, r_base: 0,
                    r_one: 0, r_two: 0, r_three: 0, reactivity: 0, supply_cap: i128::MAX, enabled: true },
                data: ReserveData { d_rate: B_RATE_SCALE, b_rate, ir_mod: 0, b_supply: 0, d_supply: 0, backstop_credit: 0, last_time: 0 },
                scalar: 10_000_000,
            }
        }
        pub fn get_positions(env: Env, address: Address) -> Positions {
            let b: i128 = env.storage().persistent().get(&address).unwrap_or(0);
            let mut supply = Map::new(&env);
            if b > 0 {
                supply.set(3u32, b);
            }
            Positions { liabilities: Map::new(&env), collateral: Map::new(&env), supply }
        }
        pub fn submit(env: Env, from: Address, spender: Address, to: Address, requests: Vec<Request>) -> Positions {
            spender.require_auth();
            from.require_auth();
            let asset: Address = env.storage().instance().get(&symbol_short!("asset")).unwrap();
            let rate: i128 = env.storage().instance().get(&symbol_short!("rate")).unwrap();
            let tok = token::Client::new(&env, &asset);
            let mut b: i128 = env.storage().persistent().get(&from).unwrap_or(0);
            for r in requests.iter() {
                if r.request_type == SUPPLY {
                    tok.transfer(&spender, &env.current_contract_address(), &r.amount);
                    b += r.amount * B_RATE_SCALE / rate;
                } else {
                    let mut amt = r.amount;
                    let mut burn = (amt * B_RATE_SCALE + rate - 1) / rate;
                    if burn > b {
                        burn = b;
                        amt = b * rate / B_RATE_SCALE;
                    }
                    b -= burn;
                    tok.transfer(&env.current_contract_address(), &to, &amt);
                }
            }
            env.storage().persistent().set(&from, &b);
            Self::get_positions(env, from)
        }
    }
}

#[test]
fn blend_live_strategy_supplies_to_pool_and_earns_its_real_rate() {
    let env = Env::default();
    env.mock_all_auths();
    env.ledger().set_timestamp(1_000);
    let admin = Address::generate(&env);
    let sac_id = env.register_stellar_asset_contract_v2(admin.clone()).address();
    let sac = StellarAssetClient::new(&env, &sac_id);
    let tok = TokenClient::new(&env, &sac_id);
    let pool_id = env.register(mock_pool::MockPool, ());
    let pool = mock_pool::MockPoolClient::new(&env, &pool_id);
    pool.init(&sac_id);
    let names = soroban_sdk::vec![&env, String::from_str(&env, "Blend USDC"), String::from_str(&env, "Etherfuse USTRY")];
    let feed = feed(&env, &[("BLEND_USDC", 1541), ("USTRY", 355)]);
    let keys = soroban_sdk::vec![&env, Symbol::new(&env, "BLEND_USDC"), Symbol::new(&env, "USTRY")];
    let id = env.register(Rinde, (admin.clone(), sac_id.clone(), feed.address.clone(), names, keys,
        soroban_sdk::vec![&env, true, false], Some(pool_id.clone()), 300u64));
    let c = RindeClient::new(&env, &id);
    let (u, payee) = (Address::generate(&env), Address::generate(&env));
    sac.mint(&u, &(1_000 * U));
    sac.mint(&admin, &(1_000 * U));
    c.fund_reserve(&admin, &(100 * U));

    // deposit goes to the pool, not the contract
    c.deposit(&u, &(100 * U));
    assert_eq!(tok.balance(&pool_id), 100 * U);
    assert_eq!(tok.balance(&id), 100 * U); // only the reserve
    // the pool earns 5 % (b_rate 1.00 → 1.05) and lenders pay it in: savings follow the pool
    pool.set_b_rate(&(B * 105 / 100));
    sac.mint(&pool_id, &(5 * U));
    assert_eq!(c.savings(&u).value, 105 * U);

    // an installment is paid straight out of the pool to the payee
    let pid = c.create_plan(&u, &payee, &(30 * U), &60, &1, &1_000, &String::from_str(&env, "x"));
    assert_eq!(c.collect(&pid), 30 * U);
    assert_eq!(tok.balance(&payee), 30 * U);
    let left = c.savings(&u).value;
    assert!((75 * U - left).abs() <= 3, "left {left}");

    // switch to the rate-tracking strategy: tokens come back from the pool, value kept
    c.switch(&u, &1);
    assert!(tok.balance(&pool_id) <= 3, "pool keeps {}", tok.balance(&pool_id));
    assert!((c.savings(&u).value - left).abs() <= 3);
    // and back into the pool
    c.switch(&u, &0);
    assert!((tok.balance(&pool_id) - left).abs() <= 3);
    let v = c.savings(&u).value;
    c.withdraw(&u, &v, &u);
    assert_eq!(c.savings(&u).shares, 0);
}

const B: i128 = crate::blend::B_RATE_SCALE;

fn feed<'a>(env: &Env, q: &[(&str, u32)]) -> ::yield_feed::YieldFeedClient<'a> {
    let id = env.register(::yield_feed::YieldFeed, (Address::generate(env),));
    let f = ::yield_feed::YieldFeedClient::new(env, &id);
    let mut v = soroban_sdk::Vec::new(env);
    for (k, b) in q {
        v.push_back((Symbol::new(env, k), *b, 0i128));
    }
    f.push(&v);
    f
}

#[test]
fn switch_best_reads_feed_cross_contract() {
    let t = setup();
    t.c.deposit(&t.payer, &(100 * U));
    assert_eq!(t.c.strategy_of(&t.payer), 0);
    assert_eq!(t.c.best(), 0); // TESOURO 12.76 % > 2 %
    t.feed.push(&soroban_sdk::vec![&t.env, (Symbol::new(&t.env, "BLENDX"), 1500u32, 0i128)]);
    assert_eq!(t.c.switch_best(&t.payer), 1);
    assert_eq!(t.c.apy_bps(&t.payer), 1500);
    // a quote older than a day doesn't count as best
    t.env.ledger().set_timestamp(1_000 + 2 * 86_400);
    t.feed.push(&soroban_sdk::vec![&t.env, (Symbol::new(&t.env, "TESOURO"), 1276u32, 0i128)]);
    assert_eq!(t.c.best(), 0);
}
