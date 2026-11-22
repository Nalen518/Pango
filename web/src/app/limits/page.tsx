import { Suspense } from "react";
import { LimitsView, type LimitsState } from "./LimitsView";

// shortcut: ?state=visitor|error picks a static frame until phase 5 reads the connected account and the form.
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
  const state: LimitsState = q.state === "visitor" || q.state === "error" ? q.state : "owner";
  return <LimitsView state={state} />;
}
