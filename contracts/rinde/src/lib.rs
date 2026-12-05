#![no_std]
//! Rinde: savings that earn until the moment they pay.
//!
//! - Users deposit a Stellar asset (via its Stellar Asset Contract) and get shares in the yield
//!   strategy they pick, and can `switch` strategies at any time without losing value.
//!   * A **live** strategy really supplies the tokens to a Blend v2 lending pool (cross-contract
//!     `submit`). Its NAV is the contract's Blend position valued at the pool's b_rate, so the yield
//!     is the pool's real interest.
//!   * An **Etherfuse** strategy reads the stablebond's real rate cross-contract from `yield_feed`
//!     (a relayer pushes Etherfuse's published rate). On testnet the bond itself isn't held: the
//!     accrual is paid from a reserve the admin funds.
//! - A payer schedules installments to a payee. Funds are NOT locked: they keep earning in savings
//!   until each due date, when anyone (a keeper Worker, the payee) calls `collect`.
//! - `collect` never panics for lack of money: it pays what it can and records the installment as
//!   Partial (or Failed if nothing), so the attempt is on-chain. A later `collect` retries the rest.
//! - `withdraw` sends savings to any address — e.g. the user, before an off-ramp to PIX.
mod blend;
/// Client for contracts/yield_feed (same types, declared here so the crates build independently).
mod yield_feed {
    use soroban_sdk::{contractclient, contracttype, Env, Symbol};
    #[contracttype]
    #[derive(Clone, Debug, Eq, PartialEq)]
    pub struct Quote {
        pub bps: u32,
        pub price_usd: i128,
        pub updated: u64,
    }
    #[allow(dead_code)]
    #[contractclient(name = "Client")]
    pub trait Feed {
        fn quote(e: Env, sym: Symbol) -> Quote;
    }
}
use soroban_sdk::{
    auth::{ContractContext, InvokerContractAuthEntry, SubContractInvocation},
    contract, contracterror, contractimpl, contracttype, panic_with_error, symbol_short, token, vec, Address, Env,
    IntoVal, String, Symbol, Vec,
};

const DAY_LEDGERS: u32 = 17_280;
const BUMP: u32 = 30 * DAY_LEDGERS;
const LOW: u32 = 7 * DAY_LEDGERS;
const SCALE: i128 = 1_000_000_000;
const YEAR: i128 = 31_536_000;

#[contracttype]
enum Key {
    Admin,
    Feed,
    Token,
    Strategies,
    Choice(Address),
    Pool,
    Grace,
    NextPlan,
    Shares(Address),
    Plan(u32),
    Receipts(u32),
    Outgoing(Address),
    Incoming(Address),
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum PlanStatus {
    Active,
    Completed,
    Cancelled,
}

/// Result of the last `collect` on the current installment.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub enum Outcome {
    None,
    Paid,
    Partial,
    Failed,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Plan {
    pub id: u32,
    pub payer: Address,
    pub payee: Address,
    pub amount: i128,
    pub period: u64,
    pub count: u32,
    pub first_due: u64,
    pub memo: String,
    /// Index of the installment being paid (== count when completed).
    pub next: u32,
    /// Already paid toward installment `next`.
    pub paid_cur: i128,
    pub attempts: u32,
    pub last: Outcome,
    pub total_paid: i128,
    pub status: PlanStatus,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Receipt {
    pub n: u32,
    pub due: u64,
    pub paid_at: u64,
    pub amount: i128,
    pub attempts: u32,
}

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Savings {
    pub shares: i128,
    pub value: i128,
}

/// A yield source. `live`: the tokens are really supplied to the Blend pool and NAV is read from it
/// (`rate_bps` is then only the feed's estimate, used to pick the best). Otherwise NAV accrues
/// linearly at `rate_bps`, read from the yield feed and checkpointed on each sync.
#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Strategy {
    pub name: String,
    /// Symbol of this source in the yield feed (e.g. CETES, BLEND_USDC).
    pub key: Symbol,
    pub rate_bps: u32,
    pub nav: i128,
    pub t: u64,
    pub shares: i128,
    pub live: bool,
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    BadAmount = 1,
    InsufficientSavings = 2,
    InsufficientLiquidity = 3,
    BadPlan = 4,
    NoPlan = 5,
    NotActive = 6,
    NotDue = 7,
    NotPayer = 8,
    NoStrategy = 9,
    NoPool = 10,
}

#[contract]
pub struct Rinde;

fn inst<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, k: &Key) -> T {
    env.storage().instance().get(k).unwrap()
}

