"use client";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { isAddress, type Address } from "viem";
import { api } from "./api";
import { readAccount } from "./chain";

/** The account the screens show: `?account=0x…` (any visitor may look at any account), else the demo owner from
 *  GET /config `owner` (proposed D35). Undefined until one is known: the screens then stay on sample data. */
export function useShownAccount(override?: string | null): Address | undefined {
  const { data: cfg } = useQuery({ queryKey: ["config"], queryFn: api.config, staleTime: Infinity });
  if (override && isAddress(override)) return override;
  return cfg?.owner && isAddress(cfg.owner) ? cfg.owner : undefined;
}

/** One multicall every 4 s (NFR-6). On a failed read the last snapshot stays, for the "last known" state. */
export function useSnapshot(account: Address | undefined) {
  return useQuery({
    queryKey: ["chain", account],
    queryFn: () => readAccount(account!),
    enabled: !!account,
    refetchInterval: 4000,
    placeholderData: keepPreviousData,
  });
}
