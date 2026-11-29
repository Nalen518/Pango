"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";
import { WalletProvider } from "@/lib/useWallet";

// One browser cache for agent and chain data, and the connected wallet (F3). A fresh query client per server render.
let browserClient: QueryClient | undefined;
const client = () => (typeof window === "undefined" ? new QueryClient() : (browserClient ??= new QueryClient({ defaultOptions: { queries: { retry: 1 } } })));

export function Providers({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={client()}>
      <WalletProvider>{children}</WalletProvider>
    </QueryClientProvider>
  );
}
