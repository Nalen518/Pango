import { Suspense } from "react";
import { ResearchView } from "./ResearchView";

// shortcut: ?state=mismatch shows the "hash does not match" frame until phase 5 hashes the fetched report in the browser.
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
  return <ResearchView role={q.role === "owner" ? "owner" : "visitor"} verified={q.state !== "mismatch"} />;
}
