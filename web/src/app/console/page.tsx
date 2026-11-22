import { Suspense } from "react";
import { ConsoleView, consoleStates, type ConsoleState } from "./ConsoleView";

// Console (Figma page 54:1179). shortcut: ?state= and ?role= pick a static frame until phase 5 wires live data.
export default function ConsolePage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  return (
    <Suspense fallback={null}>
      <Resolved searchParams={searchParams} />
    </Suspense>
  );
}

async function Resolved({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const q = await searchParams;
  const state = (consoleStates as readonly string[]).includes(String(q.state)) ? (q.state as ConsoleState) : "blocked";
  const role = q.role === "owner" ? "owner" : "visitor";
  return <ConsoleView state={state} role={role} />;
}
