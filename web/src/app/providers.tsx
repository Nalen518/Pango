"use client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import type { ReactNode } from "react";

// One browser cache for agent data (and, from F2, wagmi's chain reads). A fresh client per server render.
let browserClient: QueryClient | undefined;
const client = () => (typeof window === "undefined" ? new QueryClient() : (browserClient ??= new QueryClient({ defaultOptions: { queries: { retry: 1 } } })));

export function Providers({ children }: { children: ReactNode }) {
  return <QueryClientProvider client={client()}>{children}</QueryClientProvider>;
}
