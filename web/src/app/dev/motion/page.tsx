"use client";
import { useState } from "react";
import { Button } from "@/components/Button";
import type { MascotPose } from "@/components/Mascot";
import { MascotLoader } from "@/components/motion/MascotLoader";
import { OwnerFlow, type OwnerFlowState } from "@/components/OwnerFlow";
import { Receipt } from "@/components/Receipt";
import { SidePanel } from "@/components/SidePanel";
import { sampleReceipts, sampleStubs } from "@/lib/sample";

// Motion check page: the MOTION.md rows that fire on events (phase 5 drives them from the chain and the API).
const poses: MascotPose[] = ["Walking", "Curled", "Peeking", "Half curled", "Sleeping"];
const grant: OwnerFlowState[] = ["allow-spending", "signing", "submitting", "active"];

export default function MotionPage() {
  const [pose, setPose] = useState(0);
  const [arrivals, setArrivals] = useState(0);
  const [step, setStep] = useState(0);
  const [prints, setPrints] = useState(0);
  return (
    <main className="flex flex-col gap-(--space-12) p-(--space-12) bg-bg-page min-h-full">
      <h1 className="type-h1 text-text-primary">Motion check</h1>
      <div className="flex flex-wrap gap-(--space-3)">
        <Button variant="secondary" onClick={() => setPose((p) => (p + 1) % poses.length)}>
          Next pose ({poses[(pose + 1) % poses.length]})
        </Button>
        <Button variant="secondary" onClick={() => setArrivals((a) => a + 1)}>
          New receipt stub
        </Button>
        <Button variant="secondary" onClick={() => setStep((s) => (s + 1) % grant.length)}>
          Next grant step ({grant[(step + 1) % grant.length]})
        </Button>
        <Button variant="secondary" onClick={() => setPrints((p) => p + 1)}>
          Print the receipt again
        </Button>
      </div>
      <div className="flex gap-(--space-12) items-start">
        <SidePanel
          key={arrivals}
          pose={poses[pose]}
          caption={`${poses[pose]} · sample caption`}
          wallet={[["Portfolio", "500.00 tUSDC"]]}
          bought={0.6}
          stubs={sampleStubs}
          fresh={arrivals > 0}
        />
        <OwnerFlow state={grant[step]} />
        <div className="flex flex-col gap-(--space-12) items-center">
          <Receipt key={prints} data={sampleReceipts[1]} print="standalone" />
          <MascotLoader />
        </div>
      </div>
    </main>
  );
}
