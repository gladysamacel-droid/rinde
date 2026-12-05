import { defineConfig } from "@caatinga/core";

// Demo identities (testnet only). Create once with scripts/setup-asset.sh.
const ADMIN = "rinde-admin";
// The rinde-api Worker's key: relays real yield quotes into yield_feed.
const ORACLE = "rinde-keeper";
// Blend v2 TestnetV2 lending pool and its USDC reserve (blend-capital/blend-utils testnet.contracts.json).
const BLEND_POOL = "CCEBVDYM32YNYCVNRXQKDFFPISJJCV557CDZEIRBEE4NCV4KHPQ44HGF";
const BLEND_USDC = "CAQCFVLOBK5GIULPNZRGATJJMIZL5BSP7X5YJVMGCPTUEPFM4AVSRCJU";
// Yield strategies a saver can switch between. deployArgs only take string | number | boolean, so
// Vec args go as JSON strings (the Stellar CLI parses them) — see FRICTION_LOG.md.
//  - Etherfuse USTRY/CETES/TESOURO: rate-tracking. The oracle (keeper) syncs the real rate from
//    api.etherfuse.com every 10 min; the investment itself is simulated (reserve-paid) on testnet.
//  - Blend USDC: LIVE. Savings are supplied to the Blend testnet pool; yield = the pool's interest.
const ETHERFUSE = ["Etherfuse USTRY", "Etherfuse CETES", "Etherfuse TESOURO"];
// Feed symbols the relayer pushes to yield_feed (see api/src/index.ts → relay()).
const EF_KEYS = ["USTRY", "CETES", "TESOURO"];
const FEED = "${contracts.yield_feed.contractId}";
const RATE_ONLY = { feed: FEED, names: JSON.stringify(ETHERFUSE), keys: JSON.stringify(EF_KEYS), live: JSON.stringify([false, false, false]) };
const WITH_BLEND = {
  feed: FEED,
  names: JSON.stringify(["Blend USDC", ...ETHERFUSE]),
  keys: JSON.stringify(["BLEND_USDC", ...EF_KEYS]),
  live: JSON.stringify([true, false, false, false]),
  blend_pool: JSON.stringify(BLEND_POOL), // Option<Address>: the CLI wants JSON here too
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
    // On-chain feed of real yield quotes (Etherfuse stablebond rates + Blend pool APR), pushed by the
    // relayer key that the rinde-api Worker holds. Rinde reads it cross-contract.
    yield_feed: {
      path: "./contracts/yield_feed",
      wasm: wasm("yield_feed"),
      deployArgs: { relayer: ORACLE },
    },
    // Savings (multi-strategy yield) + installment plans on TUSD, 2-minute grace for the demo.
    rinde: {
      path: "./contracts/rinde",
      wasm: wasm("rinde"),
      dependsOn: ["yield_feed"],
      deployArgs: { admin: ADMIN, token: TUSD_SAC, ...RATE_ONLY, grace_secs: 120 },
    },
    // Same WASM on Circle USDC: proves the contract settles any SAC asset.
    rinde_usdc: {
      path: "./contracts/rinde",
      wasm: wasm("rinde"),
      dependsOn: ["yield_feed"],
      deployArgs: { admin: ADMIN, token: CIRCLE_USDC, ...RATE_ONLY, grace_secs: 120 },
    },
    // Same WASM on Blend's testnet USDC: here savings really go into the Blend pool by default.
    rinde_blend: {
      path: "./contracts/rinde",
      wasm: wasm("rinde"),
      dependsOn: ["yield_feed"],
      deployArgs: { admin: ADMIN, token: BLEND_USDC, ...WITH_BLEND, grace_secs: 120 },
    },
    // 50 Blend-testnet USDC once per address (stocked by scripts/deploy.sh).
    faucet_blend: {
      path: "./contracts/faucet",
      wasm: wasm("faucet"),
      deployArgs: { token: BLEND_USDC, amount: 500000000 },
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
    { contract: "rinde", method: "version", expect: "4" },
    { contract: "rinde_usdc", method: "version", expect: "4" },
    { contract: "rinde_blend", method: "blend_pool", expect: `"${BLEND_POOL}"` },
    { contract: "faucet", method: "amount", expect: "\"5000000000\"" },
  ],
  networks: {
    testnet: {
      rpcUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: "Test SDF Network ; September 2015",
    },
  },
});