fn token(env: &Env) -> token::Client<'_> {
    token::Client::new(env, &inst::<Address>(env, &Key::Token))
}

fn strategies(env: &Env) -> Vec<Strategy> {
    inst(env, &Key::Strategies)
}

fn accrued(env: &Env, st: &Strategy) -> i128 {
    let dt = env.ledger().timestamp().saturating_sub(st.t) as i128;
    st.nav + st.nav * (st.rate_bps as i128) * dt / (10_000 * YEAR)
}

fn choice(env: &Env, u: &Address) -> u32 {
    env.storage().persistent().get(&Key::Choice(u.clone())).unwrap_or(0)
}

fn pool(env: &Env) -> blend::PoolClient<'_> {
    match env.storage().instance().get::<_, Address>(&Key::Pool) {
        Some(a) => blend::PoolClient::new(env, &a),
        None => panic_with_error!(env, Error::NoPool),
    }
}

/// Underlying value of this contract's Blend supply position (b_tokens × b_rate).
fn blend_value(env: &Env) -> i128 {
    let p = pool(env);
    let res = p.get_reserve(&inst::<Address>(env, &Key::Token));
    let b = p.get_positions(&env.current_contract_address()).supply.get(res.config.index).unwrap_or(0);
    b * res.data.b_rate / blend::B_RATE_SCALE
}

fn blend_supply(env: &Env, amount: i128) {
    let p = pool(env);
    let me = env.current_contract_address();
    let tok: Address = inst(env, &Key::Token);
    // The pool pulls the tokens with token.transfer(me, pool, amount): pre-authorize that sub-call.
    env.authorize_as_current_contract(vec![
        env,
        InvokerContractAuthEntry::Contract(SubContractInvocation {
            context: ContractContext {
                contract: tok.clone(),
                fn_name: Symbol::new(env, "transfer"),
                args: (me.clone(), p.address.clone(), amount).into_val(env),
            },
            sub_invocations: vec![env],
        }),
    ]);
    p.submit(&me, &me, &me, &vec![env, blend::Request { request_type: blend::SUPPLY, address: tok, amount }]);
}

/// Withdraw `amount` of underlying from the Blend position straight to `to`.
fn blend_withdraw(env: &Env, amount: i128, to: &Address) {
    let me = env.current_contract_address();
    let tok: Address = inst(env, &Key::Token);
    pool(env).submit(&me, &me, to, &vec![env, blend::Request { request_type: blend::WITHDRAW, address: tok, amount }]);
}

fn nav_of(env: &Env, sid: u32) -> i128 {
    let st = strategies(env).get(sid).unwrap();
    if st.live {
        if st.shares > 0 {
            blend_value(env) * SCALE / st.shares
        } else {
            st.nav
        }
    } else {
        accrued(env, &st)
    }
}

fn is_live(env: &Env, u: &Address) -> bool {
    strategies(env).get(choice(env, u)).unwrap().live
}

/// NAV of the strategy `u` is in.
fn nav(env: &Env, u: &Address) -> i128 {
    nav_of(env, choice(env, u))
}

fn add_shares(env: &Env, sid: u32, d: i128) {
    let mut v = strategies(env);
    let mut st = v.get(sid).unwrap();
    st.shares += d;
    v.set(sid, st);
    env.storage().instance().set(&Key::Strategies, &v);
}

