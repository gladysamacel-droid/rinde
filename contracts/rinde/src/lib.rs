#![no_std]
//! Rinde: savings that earn until the moment they pay.
//!
//! - Users deposit a Stellar asset (via its Stellar Asset Contract) and get shares. Shares grow in
//!   value at `apy_bps` (stand-in for a tokenized bond such as CETES/TESOURO); the extra yield is paid
//!   from a reserve the admin funds.
//! - A payer schedules installments to a payee. Funds are NOT locked: they keep earning in savings
//!   until each due date, when anyone (a keeper Worker, the payee) calls `collect`.
//! - `collect` never panics for lack of money: it pays what it can and records the installment as
//!   Partial (or Failed if nothing), so the attempt is on-chain. A later `collect` retries the rest.
//! - `withdraw` sends savings to any address — e.g. the user, before an off-ramp to PIX.
use soroban_sdk::{
    contract, contracterror, contractimpl, contracttype, panic_with_error, symbol_short, token, Address, Env, String,
    Vec,
};

const DAY_LEDGERS: u32 = 17_280;
const BUMP: u32 = 30 * DAY_LEDGERS;
const LOW: u32 = 7 * DAY_LEDGERS;
const SCALE: i128 = 1_000_000_000;
const YEAR: i128 = 31_536_000;

#[contracttype]
enum Key {
    Admin,
    Token,
    Apy,
    T0,
    Grace,
    TotalShares,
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
}

#[contract]
pub struct Rinde;

fn inst<T: soroban_sdk::TryFromVal<Env, soroban_sdk::Val>>(env: &Env, k: &Key) -> T {
    env.storage().instance().get(k).unwrap()
}

fn token(env: &Env) -> token::Client<'_> {
    token::Client::new(env, &inst::<Address>(env, &Key::Token))
}

fn nav(env: &Env) -> i128 {
    let apy: u32 = inst(env, &Key::Apy);
    let t0: u64 = inst(env, &Key::T0);
    let dt = env.ledger().timestamp().saturating_sub(t0) as i128;
    SCALE + SCALE * (apy as i128) * dt / (10_000 * YEAR)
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

/// Burn the shares worth `amount` from `u` and send `amount` to `to`. Caller checked availability.
fn pay_out(env: &Env, u: &Address, to: &Address, amount: i128) {
    let n = nav(env);
    let have = shares_of(env, u);
    let mut burn = (amount * SCALE + n - 1) / n; // round up: never pay more than the shares are worth
    if burn > have {
        burn = have; // rounding dust on a full withdrawal
    }
    set_shares(env, u, have - burn);
    let ts: i128 = inst(env, &Key::TotalShares);
    env.storage().instance().set(&Key::TotalShares, &(ts - burn));
    token(env).transfer(&env.current_contract_address(), to, &amount);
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

#[contractimpl]
impl Rinde {
    pub fn __constructor(env: Env, admin: Address, token: Address, apy_bps: u32, grace_secs: u64) {
        let s = env.storage().instance();
        s.set(&Key::Admin, &admin);
        s.set(&Key::Token, &token);
        s.set(&Key::Apy, &apy_bps);
        s.set(&Key::T0, &env.ledger().timestamp());
        s.set(&Key::Grace, &grace_secs);
        s.set(&Key::TotalShares, &0i128);
        s.set(&Key::NextPlan, &0u32);
    }

    pub fn version() -> u32 {
        1
    }

    // ---------- savings ----------

    /// Deposit `amount` of the asset; returns the shares minted.
    pub fn deposit(env: Env, user: Address, amount: i128) -> i128 {
        user.require_auth();
        if amount <= 0 {
            panic_with_error!(&env, Error::BadAmount);
        }
        token(&env).transfer(&user, &env.current_contract_address(), &amount);
        let minted = amount * SCALE / nav(&env);
        set_shares(&env, &user, shares_of(&env, &user) + minted);
        let ts: i128 = inst(&env, &Key::TotalShares);
        env.storage().instance().set(&Key::TotalShares, &(ts + minted));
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
        if value_of(shares_of(&env, &user), nav(&env)) < amount {
            panic_with_error!(&env, Error::InsufficientSavings);
        }
        if liquidity(&env) < amount {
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
        let available = value_of(shares_of(&env, &p.payer), nav(&env)).min(liquidity(&env));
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
        Savings { shares, value: value_of(shares, nav(&env)) }
    }

    pub fn nav(env: Env) -> i128 {
        nav(&env)
    }

    pub fn apy_bps(env: Env) -> u32 {
        inst(&env, &Key::Apy)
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
