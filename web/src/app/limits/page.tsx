import { Suspense } from "react";
import { LiveLimits } from "./LiveLimits";
import { LimitsView, type LimitsState } from "./LimitsView";

// Live from the chain by default (read only until F3). ?state=owner|visitor|error shows a static Figma frame.
type Q = Promise<Record<string, string | string[] | undefined>>;

export default function LimitsPage({ searchParams }: { searchParams: Q }) {
  return (
    <Suspense fallback={null}>
      <Resolved searchParams={searchParams} />
    </Suspense>
  );
}

async function Resolved({ searchParams }: { searchParams: Q }) {
  const q = await searchParams;
  if (q.state !== "owner" && q.state !== "visitor" && q.state !== "error") return <LiveLimits account={typeof q.account === "string" ? q.account : undefined} />;
  return <LimitsView state={q.state as LimitsState} />;
}