fn shares_of(env: &Env, u: &Address) -> i128 {
    let k = Key::Shares(u.clone());
    let s: Option<i128> = env.storage().persistent().get(&k);
    if s.is_some() {
        env.storage().persistent().extend_ttl(&k, LOW, BUMP);
    }
    s.unwrap_or(0)
}

fn set_shares(env: &Env, u: &Address, s: i128) {
    let k = Key::Shares(u.clone());
    env.storage().persistent().set(&k, &s);
    env.storage().persistent().extend_ttl(&k, LOW, BUMP);
}

fn value_of(shares: i128, nav: i128) -> i128 {
    shares * nav / SCALE
}

fn liquidity(env: &Env) -> i128 {
    token(env).balance(&env.current_contract_address())
}

/// What can be paid out right now to `u`: the pool's cash for a live strategy, else the contract's.
fn liquidity_for(env: &Env, u: &Address) -> i128 {
    if is_live(env, u) {
        token(env).balance(&pool(env).address)
    } else {
        liquidity(env)
    }
}

/// Burn the shares worth `amount` from `u` and send `amount` to `to`. Caller checked availability.
fn pay_out(env: &Env, u: &Address, to: &Address, amount: i128) {
    let n = nav(env, u);
    let have = shares_of(env, u);
    let mut burn = (amount * SCALE + n - 1) / n; // round up: never pay more than the shares are worth
    if burn > have {
        burn = have; // rounding dust on a full withdrawal
    }
    set_shares(env, u, have - burn);
    add_shares(env, choice(env, u), -burn);
    if is_live(env, u) {
        blend_withdraw(env, amount, to);
    } else {
        token(env).transfer(&env.current_contract_address(), to, &amount);
    }
}

fn get_plan(env: &Env, id: u32) -> Plan {
    let k = Key::Plan(id);
    match env.storage().persistent().get::<_, Plan>(&k) {
        Some(p) => {
            env.storage().persistent().extend_ttl(&k, LOW, BUMP);
            p
        }
        None => panic_with_error!(env, Error::NoPlan),
    }
}

fn put_plan(env: &Env, p: &Plan) {
    let k = Key::Plan(p.id);
    env.storage().persistent().set(&k, p);
    env.storage().persistent().extend_ttl(&k, LOW, BUMP);
}

fn push_index(env: &Env, k: Key, id: u32) {
    let mut v: Vec<u32> = env.storage().persistent().get(&k).unwrap_or(Vec::new(env));
    v.push_back(id);
    env.storage().persistent().set(&k, &v);
    env.storage().persistent().extend_ttl(&k, LOW, BUMP);
}

fn do_switch(env: &Env, user: Address, to: u32) -> i128 {
    user.require_auth();
    if to >= strategies(env).len() {
        panic_with_error!(env, Error::NoStrategy);
    }
    let from = choice(env, &user);
    if from == to {
        return shares_of(env, &user);
    }
    let have = shares_of(env, &user);
    let value = value_of(have, nav_of(env, from));
    let to_nav = nav_of(env, to); // before moving tokens, so the live NAV isn't skewed
    let minted = value * SCALE / to_nav;
    let list = strategies(env);
    let (from_live, to_live) = (list.get(from).unwrap().live, list.get(to).unwrap().live);
    add_shares(env, from, -have);
    if from_live && value > 0 {
        blend_withdraw(env, value, &env.current_contract_address());
    }
    if to_live && value > 0 {
        blend_supply(env, value);
    }
    add_shares(env, to, minted);
    set_shares(env, &user, minted);
    let k = Key::Choice(user.clone());
    env.storage().persistent().set(&k, &to);
    env.storage().persistent().extend_ttl(&k, LOW, BUMP);
    env.events().publish((symbol_short!("switch"), user), (from, to, value));
    minted
}

fn feed(env: &Env) -> yield_feed::Client<'_> {
    yield_feed::Client::new(env, &inst::<Address>(env, &Key::Feed))
}

