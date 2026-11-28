import { Suspense } from "react";
import { sampleReceipts } from "@/lib/sample";
import { LiveReceipt } from "./LiveReceipt";
import { ReceiptView, sampleSections } from "./ReceiptView";

// Receipt detail (Figma 63:3). att_01JD8K is the sample frame (sample A2); any other id is a real attempt from the agent.
const SAMPLE_ID = "att_01JD8K";

export default function ReceiptDetail({ params }: PageProps<"/receipts/[attemptId]">) {
  return (
    <Suspense fallback={null}>
      <Resolved params={params} />
    </Suspense>
  );
}

async function Resolved({ params }: { params: PageProps<"/receipts/[attemptId]">["params"] }) {
  const { attemptId } = await params;
  if (attemptId !== SAMPLE_ID) return <LiveReceipt id={attemptId} />;
  return <ReceiptView receipt={sampleReceipts[1]} sections={sampleSections} nav={{ older: SAMPLE_ID, position: "Receipt 3 of 3 today" }} explorerUrl="" />;
}
