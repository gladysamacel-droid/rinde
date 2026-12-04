import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePrivy, useLogin, useLogout } from "@privy-io/react-auth";
import { useCreateWallet, useSignRawHash } from "@privy-io/react-auth/extended-chains";
import { StellarWalletsKit, Networks } from "@creit.tech/stellar-wallets-kit";
import { defaultModules } from "@creit.tech/stellar-wallets-kit/modules/utils";
import { S, NET, type Signer } from "./stellar";

StellarWalletsKit.init({ modules: defaultModules(), network: Networks.TESTNET });

const hexToB64 = (h: string) =>
  btoa(String.fromCharCode(...h.slice(2).match(/../g)!.map((b) => parseInt(b, 16))));

export type Wallet = {
  address: string | null;
  kind?: "privy" | "wallet" | "demo";
  label?: string;
  sign?: Signer;
  disconnect?: () => Promise<void> | void;
  creating?: boolean;
  ready: boolean;
  loginPrivy: () => void;
  connectKit: () => Promise<void>;
  startDemo: () => void;
};

const Ctx = createContext<Wallet>(null!);
export const useWallet = () => useContext(Ctx);

type LinkedWallet = { type: string; chainType?: string; address?: string };

// Two ways in:
//  - Privy: email/Google -> embedded Stellar wallet (no extension). We sign the tx hash with ed25519.
//  - Stellar Wallets Kit: Freighter, xBull, Albedo, Lobstr, Hana, Rabet, Ledger…
export function WalletProvider({ children }: { children: ReactNode }) {
  const { ready, authenticated, user } = usePrivy();
  const { login } = useLogin();
  const { logout } = useLogout();
  const { createWallet } = useCreateWallet();
  const { signRawHash } = useSignRawHash();
  const [kitAddr, setKitAddr] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  // Demo wallet: a throwaway testnet key that lives in this browser only. No sign-up, no extension.
  const [demoSecret, setDemoSecret] = useState<string | null>(() => localStorage.getItem("rinde.demo"));

  const privyStellar = (user?.linkedAccounts as LinkedWallet[] | undefined)
    ?.find((a) => a.type === "wallet" && a.chainType === "stellar")?.address;

  useEffect(() => {
    if (ready && authenticated && !privyStellar && !creating) {
      setCreating(true);
      createWallet({ chainType: "stellar" }).catch(console.error).finally(() => setCreating(false));
    }
  }, [ready, authenticated, privyStellar]); // eslint-disable-line react-hooks/exhaustive-deps

  const value = useMemo<Omit<Wallet, "ready" | "loginPrivy" | "connectKit" | "startDemo">>(() => {
    if (demoSecret) {
      const kp = S.Keypair.fromSecret(demoSecret);
      return {
        address: kp.publicKey(), kind: "demo", label: "Demo",
        sign: async (tx) => { tx.sign(kp); return tx; },
        disconnect: () => { localStorage.removeItem("rinde.demo"); setDemoSecret(null); },
      };
    }
    if (kitAddr) {
      return {
        address: kitAddr, kind: "wallet", label: "Wallet",
        sign: async (tx) => {
          const { signedTxXdr } = await StellarWalletsKit.signTransaction(tx.toXDR(), { networkPassphrase: NET, address: kitAddr });
          return S.TransactionBuilder.fromXDR(signedTxXdr, NET) as S.Transaction;
        },
        disconnect: async () => { await StellarWalletsKit.disconnect().catch(() => {}); setKitAddr(null); },
      };
    }
    if (authenticated && privyStellar) {
      return {
        address: privyStellar, kind: "privy", label: user?.email?.address || user?.google?.email || "Privy",
        sign: async (tx) => {
          const { signature } = await signRawHash({ address: privyStellar, chainType: "stellar", hash: `0x${Array.from(tx.hash(), (b) => b.toString(16).padStart(2, "0")).join("")}` });
          tx.addSignature(privyStellar, hexToB64(signature));
          return tx;
        },
        disconnect: logout,
      };
    }
    return { address: null, creating: authenticated && !privyStellar };
  }, [demoSecret, kitAddr, authenticated, privyStellar, user]); // eslint-disable-line react-hooks/exhaustive-deps

  const connectKit = async () => {
    const { address } = await StellarWalletsKit.authModal();
    setKitAddr(address);
  };

  const startDemo = () => {
    const secret = S.Keypair.random().secret();
    localStorage.setItem("rinde.demo", secret);
    setDemoSecret(secret);
  };

  return <Ctx.Provider value={{ ...value, ready, loginPrivy: login, connectKit, startDemo }}>{children}</Ctx.Provider>;
}
