import { defineConfig } from "@caatinga/core";

// Demo identities (testnet only). Create once with scripts/setup-asset.sh.
const ADMIN = "rinde-admin";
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
    // Savings + installment plans on TUSD. 4.5 % APY (tokenized US T-bill-like), 2-minute grace for the demo.
    rinde: {
      path: "./contracts/rinde",
      wasm: wasm("rinde"),
      deployArgs: { admin: ADMIN, token: TUSD_SAC, apy_bps: 450, grace_secs: 120 },
    },
    // Same WASM on Circle USDC: proves the contract settles any SAC asset.
    rinde_usdc: {
      path: "./contracts/rinde",
      wasm: wasm("rinde"),
      deployArgs: { admin: ADMIN, token: CIRCLE_USDC, apy_bps: 450, grace_secs: 120 },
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
    { contract: "rinde", method: "version", expect: "1" },
    { contract: "rinde_usdc", method: "version", expect: "1" },
    { contract: "faucet", method: "amount", expect: "\"5000000000\"" },
  ],
  networks: {
    testnet: {
      rpcUrl: "https://soroban-testnet.stellar.org",
      networkPassphrase: "Test SDF Network ; September 2015",
    },
  },
});
