"use client";
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import type { Address, EIP1193Provider } from "viem";
import { walletAddress, walletStatus, watchMetaMask } from "./wallet";

// The connected owner (D34): MetaMask (EIP-6963) as signer, the derived Coinbase Smart Wallet as the account.
// `nonce` is a dev switch (?nonce=1) for a throwaway wallet, so setup can be tried without touching the demo owner.
type Wallet = {
  provider: EIP1193Provider | null | undefined; // undefined while looking, null when there is no MetaMask
  signer?: Address;
  account?: Address; // the smart wallet: the OWNER everywhere, never the MetaMask address
  deployed?: boolean;
  owned?: boolean;
  nonce: bigint;
  connect: () => Promise<void>;
  refresh: () => Promise<void>;
};
const devNonce = (search: string) => {
  const n = new URLSearchParams(search).get("nonce") ?? "";
  return /^\d{1,9}$/.test(n) ? BigInt(n) : 0n;
};
const Ctx = createContext<Wallet | null>(null);
export const useWallet = () => useContext(Ctx)!;

export function WalletProvider({ children }: { children: ReactNode }) {
  const [provider, setProvider] = useState<EIP1193Provider | null | undefined>(undefined);
  const [signer, setSigner] = useState<Address>();
  const [account, setAccount] = useState<Address>();
  const [status, setStatus] = useState<{ deployed: boolean; owner: boolean }>();
  const [nonce] = useState(() => (typeof window === "undefined" ? 0n : devNonce(window.location.search)));

  const wanted = useRef<Address>(undefined);
  const load = useCallback(async (who?: Address) => {
    if (wanted.current !== who) {
      // Never show one account's wallet under another account's signer while the new one loads.
      wanted.current = who;
      setSigner(who);
      setAccount(undefined);
      setStatus(undefined);
    }
    if (!who) return;
    const w = await walletAddress(who, nonce);
    const st = await walletStatus(w, who);
    if (wanted.current !== who) return; // MetaMask switched again meanwhile
    setAccount(w);
    setStatus(st);
  }, [nonce]);

  useEffect(() => {
    let p: EIP1193Provider | undefined;
    const onAccounts = (a: Address[]) => void load(a[0]).catch(() => {});
    const stop = watchMetaMask((found) => {
      p = found;
      setProvider(found);
      found.on?.("accountsChanged", onAccounts);
      // No prompt: only fills in an account that is already connected.
      found.request({ method: "eth_accounts" }).then((a) => load((a as Address[])[0])).catch(() => {});
    });
    const none = setTimeout(() => setProvider((x) => (x === undefined ? null : x)), 1000);
    return () => {
      stop();
      clearTimeout(none);
      p?.removeListener?.("accountsChanged", onAccounts);
    };
  }, [load]);

  // Both throw on failure; the owner flow words it.
  const connect = async () => {
    if (!provider) return;
    const [who] = (await provider.request({ method: "eth_requestAccounts" })) as Address[];
    await load(who);
  };
  const refresh = () => load(signer);
  return (
    <Ctx.Provider value={{ provider, signer, account, deployed: status?.deployed, owned: status?.owner, nonce, connect, refresh }}>{children}</Ctx.Provider>
  );
}

/** Owner when the connected smart wallet is the account on screen. */
export function useIsOwner(shown?: Address) {
  const { account, owned } = useWallet();
  return !!account && !!owned && !!shown && account.toLowerCase() === shown.toLowerCase();
}
