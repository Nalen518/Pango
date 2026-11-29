import { Suspense } from "react";
import { LiveOverview } from "./LiveOverview";
import { OverviewView, overviewStates, type OverviewState } from "./OverviewView";

// Live from the chain by default. ?state= shows a static Figma frame (normal, used-up, expired); ?account= picks an account.
type Q = Promise<Record<string, string | string[] | undefined>>;

export default function OverviewPage({ searchParams }: { searchParams: Q }) {
  return (
    <Suspense fallback={null}>
      <Resolved searchParams={searchParams} />
    </Suspense>
  );
}

async function Resolved({ searchParams }: { searchParams: Q }) {
  const q = await searchParams;
  // The two notices are owner frames in Figma.
  const confirm = q.confirm === "revoke" || q.confirm === "pause" || q.confirm === "resume" ? q.confirm : undefined;
  const frame = (overviewStates as readonly string[]).includes(String(q.state)) ? (q.state as OverviewState) : null;
  const role = q.role === "owner" || (frame && frame !== "normal") || confirm ? "owner" : "visitor";
  if (!frame) return <LiveOverview role={role} confirm={confirm} account={typeof q.account === "string" ? q.account : undefined} />;
  return <OverviewView role={role} state={frame} confirm={confirm} />;
}
