import { notFound } from "next/navigation";
import type { ReactNode } from "react";

// Design check pages: local only. On Vercel they answer 404, so the live site shows no sample data that looks real.
export default function DevLayout({ children }: { children: ReactNode }) {
  if (process.env.VERCEL) notFound();
  return children;
}
