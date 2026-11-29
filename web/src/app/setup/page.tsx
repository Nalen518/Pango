import { Suspense } from "react";
import type { OwnerFlowState } from "@/components/OwnerFlow";
import { LiveSetup } from "./LiveSetup";
import { SetupView } from "./SetupView";

// Owner setup. Live with MetaMask by default (D34); ?state= shows one of the nine static Figma steps.
const steps: OwnerFlowState[] = ["connect", "not-base-account", "set-limits", "allow-spending", "signing", "submitting", "active", "could-not-submit", "rejected"];
type Q = Promise<Record<string, string | string[] | undefined>>;

export default function SetupPage({ searchParams }: { searchParams: Q }) {
  return (
    <Suspense fallback={null}>
      <Resolved searchParams={searchParams} />
    </Suspense>
  );
}

async function Resolved({ searchParams }: { searchParams: Q }) {
  const q = await searchParams;
  if (!(steps as string[]).includes(String(q.state))) return <LiveSetup />;
  return <SetupView state={q.state as OwnerFlowState} />;
}