fn sync_rates(env: &Env) -> Vec<u32> {
    let f = feed(env);
    let mut v = strategies(env);
    let now = env.ledger().timestamp();
    let mut out = Vec::new(env);
    for i in 0..v.len() {
        let mut st = v.get(i).unwrap();
        if let Ok(Ok(q)) = f.try_quote(&st.key) {
            if !st.live {
                st.nav = accrued(env, &st);
                st.t = now;
            }
            st.rate_bps = q.bps;
        }
        out.push_back(st.rate_bps);
        v.set(i, st);
    }
    env.storage().instance().set(&Key::Strategies, &v);
    env.storage().instance().extend_ttl(LOW, BUMP);
    env.events().publish((symbol_short!("rates"),), out.clone());
    out
}

fn best_idx(env: &Env) -> u32 {
    let f = feed(env);
    let now = env.ledger().timestamp();
    let v = strategies(env);
    let (mut best, mut rate) = (0u32, 0u32);
    for i in 0..v.len() {
        if let Ok(Ok(q)) = f.try_quote(&v.get(i).unwrap().key) {
            if now.saturating_sub(q.updated) <= 86_400 && q.bps > rate {
                best = i;
                rate = q.bps;
            }
        }
    }
    best
}

#[contractimpl]
impl Rinde {
    /// Two adapters behind one strategy interface:
    /// - `live[i] = true`: **Blend adapter**. The tokens are supplied to `blend_pool`.
    /// - `live[i] = false`: **Etherfuse adapter**. It accrues at the rate read from `feed` under `keys[i]`.
    /// Every strategy's current rate comes from `feed` (yield_feed, pushed by a relayer). Strategy 0
    /// is the default for new savers.
    pub fn __constructor(
        env: Env,
        admin: Address,
        token: Address,
        feed: Address,
        names: Vec<String>,
        keys: Vec<Symbol>,
        live: Vec<bool>,
        blend_pool: Option<Address>,
        grace_secs: u64,
    ) {
        if names.len() == 0 || names.len() != keys.len() || names.len() != live.len() {
            panic_with_error!(&env, Error::NoStrategy);
        }
        if blend_pool.is_none() && live.contains(true) {
            panic_with_error!(&env, Error::NoPool);
        }
        if let Some(p) = &blend_pool {
            env.storage().instance().set(&Key::Pool, p);
        }
        let now = env.ledger().timestamp();
        let mut v: Vec<Strategy> = Vec::new(&env);
        for i in 0..names.len() {
            v.push_back(Strategy { name: names.get(i).unwrap(), key: keys.get(i).unwrap(), rate_bps: 0, nav: SCALE, t: now,
                shares: 0, live: live.get(i).unwrap() });
        }
        let s = env.storage().instance();
        s.set(&Key::Admin, &admin);
        s.set(&Key::Feed, &feed);
        s.set(&Key::Token, &token);
        s.set(&Key::Strategies, &v);
        s.set(&Key::Grace, &grace_secs);
        s.set(&Key::NextPlan, &0u32);
        sync_rates(&env);
    }

    pub fn version() -> u32 {
        4
    }

    /// The Blend pool live strategies supply to, if any.
    pub fn blend_pool(env: Env) -> Option<Address> {
        env.storage().instance().get(&Key::Pool)
    }

    pub fn feed(env: Env) -> Address {
        inst(&env, &Key::Feed)
    }

    // ---------- yield strategies ----------

    /// Pull every strategy's current rate from the yield feed (cross-contract). Permissionless: it can
    /// only copy what the feed says. NAVs are checkpointed first, so a new rate applies from now on.
    pub fn sync(env: Env) -> Vec<u32> {
        sync_rates(&env)
    }

    /// Index of the strategy with the highest fresh rate in the feed (quotes older than a day are skipped).
    pub fn best(env: Env) -> u32 {
        best_idx(&env)
    }

    /// Sync rates, then move all of `user`'s savings to the best strategy.
    pub fn switch_best(env: Env, user: Address) -> u32 {
        sync_rates(&env);
        let b = best_idx(&env);
        do_switch(&env, user, b);
        b
    }

