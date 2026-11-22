import { Suspense } from "react";
import { OverviewView, overviewStates, type OverviewState } from "./OverviewView";

// shortcut: ?role= and ?state= pick a static frame until phase 5 reads the connected account.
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
  const state = (overviewStates as readonly string[]).includes(String(q.state)) ? (q.state as OverviewState) : "normal";
  // The two notices are owner frames in Figma.
  const confirm = q.confirm === "revoke" || q.confirm === "pause" ? q.confirm : undefined;
  const role = q.role === "owner" || state !== "normal" || confirm ? "owner" : "visitor";
  return <OverviewView role={role} state={state} confirm={confirm} />;
}
