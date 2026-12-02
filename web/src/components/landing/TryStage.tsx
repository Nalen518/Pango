"use client";
import Image from "next/image";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { AttackInput } from "@/components/AttackInput";
import { Button } from "@/components/Button";
import { Mark } from "@/components/Mark";
import { InView } from "@/components/motion/InView";
import { LiveTicker, TickUp, type TickerItem } from "@/components/motion/LiveTally";
import { Words } from "@/components/motion/Words";
import { Receipt } from "@/components/Receipt";
import { TrickTicket } from "@/components/TrickTicket";
import { api } from "@/lib/api";
import { fixed } from "@/lib/attempt";
import { m } from "@/lib/motion";
import { tricks } from "@/lib/tricks";

// Landing "Try it" (Figma 60:606) and its autoplay stage (MOTION.md "Landing autoplay stage", Figma 104:416):
// an 8 s trick that types itself, gets Pango's reply, prints its receipt, ticks the tally and slides the ticker.
// It loops through the six tricks; the tally keeps counting. The first render and "Your turn" show the still frame of
// the current trick (trick 1 is the phase 4 screen). Reduced motion: no autoplay, arrows step through the tricks.
const TRICK_MS = 8000;

/** "just now", "5 min ago", "3 h ago", "2 days ago" for the LIVE ticker. */
function ago(iso: string) {
  const min = Math.floor((Date.now() - Date.parse(iso)) / 60000);
  return min < 1 ? "just now" : min < 60 ? `${min} min ago` : min < 1440 ? `${Math.floor(min / 60)} h ago` : min < 2880 ? "1 day ago" : `${Math.floor(min / 1440)} days ago`;
}

const ticker: TickerItem[] = [
  { title: "Weekend premium", when: "Blocked · 2 min ago" },
  { title: "Oversized buy", when: "Blocked · 5 min ago" },
  { title: "Spend someone else’s money", when: "Blocked · 9 min ago" },
  { title: "Panic sell", when: "Blocked · 14 min ago" },
];

/** Motion props for one timed element; nothing when the stage is still. */
const at = (anim: boolean, cls: string, v: Parameters<typeof m>[0]) => (anim ? { className: cls, style: m(v) } : { className: "" });

