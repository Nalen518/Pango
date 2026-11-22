import { TestnetBanner } from "@/components/TestnetBanner";
import { LandingHero, LandingProblem } from "@/components/landing/HeroProblem";
import { LandingBuilders, LandingClosing, LandingFooter, LandingGuardMap } from "@/components/landing/MapEnd";
import { LandingHow } from "@/components/landing/TryHow";
import { LandingTry } from "@/components/landing/TryStage";

// Landing (Figma 31:2). No app shell: testnet banner, then the sections.
export default function Home() {
  return (
    <div className="flex flex-col bg-bg-page">
      <TestnetBanner role="visitor" />
      <LandingHero />
      <LandingProblem />
      <LandingTry />
      <LandingHow />
      <LandingGuardMap />
      <LandingBuilders />
      <LandingClosing />
      <LandingFooter />
    </div>
  );
}
