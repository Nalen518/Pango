"use client";
import { useQuery } from "@tanstack/react-query";
import { api } from "./api";
import type { Snapshot } from "./chain";
import { checkReport, type Report } from "./research";

/** The research behind the account's targets, checked in the browser (API-CONTRACT 4.5). The report is fetched by
 *  the hash on chain, so a report the agent never committed is never shown as the committed one.
 *  none: no targets yet. missing: no report stored for that hash (the Panic sell preset, a lost store). */
export type ResearchCheck =
  | { state: "loading" | "none" | "missing" | "unreachable" }
  | { state: "verified" | "mismatch"; onChain: string; fetched: string; report: Report | null; problems: string[] };

export function useResearch(snap: Snapshot | undefined): ResearchCheck {
  const hash = snap && !/^0x0+$/.test(snap.researchHash) ? snap.researchHash : undefined;
  // The bytes behind a hash never change, so one fetch per hash is enough.
  const q = useQuery({ queryKey: ["report", hash], queryFn: () => api.report(hash!), enabled: !!hash, staleTime: Infinity, retry: 1 });
  if (!snap) return { state: "loading" };
  if (!hash) return { state: "none" };
  if (q.isError) return { state: "unreachable" };
  if (!q.data) return { state: "loading" };
  if (q.data.status === "missing") return { state: "missing" };
  const verified = q.data.hash.toLowerCase() === hash.toLowerCase() && q.data.report !== null;
  return {
    state: verified ? "verified" : "mismatch",
    onChain: hash,
    fetched: q.data.hash,
    report: q.data.report,
    problems: verified && q.data.report ? checkReport(q.data.report) : [],
  };
}
