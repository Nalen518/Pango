import { Suspense } from "react";
import { LiveResearch } from "./LiveResearch";
import { ResearchView } from "./ResearchView";

// Live by default (F4). ?state=verified|mismatch shows a static Figma frame; ?role= and ?account= as elsewhere.
type Q = Promise<Record<string, string | string[] | undefined>>;

export default function ResearchPage({ searchParams }: { searchParams: Q }) {
  return (
    <Suspense fallback={null}>
      <Resolved searchParams={searchParams} />
    </Suspense>
  );
}

async function Resolved({ searchParams }: { searchParams: Q }) {
  const q = await searchParams;
  const role = q.role === "owner" ? "owner" : "visitor";
  if (q.state !== "verified" && q.state !== "mismatch") return <LiveResearch role={role} account={typeof q.account === "string" ? q.account : undefined} />;
  return <ResearchView role={role} verified={q.state === "verified"} />;
}
