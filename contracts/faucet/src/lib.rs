#![no_std]
//! Test-dollar faucet: hands each address `amount` of a Stellar asset once, so anyone can try the
//! demo without real funds. The admin pre-funds it by transferring the asset to this contract.
use soroban_sdk::{contract, contracterror, contractimpl, contracttype, panic_with_error, token, Address, Env};

const BUMP: u32 = 30 * 17_280;
const LOW: u32 = 7 * 17_280;

#[contracttype]
enum Key {
    Token,
    Amount,
    Used(Address),
}

#[contracterror]
#[derive(Copy, Clone, Debug, Eq, PartialEq)]
#[repr(u32)]
pub enum Error {
    AlreadyClaimed = 1,
    Empty = 2,
}

#[contract]
pub struct Faucet;

#[contractimpl]
impl Faucet {
    pub fn __constructor(env: Env, token: Address, amount: i128) {
        env.storage().instance().set(&Key::Token, &token);
        env.storage().instance().set(&Key::Amount, &amount);
    }

    pub fn claim(env: Env, to: Address) -> i128 {
        to.require_auth();
        let k = Key::Used(to.clone());
        if env.storage().persistent().has(&k) {
            panic_with_error!(&env, Error::AlreadyClaimed);
        }
        let t = token::Client::new(&env, &env.storage().instance().get::<_, Address>(&Key::Token).unwrap());
        let amount: i128 = env.storage().instance().get(&Key::Amount).unwrap();
        if t.balance(&env.current_contract_address()) < amount {
            panic_with_error!(&env, Error::Empty);
        }
        env.storage().persistent().set(&k, &true);
        env.storage().persistent().extend_ttl(&k, LOW, BUMP);
        env.storage().instance().extend_ttl(LOW, BUMP);
        t.transfer(&env.current_contract_address(), &to, &amount);
        amount
    }

    pub fn claimed(env: Env, who: Address) -> bool {
        env.storage().persistent().has(&Key::Used(who))
    }

    pub fn amount(env: Env) -> i128 {
        env.storage().instance().get(&Key::Amount).unwrap()
    }
}

#[cfg(test)]
mod test {
    use super::*;
    use soroban_sdk::{testutils::Address as _, token::StellarAssetClient};

    #[test]
    fn claims_once() {
        let env = Env::default();
        env.mock_all_auths();
        let issuer = Address::generate(&env);
        let sac = env.register_stellar_asset_contract_v2(issuer);
        let f = env.register(Faucet, (sac.address(), 100i128));
        StellarAssetClient::new(&env, &sac.address()).mint(&f, &150);
        let c = FaucetClient::new(&env, &f);
        let a = Address::generate(&env);
        let b = Address::generate(&env);
        assert_eq!(c.claim(&a), 100);
        assert!(c.claimed(&a));
        assert_eq!(c.try_claim(&a), Err(Ok(soroban_sdk::Error::from_contract_error(Error::AlreadyClaimed as u32))));
        assert_eq!(c.try_claim(&b), Err(Ok(soroban_sdk::Error::from_contract_error(Error::Empty as u32))));
    }
}