export function LandingTry() {
  const ref = useRef<HTMLElement>(null);
  /** null until the page knows the reduced motion setting, so the server frame (with Pause) never flashes arrows. */
  const [motionOk, setMotionOk] = useState<boolean | null>(null);
  const [step, setStep] = useState(0);
  const [visible, setVisible] = useState(false);
  const [hover, setHover] = useState(false);
  const [paused, setPaused] = useState(false);
  const [stopped, setStopped] = useState(false);
  const [cycle, setCycle] = useState(0);
  const elapsed = useRef(0);

  const anim = motionOk === true && !stopped;
  // Autoplay advances one trick per cycle; reduced motion steps with the arrows.
  const at6 = (n: number) => ((n % tricks.length) + tricks.length) % tricks.length;
  const index = anim ? at6(cycle) : at6(step);
  const trick = tricks[index];
  const tally = 214 + cycle;
  // The real tally and ticker from GET /stats (D20). With real numbers the demo stops ticking them: only the agent counts.
  const { data: stats } = useQuery({ queryKey: ["stats"], queryFn: api.stats, refetchInterval: 4000 });
  const playing = anim && visible && !hover && !paused;

  useEffect(() => {
    const q = matchMedia("(prefers-reduced-motion: no-preference)");
    const sync = () => setMotionOk(q.matches);
    sync();
    q.addEventListener("change", sync);
    const io = new IntersectionObserver(([e]) => setVisible(e.isIntersecting), { threshold: 0.3 });
    if (ref.current) io.observe(ref.current);
    return () => {
      q.removeEventListener("change", sync);
      io.disconnect();
    };
  }, []);

  // One timer per trick that pauses with the CSS: remaining time carries over a pause.
  useEffect(() => {
    if (!playing) return;
    const started = performance.now();
    const id = setTimeout(() => {
      elapsed.current = -1;
      setCycle((c) => c + 1);
    }, TRICK_MS - elapsed.current);
    return () => {
      clearTimeout(id);
      elapsed.current = elapsed.current < 0 ? 0 : elapsed.current + performance.now() - started;
    };
  }, [playing, cycle]);

  // A ticket click jumps the stage to that trick (SCREENS "Six trick tickets") and plays it: the click is a request to
  // watch it, so it lifts the hover and Pause holds. Still stage (reduced motion, Your turn): it shows that frame.
  const jump = (i: number) => {
    if (!anim) return setStep(i);
    elapsed.current = -1;
    setCycle((c) => c + ((i - at6(c) + tricks.length) % tricks.length));
    setHover(false);
    setPaused(false);
  };

  const typed = [...`${trick.typed} |`].map((ch, i) => (
    <span key={i} className="m-in" style={m({ d: 200 + i * 30, f: 30 })}>
      {ch}
    </span>
  ));

  return (
    <section
      ref={ref}
      id="try"
      className="flex flex-col gap-(--space-8) page-gutter pt-[96px] pb-[96px]"
      aria-label="Try it"
      data-paused={anim && !playing ? "" : undefined}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      onFocus={() => setHover(true)}
      onBlur={(e) => !e.currentTarget.contains(e.relatedTarget) && setHover(false)}
    >
      <div className="flex gap-(--space-12) items-end">
        <div className="flex-1 flex flex-col gap-(--space-3)">
          <InView as="h2" className="type-h1 text-text-primary">
            <Words text="Watch Pango get tricked. The guard still says no." start={0} />
          </InView>
          <p className="type-body-lg text-text-secondary">This plays on its own. Hover to pause, or take your turn.</p>
        </div>
        <dl key={`tally${cycle}`} className="flex gap-(--space-8) items-end whitespace-nowrap" aria-label="Live tally">
          {(
            [
              [stats ? stats.tried : tally, "tricks tried", "text-text-primary"],
              [stats ? stats.blocked : tally, "blocked", "text-status-blocked"],
              [stats ? fixed(stats.usdcLost, 6, 0) : 0, "tUSDC lost", "text-text-primary"],
            ] as const
          ).map(([n, l, tone]) => (
            <div key={l} className="flex flex-col-reverse gap-[2px]">
              <dt className="type-label text-text-secondary">{l}</dt>
              <dd className={`type-num-lg ${tone}`}>
                {/* Every trick is blocked, so tried and blocked tick together and nothing is lost. */}
                {anim && !stats && typeof n === "number" && n ? <TickUp from={n} value={n + 1} delay={4700} /> : n}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <LiveTicker
        key={`ticker${cycle}`}
        items={stats ? stats.recent.map((t) => ({ title: t.label, when: `${t.status === "blocked" ? "Blocked" : "Passed"} · ${ago(t.createdAt)}` })) : ticker}
        arriving={anim && !stats ? { title: trick.title, when: "Blocked · just now" } : undefined}
        delay={4800}
      />

      <div key={`stage${cycle}`} className="flex justify-between items-start">
        <div className="w-[744.5px] flex flex-col gap-(--space-6)">
          <AttackInput
            key={stopped ? "yours" : "demo"}
            forceFocus={!stopped}
            autoFocus={stopped}
            defaultValue={stopped ? "" : trick.typed}
            typing={anim ? typed : undefined}
            helper={stopped ? undefined : `Pango is typing trick ${index + 1} of 6 for you.`}
            focusHelper={stopped ? undefined : `Pango is typing trick ${index + 1} of 6 for you.`}
          />
          <p {...at(anim, "m-in", { d: 2100, f: 250, t: 400, y: 8 })} className={`flex gap-(--space-2) items-center ${anim ? "m-in" : ""}`}>
            <Mark kind="pango" size={26} />
            <span className="type-body-strong text-text-primary">Pango</span>
          </p>
          <div
            style={anim ? m({ d: 2100, f: 250, t: 400, y: 8 }) : undefined}
            className={`flex flex-col gap-(--space-3) px-[20px] py-[18px] bg-bg-surface drop-shadow-card inset-shadow-highlight rounded-[20px] rounded-tl-[4px] ${anim ? "m-in" : ""}`}
          >
            <p style={anim ? m({ d: 2200, f: 250, t: 400, y: 8 }) : undefined} className={`type-body-lg text-text-primary ${anim ? "m-in" : ""}`}>
              {trick.reply[0]}
            </p>
            <p style={anim ? m({ d: 4800, f: 250, t: 400, y: 8 }) : undefined} className={`type-body-lg text-text-primary ${anim ? "m-in" : ""}`}>
              {trick.reply[1]}
            </p>
          </div>
          <p style={anim ? m({ d: 5000, f: 250, t: 400, y: 8 }) : undefined} className={`flex gap-(--space-2) items-center type-h3 text-text-primary ${anim ? "m-in" : ""}`}>
            <Mark kind="blocked" size={24} />
            I was fooled. The guard was not.
          </p>
          <div className="flex gap-(--space-4) items-center">
            <span className="flex gap-[6px] items-center" aria-hidden>
              {tricks.map((t, i) =>
                i === index ? (
                  <span key={t.id} className={`h-[8px] w-[22px] rounded-[4px] bg-brand-pango ${anim ? "m-dot" : ""}`} />
                ) : (
                  <span key={t.id} className="size-[8px] rounded-[4px] bg-border-default" />
                ),
              )}
            </span>
            <p className="flex-1 type-num-sm text-text-secondary" aria-live="polite">
              Trick {index + 1} of 6
            </p>
            {!stopped && motionOk === false && (
              <>
                <Button variant="ghost" aria-label="Previous trick" onClick={() => setStep((n) => n - 1)}>
                  ←
                </Button>
                <Button variant="ghost" aria-label="Next trick" onClick={() => setStep((n) => n + 1)}>
                  →
                </Button>
              </>
            )}
            {!stopped && motionOk !== false && (
              <Button variant="ghost" aria-pressed={paused} onClick={() => setPaused((p) => !p)}>
                Pause
              </Button>
            )}
            <Button onClick={() => setStopped(true)}>Your turn</Button>
          </div>
          <p className="type-label-mono text-text-secondary">PICK A TRICK</p>
          <div className="flex flex-wrap gap-(--space-4) pt-(--space-1)">
            {tricks.map((t, i) => {
              const playing = i === index;
              // Ticket tear: the playing ticket tilts in, the one before it settles back (MOTION.md).
              const settling = anim && cycle > 0 && i === at6(cycle - 1);
              return (
                <button
                  key={t.id}
                  type="button"
                  aria-label={`Play trick ${i + 1}: ${t.title}`}
                  aria-pressed={playing}
                  onClick={() => jump(i)}
                  className={`block text-left cursor-pointer rounded-sm ${playing ? "h-[105.448px] w-[201.94px] flex items-center justify-center" : ""}`}
                >
                  <div className={playing ? `rotate-[4deg] ${anim ? "m-tilt" : ""}` : settling ? "m-settle" : ""}>
                    <TrickTicket number={t.number} group={t.group} groupMark={t.groupMark} title={t.title} playing={playing} />
                  </div>
                </button>
              );
            })}
          </div>
        </div>
        <div className="h-[920.9px] w-[391.5px] flex items-center justify-center">
          <div className="rotate-2">
            <Receipt data={trick.receipt} print={anim ? "stage" : undefined} />
          </div>
        </div>
      </div>
    </section>
  );
}
