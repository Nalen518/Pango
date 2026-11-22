import Image from "next/image";

// Figma Truth tag 39:1170. TEST = a stand in we control (dashed ink). REAL = real data or the real world (ink).
export function TruthTag({ kind, children }: { kind: "test" | "real"; children: React.ReactNode }) {
  return (
    <div className="relative bg-bg-surface border border-border-default drop-shadow-card inset-shadow-highlight rounded-[10px] flex flex-col gap-(--space-2) items-start pl-[28px] pr-(--space-4) py-[14px] w-[220px]">
      <Image src="/icons/tag-hole.svg" width={8} height={8} alt="" aria-hidden className="absolute left-[9px] top-[17px]" />
      <span
        className={`type-label-mono px-(--space-2) py-[2px] rounded-[4px] ${
          kind === "real" ? "bg-bg-inverse text-text-on-ink" : "border-[1.5px] border-dashed border-border-strong text-text-primary"
        }`}
      >
        {kind === "real" ? "REAL" : "TEST"}
      </span>
      <p className="type-body text-text-primary">{children}</p>
    </div>
  );
}
