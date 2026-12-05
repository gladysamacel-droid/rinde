import { defineConfig } from "@caatinga/core";

// Demo identities (testnet only). Create once with scripts/setup-asset.sh.
const ADMIN = "rinde-admin";
// The keeper Worker's key also syncs strategy rates from the real sources.
const ORACLE = "rinde-keeper";
// Yield strategies a saver can switch between. Initial rates (bps) = live values on 2026-12-05;
// the keeper re-syncs them every 10 min from Etherfuse /lookup/tokens/cost and Blend (DefiLlama).
// deployArgs only take string | number | boolean, so Vec args go as JSON strings (the Stellar CLI
// parses them) — see FRICTION_LOG.md.
const STRATEGIES = {
  names: JSON.stringify(["Etherfuse USTRY", "Etherfuse CETES", "Etherfuse TESOURO", "Blend USDC"]),
  rates_bps: JSON.stringify([355, 534, 1188, 199]),
};
// TUSD: a classic Stellar asset (code TUSD, issuer rinde-issuer) exposed to Soroban through its
// Stellar Asset Contract (SAC). Created by scripts/setup-asset.sh — this is its SAC id.
const TUSD_SAC = "CDKXIVW2Y65ABOGHXKXRHNL3HAFWF7FQSS4PP33YWFDYSQBPDQ4N6B5N";
// Circle testnet USDC (SAC). Same contract code runs a second market on it.
const CIRCLE_USDC = "CBIELTK6YBZJU5UP2WWQEUCYKLPU6AUNZ2BQ4WWFEIE3USCIHMXQDAMA";
const wasm = (name: string) => `./target/wasm32v1-none/release/${name}.wasm`;

export default defineConfig({
  project: "rinde",
  defaultNetwork: "testnet",
  contracts: {
    // Savings (multi-strategy yield) + installment plans on TUSD, 2-minute grace for the demo.
    rinde: {
      path: "./contracts/rinde",
      wasm: wasm("rinde"),
      deployArgs: { admin: ADMIN, oracle: ORACLE, token: TUSD_SAC, ...STRATEGIES, grace_secs: 120 },
    },
    // Same WASM on Circle USDC: proves the contract settles any SAC asset.
    rinde_usdc: {
      path: "./contracts/rinde",
      wasm: wasm("rinde"),
      deployArgs: { admin: ADMIN, oracle: ORACLE, token: CIRCLE_USDC, ...STRATEGIES, grace_secs: 120 },
    },
    // 500 TUSD once per address.
    faucet: {
      path: "./contracts/faucet",
      wasm: wasm("faucet"),
      deployArgs: { token: TUSD_SAC, amount: 5000000000 },
    },
  },
  postDeploy: [
    // Seed the yield reserve (100k TUSD) and the faucet (500k TUSD) from the admin's TUSD.
    { contract: "rinde", method: "fund_reserve", args: { from: "${source.address}", amount: 1000000000000 } },
  ],
  postDeployRead: [
    { contract: "rinde", method: "version", expect: "2" },
    { contract: "rinde_usdc", method: "version", expect: "2" },
    { contract: "faucet", method: "amount", expect: "\"5000000000\"" },
  ],
  networks: {
    testnet: {
      rpcUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: "Test SDF Network ; September 2015",
    },
  },
});
