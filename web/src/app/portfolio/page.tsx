import { Suspense } from "react";
import { PortfolioView } from "./PortfolioView";

// shortcut: ?role= and ?state=waiting pick a static frame until phase 5 reads GET /loop.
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
  return <PortfolioView role={q.role === "owner" ? "owner" : "visitor"} state={q.state === "waiting" ? "waiting" : "drifted"} />;
}
