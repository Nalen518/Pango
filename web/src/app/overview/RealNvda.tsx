"use client";
import { useQuery } from "@tanstack/react-query";
import { createPublicClient, http, parseAbi } from "viem";
import { base } from "viem/chains";
import { Mark } from "@/components/Mark";
import { age } from "@/lib/account";
import { fixed } from "@/lib/attempt";

// The real Coinbase NVDA price feed on Base mainnet. Read only: no wallet, nothing is ever sent to mainnet.
const FEED = "0x04689a41629776563E6822F76f2e57D148d28513";
const STILL_AFTER = 6 * 3600; // while it trades the feed moves every hour or two
const mainnet = createPublicClient({ chain: base, transport: http() });
const abi = parseAbi(["function latestRoundData() view returns (uint80, int256, uint256, uint256, uint80)"]);

async function read() {
  const [, answer, , updatedAt] = await mainnet.readContract({ address: FEED, abi, functionName: "latestRoundData" });
  return { price: fixed(answer.toString(), 8, 2), updatedAt: Number(updatedAt) };
}

export function RealNvda() {
  const { data, isError, dataUpdatedAt } = useQuery({ queryKey: ["real-nvda"], queryFn: read, refetchInterval: 60_000 });
  const sec = data ? Math.max(0, dataUpdatedAt / 1000 - data.updatedAt) : 0;
  const still = !!data && sec > STILL_AFTER;
  const title = !data
    ? isError ? "The real NVDA price can’t be read right now." : "Reading the real NVDA price."
    : still ? `The real NVDA price has stood still for ${age(sec)}.` : `The real NVDA price is $${data.price} right now.`;

  return (
    <div className="flex-1 flex flex-col gap-[14px] items-start">
      <div className="flex flex-col gap-[6px]">
        <p className="type-label-mono text-brand-pango">ON REAL BASE MAINNET, READ ONLY</p>
        <h2 className="type-h3 text-text-primary">{title}</h2>
        <p className="type-label text-text-secondary w-[470px]">
          {still ? "The market is closed, so the reference price stops." : "When the market closes, this price stops."} Tokenized stocks keep trading. We only read it, no wallet.
        </p>
      </div>
      {/* Ticker tape (Figma 108:587): drifts one price left every 24 s. */}
      <div className="w-full px-[18px] py-(--space-3) bg-bg-surface border border-border-default rounded-[4px] shadow-card overflow-clip">
        <div className="flex items-center w-max m-tape">
          {Array.from({ length: 6 }, (_, i) => (
            <p key={i} aria-hidden={i > 0} className={`mr-[18px] type-num whitespace-nowrap ${i === 0 ? "text-text-primary" : "text-text-secondary"}`}>
              NVDA {data?.price ?? "…"}
            </p>
          ))}
        </div>
      </div>
      {data && (
        <div className="h-[44.578px] w-[204.501px] flex items-center justify-center">
          <p className="rotate-3 type-label-mono text-text-primary px-(--space-3) py-[6px] border-2 border-dashed border-border-strong rounded-sm whitespace-nowrap">
            LAST UPDATE {age(sec).toUpperCase()} AGO
          </p>
        </div>
      )}
      <a href={`https://basescan.org/address/${FEED}`} target="_blank" rel="noopener noreferrer" className="flex gap-[6px] items-center type-label text-proof-link underline">
        <Mark kind="proof" size={14} />
        Real Coinbase NVDA feed on basescan.org
      </a>
    </div>
  );
}
