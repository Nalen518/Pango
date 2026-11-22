import { Mascot } from "@/components/Mascot";

/** Mascot loader (MOTION.md, Figma 108:1195): first app load, until the first chain read returns. The half curled
 *  mascot curls a little and the line grows, 2.4 s loop. Reduced motion: still mascot and the text line. */
export function MascotLoader() {
  return (
    <div className="flex flex-col gap-(--space-3) items-center" role="status">
      <Mascot pose="Half curled" size={120} className="m-squash" />
      <span className="block h-[3px] w-[200px] rounded-full bg-border-default overflow-clip motion-reduce:hidden" aria-hidden>
        <span className="block h-full w-full rounded-full bg-brand-pango m-grow" />
      </span>
      <p className="type-body text-text-primary">Reading your account</p>
    </div>
  );
}