    /// Move all of `user`'s savings to strategy `to` (e.g. whichever earns most right now).
    /// Value is preserved: shares are re-minted at the target's NAV (rounded down).
    pub fn switch(env: Env, user: Address, to: u32) -> i128 {
        do_switch(&env, user, to)
    }

    pub fn strategies(env: Env) -> Vec<Strategy> {
        let mut v = strategies(&env);
        for i in 0..v.len() {
            let mut st = v.get(i).unwrap();
            st.nav = nav_of(&env, i);
            v.set(i, st);
        }
        v
    }

    pub fn strategy_of(env: Env, user: Address) -> u32 {
        choice(&env, &user)
    }

    // ---------- savings ----------

    /// Deposit `amount` of the asset; returns the shares minted.
    pub fn deposit(env: Env, user: Address, amount: i128) -> i128 {
        user.require_auth();
        if amount <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        token(&env).transfer(&user, &env.current_contract_address(), &amount);
        let minted = amount * SCALE / nav(&env, &user);
        set_shares(&env, &user, shares_of(&env, &user) + minted);
        add_shares(&env, choice(&env, &user), minted);
        if is_live(&env, &user) {
            blend_supply(&env, amount);
        }
        env.storage().instance().extend_ttl(LOW, BUMP);
        env.events().publish((symbol_short!("deposit"), user), amount);
        minted
    }

    /// Send `amount` of the user's savings to `to` (the user, or an off-ramp deposit address).
    pub fn withdraw(env: Env, user: Address, amount: i128, to: Address) {
        user.require_auth();
        if amount <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        if value_of(shares_of(&env, &user), nav(&env, &user)) < amount {
            panic_with_error!(&env, Error::InsufficientSavings);
        }
        if liquidity_for(&env, &user) < amount {
            panic_with_error!(&env, Error::InsufficientLiquidity);
        }
        pay_out(&env, &user, &to, amount);
        env.events().publish((symbol_short!("withdraw"), user, to), amount);
    }

    /// Admin tops up the yield reserve (tokens in, no shares minted).
    pub fn fund_reserve(env: Env, from: Address, amount: i128) {
        from.require_auth();
        if amount <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        token(&env).transfer(&from, &env.current_contract_address(), &amount);
    }

    // ---------- installment plans ----------

    pub fn create_plan(
        env: Env,
        payer: Address,
        payee: Address,
        amount: i128,
        period_secs: u64,
        count: u32,
        first_due: u64,
        memo: String,
    ) -> u32 {
        payer.require_auth();
        if amount <= 0 || period_secs == 0 || count == 0 || count > 60 || payer == payee || memo.len() > 64 {
            panic_with_error!(&env, Error::BadPlan);
        }
        let id: u32 = inst(&env, &Key::NextPlan);
        env.storage().instance().set(&Key::NextPlan, &(id + 1));
        let p = Plan {
            id,
            payer: payer.clone(),
            payee: payee.clone(),
            amount,
            period: period_secs,
            count,
            first_due,
            memo,
            next: 0,
            paid_cur: 0,
            attempts: 0,
            last: Outcome::None,
            total_paid: 0,
            status: PlanStatus::Active,
        };
        put_plan(&env, &p);
        push_index(&env, Key::Outgoing(payer.clone()), id);
        push_index(&env, Key::Incoming(payee.clone()), id);
        env.events().publish((symbol_short!("plan"), payer, payee), id);
        id
    }

