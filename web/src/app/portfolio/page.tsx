import { Suspense } from "react";
import { LivePortfolio } from "./LivePortfolio";
import { PortfolioView } from "./PortfolioView";

// Live from the chain by default. ?state=drifted|waiting shows a static Figma frame; ?role= and ?account= as elsewhere.
type Q = Promise<Record<string, string | string[] | undefined>>;

export default function PortfolioPage({ searchParams }: { searchParams: Q }) {
  return (
    <Suspense fallback={null}>
      <Resolved searchParams={searchParams} />
    </Suspense>
  );
}

async function Resolved({ searchParams }: { searchParams: Q }) {
  const q = await searchParams;
  const role = q.role === "owner" ? "owner" : "visitor";
  if (q.state !== "drifted" && q.state !== "waiting") return <LivePortfolio role={role} account={typeof q.account === "string" ? q.account : undefined} />;
  return <PortfolioView role={role} state={q.state} />;
}
