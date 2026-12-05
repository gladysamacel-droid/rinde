#![no_std]
//! yield_feed: on-chain feed of real yield-source quotes, pushed by a relayer.
//!
//! The relayer (the rinde-api Worker's key) reads Etherfuse's public stablebond API
//! (`/lookup/tokens/cost`: `current_basis_points`, `token_cost_in_usd`) and Blend's pool state, and
//! writes one `Quote` per source. Contracts (Rinde) read it cross-contract. Same pattern as a
//! Reflector-style price relayer: the data is real and public, the relayer only carries it on-chain.
use soroban_sdk::{contract, contracterror, contractimpl, contracttype, panic_with_error, symbol_short, Address, Env, Symbol, Vec};

const DAY_LEDGERS: u32 = 17_280;

#[contracttype]
#[derive(Clone, Debug, Eq, PartialEq)]
pub struct Quote {
    /// Yield in basis points (554 = 5.54 %).
    pub bps: u32,
    /// Price of one token in USD, 7 decimals (0 when the source has no token price, e.g. a pool rate).
    pub price_usd: i128,
    /// Ledger time the relayer wrote it.
    pub updated: u64,
}

#[contracttype]
enum Key {
    Relayer,
    Q(Symbol),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    NoQuote = 1,
    BadQuote = 2,
}

#[contract]
pub struct YieldFeed;

#[contractimpl]
impl YieldFeed {
    pub fn __constructor(env: Env, relayer: Address) {
        env.storage().instance().set(&Key::Relayer, &relayer);
    }

    /// Relayer writes quotes: (symbol, bps, price_usd). Rates above 50 % are rejected.
    pub fn push(env: Env, quotes: Vec<(Symbol, u32, i128)>) {
        let r: Address = env.storage().instance().get(&Key::Relayer).unwrap();
        r.require_auth();
        let now = env.ledger().timestamp();
        for (sym, bps, price) in quotes.iter() {
            if bps > 5_000 || price < 0 {
                panic_with_error!(&env, Error::BadQuote);
            }
            let k = Key::Q(sym.clone());
            env.storage().persistent().set(&k, &Quote { bps, price_usd: price, updated: now });
            env.storage().persistent().extend_ttl(&k, 7 * DAY_LEDGERS, 30 * DAY_LEDGERS);
            env.events().publish((symbol_short!("quote"), sym), (bps, price));
        }
        env.storage().instance().extend_ttl(7 * DAY_LEDGERS, 30 * DAY_LEDGERS);
    }

    pub fn quote(env: Env, sym: Symbol) -> Quote {
        match env.storage().persistent().get(&Key::Q(sym)) {
            Some(q) => q,
            None => panic_with_error!(&env, Error::NoQuote),
        }
    }

    pub fn relayer(env: Env) -> Address {
        env.storage().instance().get(&Key::Relayer).unwrap()
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::{Address as _, Ledger}, vec};

    #[test]
    fn relayer_pushes_and_contracts_read() {
        let env = Env::default();
        env.mock_all_auths();
        env.ledger().set_timestamp(50);
        let id = env.register(YieldFeed, (Address::generate(&env),));
        let c = YieldFeedClient::new(&env, &id);
        let s = Symbol::new(&env, "CETES");
        c.push(&vec![&env, (s.clone(), 534u32, 1_234_567i128)]);
        assert_eq!(c.quote(&s), Quote { bps: 534, price_usd: 1_234_567, updated: 50 });
        assert!(c.try_quote(&Symbol::new(&env, "NOPE")).is_err());
        assert!(c.try_push(&vec![&env, (s, 9_000u32, 0i128)]).is_err());
    }
}