    /// Pay the current installment if it is due. Permissionless (keeper, payee, anyone).
    /// Pays as much as the payer's savings allow; never panics for lack of funds, so the attempt is
    /// recorded. Returns the amount paid in this call.
    pub fn collect(env: Env, id: u32) -> i128 {
        let mut p = get_plan(&env, id);
        if p.status != PlanStatus::Active {
            panic_with_error!(&env, Error::NotActive);
        }
        let due = p.first_due + p.period * (p.next as u64);
        let now = env.ledger().timestamp();
        if now < due {
            panic_with_error!(&env, Error::NotDue);
        }
        let owed = p.amount - p.paid_cur;
        let available = value_of(shares_of(&env, &p.payer), nav(&env, &p.payer)).min(liquidity_for(&env, &p.payer));
        let pay = owed.min(available).max(0);
        p.attempts += 1;
        if pay > 0 {
            pay_out(&env, &p.payer, &p.payee, pay);
            p.paid_cur += pay;
            p.total_paid += pay;
        }
        if p.paid_cur == p.amount {
            let rk = Key::Receipts(id);
            let mut r: Vec<Receipt> = env.storage().persistent().get(&rk).unwrap_or(Vec::new(&env));
            r.push_back(Receipt { n: p.next, due, paid_at: now, amount: p.amount, attempts: p.attempts });
            env.storage().persistent().set(&rk, &r);
            env.storage().persistent().extend_ttl(&rk, LOW, BUMP);
            env.events().publish((symbol_short!("paid"), id), (p.next, p.amount));
            p.next += 1;
            p.paid_cur = 0;
            p.attempts = 0;
            p.last = Outcome::Paid;
            if p.next == p.count {
                p.status = PlanStatus::Completed;
            }
        } else if pay > 0 {
            p.last = Outcome::Partial;
            env.events().publish((symbol_short!("partial"), id), (p.next, p.paid_cur, p.amount));
        } else {
            p.last = Outcome::Failed;
            env.events().publish((symbol_short!("failed"), id), (p.next, p.amount));
        }
        put_plan(&env, &p);
        pay
    }

    /// Stop future installments. Savings were never locked, so nothing needs refunding.
    pub fn cancel(env: Env, id: u32) {
        let mut p = get_plan(&env, id);
        p.payer.require_auth();
        if p.status != PlanStatus::Active {
            panic_with_error!(&env, Error::NotActive);
        }
        p.status = PlanStatus::Cancelled;
        put_plan(&env, &p);
        env.events().publish((symbol_short!("cancel"), id), p.total_paid);
    }

    // ---------- views ----------

    pub fn savings(env: Env, user: Address) -> Savings {
        let shares = shares_of(&env, &user);
        Savings { shares, value: value_of(shares, nav(&env, &user)) }
    }

    /// NAV and rate of the strategy `user` is in.
    pub fn nav(env: Env, user: Address) -> i128 {
        nav(&env, &user)
    }

    pub fn apy_bps(env: Env, user: Address) -> u32 {
        strategies(&env).get(choice(&env, &user)).unwrap().rate_bps
    }

    pub fn liquidity(env: Env) -> i128 {
        liquidity(&env)
    }

    pub fn token(env: Env) -> Address {
        inst(&env, &Key::Token)
    }

    pub fn plan(env: Env, id: u32) -> Plan {
        get_plan(&env, id)
    }

    pub fn plans_count(env: Env) -> u32 {
        inst(&env, &Key::NextPlan)
    }

    /// Unix time the current installment is due (0 if not active).
    pub fn next_due(env: Env, id: u32) -> u64 {
        let p = get_plan(&env, id);
        if p.status != PlanStatus::Active {
            return 0;
        }
        p.first_due + p.period * (p.next as u64)
    }

    /// Current installment unpaid past the grace window.
    pub fn is_late(env: Env, id: u32) -> bool {
        let p = get_plan(&env, id);
        let grace: u64 = inst(&env, &Key::Grace);
        p.status == PlanStatus::Active
            && env.ledger().timestamp() > p.first_due + p.period * (p.next as u64) + grace
    }

    pub fn receipts(env: Env, id: u32) -> Vec<Receipt> {
        env.storage().persistent().get(&Key::Receipts(id)).unwrap_or(Vec::new(&env))
    }

    pub fn outgoing(env: Env, payer: Address) -> Vec<u32> {
        env.storage().persistent().get(&Key::Outgoing(payer)).unwrap_or(Vec::new(&env))
    }

    pub fn incoming(env: Env, payee: Address) -> Vec<u32> {
        env.storage().persistent().get(&Key::Incoming(payee)).unwrap_or(Vec::new(&env))
    }
}

#[cfg(test)]
mod test;
