"use client";
import { useState } from "react";
import { Mascot, type MascotPose } from "@/components/Mascot";
import { m } from "@/lib/motion";

/** Side panel mascot (MOTION.md "Mascot idle" and "Mascot pose change", Figma 101:1389 and 101:1569).
 *  Breathes while nothing else moves. When chain state changes the pose, the old pose squashes and fades and the
 *  new one springs in from 0.8; reduced motion crossfades in 150 ms. The caption next to it says the pose in words. */
export function PoseMascot({ pose, size }: { pose: MascotPose; size: number }) {
  const [shown, setShown] = useState(pose);
  const [prev, setPrev] = useState<MascotPose | null>(null);
  if (pose !== shown) {
    setPrev(shown);
    setShown(pose);
  }
  return (
    <span className="grid">
      {prev && (
        <span key={`out-${prev}`} className="col-start-1 row-start-1 m-pose-out" onAnimationEnd={() => setPrev(null)}>
          <Mascot pose={prev} size={size} />
        </span>
      )}
      <span
        key={shown}
        className={`col-start-1 row-start-1 ${prev ? "m-in m-pose-in" : ""}`}
        style={prev ? m({ d: 250, f: 100, t: 700, s: 0.8, spring: true }) : undefined}
      >
        {/* The idle loop waits while the pose changes: one moving thing per pane. */}
        <Mascot pose={shown} size={size} className={prev ? "" : "m-breathe"} />
      </span>
    </span>
  );
}
