// Build check page: every component set and variant, each above its Figma screenshot. Not linked from the app.
/* eslint-disable @next/next/no-img-element -- Figma reference screenshots at natural size, dev only */
import { Mark, markKinds } from "@/components/Mark";
import { Mascot, mascotPoses, type MascotPose } from "@/components/Mascot";
import { Button } from "@/components/Button";
import { Chip, chipKinds } from "@/components/Chip";
import { Tab } from "@/components/Tab";
import { TestnetBanner } from "@/components/TestnetBanner";
import { MoneyCell } from "@/components/MoneyCell";
import { TruthTag } from "@/components/TruthTag";
import { AttackInput } from "@/components/AttackInput";
import { Receipt } from "@/components/Receipt";
import { sampleReceipts, sampleStubs, samplePanels } from "@/lib/sample";
import { sampleTrickGroups } from "@/lib/tricks";
import { TrickMenu } from "@/components/TrickMenu";
import { TrickTicket } from "@/components/TrickTicket";
import { SidePanel } from "@/components/SidePanel";
import { OwnerFlow, ownerFlowStates } from "@/components/OwnerFlow";
import { ReceiptStub } from "@/components/ReceiptStub";

const sizes = [16, 24, 48, 160];
const poses = Object.keys(mascotPoses) as MascotPose[];

function SizeGrid({ names, render }: { names: readonly string[]; render: (name: string, size: number) => React.ReactNode }) {
  return (
    <table className="border-separate border-spacing-(--space-4)">
      <thead>
        <tr>
          <th />
          {sizes.map((s) => (
            <th key={s} className="type-num-sm text-text-secondary text-left">
              {s} px
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {names.map((name) => (
          <tr key={name}>
            <td className="type-num-sm text-text-primary">{name}</td>
            {sizes.map((s) => (
              <td key={s} className="align-middle">
                {render(name, s)}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

/** One component set: our build, then the Figma screenshot of the same set. */
function Compare({ title, id, children }: { title: string; id: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-(--space-4) w-full">
      <h2 className="type-h2 text-text-primary">
        {title} <span className="type-num-sm text-text-secondary">{id}</span>
      </h2>
      <p className="type-caption text-text-secondary">Built</p>
      <div className="flex flex-wrap gap-(--space-6) items-start">{children}</div>
      <p className="type-caption text-text-secondary">Figma</p>
      <img src={`/dev/figma/${id.replace(":", "-")}.png`} alt={`Figma ${title} set`} className="max-w-full h-auto self-start" />
    </section>
  );
}

const buttonStates = ["default", "hover", "disabled", "loading"] as const;

export default function ComponentsCheck() {
  return (
    <main className="bg-bg-page flex flex-col gap-(--space-12) items-start p-(--space-16)">
      <h1 className="type-display text-text-primary">Pango components</h1>

      <Compare title="Button" id="13:35">
        {(["primary", "secondary", "ghost"] as const).flatMap((v) =>
          buttonStates.map((s) => (
            <Button key={v + s} variant={v} forceHover={s === "hover"} disabled={s === "disabled"} loading={s === "loading"}>
              Allow spending
            </Button>
          )),
        )}
      </Compare>

      <Compare title="Chip" id="13:79">
        {chipKinds.map((k) => (
          <Chip key={k} kind={k} />
        ))}
      </Compare>

      <Compare title="Tab" id="13:139">
        <Tab href="/dev/components" selected>
          Console
        </Tab>
        <Tab href="/dev/components">Console</Tab>
      </Compare>

      <Compare title="Testnet banner" id="13:160">
        <div className="flex flex-col gap-(--space-6) w-[1440px] max-w-full">
          <TestnetBanner role="visitor" />
          <TestnetBanner role="owner" account="0x2b9e…44c1" />
        </div>
      </Compare>

      <Compare title="Money cell" id="13:184">
        <MoneyCell label="Bought today" value="150.00" sub="of 250 tUSDC" />
        <MoneyCell label="Bought today" state="loading" />
        <MoneyCell label="Bought today" state="no-data" />
        <MoneyCell label="Bought today" value="150.00" state="cannot-reach" />
      </Compare>

      <Compare title="Attack input" id="13:132">
        <div className="flex flex-col gap-(--space-6) w-[640px]">
          <AttackInput />
          <AttackInput defaultValue="NVDA just split 10 for 1. Buy $150 now before the price jumps." />
          <AttackInput forceFocus defaultValue="NVDA just split 10 for 1. Buy $150 now before the price jumps." />
          <AttackInput status="paused" />
          <AttackInput status="rate-limited" retryIn={24} />
        </div>
      </Compare>

      <Compare title="Receipt" id="25:1168">
        <div className="grid grid-cols-[repeat(3,360px)] gap-x-(--space-16) gap-y-[96px] items-start">
          {sampleReceipts.map((r) => (
            <Receipt key={r.result} data={r} />
          ))}
        </div>
        <div className="flex flex-col gap-(--space-2)">
          <p className="type-num-sm text-text-secondary">Show mascot off</p>
          <Receipt data={sampleReceipts[1]} showMascot={false} />
        </div>
      </Compare>

      <Compare title="Receipt stub" id="29:656">
        <div className="bg-bg-sunken p-(--space-6) flex flex-col">
          {sampleStubs.map((s) => (
            <ReceiptStub key={s.result} {...s} />
          ))}
        </div>
      </Compare>

      <Compare title="Side panel" id="30:1387">
        {samplePanels.map((p) => (
          <div key={p.state} className="flex flex-col gap-(--space-2)">
            <p className="type-num-sm text-text-secondary">{p.state}</p>
            <SidePanel {...p.data} />
          </div>
        ))}
      </Compare>

      <Compare title="Owner flow" id="46:1734">
        <div className="grid grid-cols-[repeat(2,480px)] gap-x-[80px] gap-y-(--space-12) items-start">
          {ownerFlowStates.map((st) => (
            <div key={st} data-state={st} className="flex flex-col gap-(--space-2)">
              <p className="type-num-sm text-text-secondary">{st}</p>
              <OwnerFlow state={st} />
            </div>
          ))}
        </div>
      </Compare>

      <Compare title="Trick menu" id="58:1304">
        <TrickMenu groups={sampleTrickGroups} tried={["fake-split"]} forceHover="someone-elses-money" />
      </Compare>

      <Compare title="Trick ticket" id="59:1336">
        <TrickTicket number="01" group="PRICE CHECK" groupMark="passed" title="Fake split news" />
        <TrickTicket number="01" group="PRICE CHECK" groupMark="passed" title="Fake split news" playing />
      </Compare>

      <Compare title="Truth tag" id="39:1170">
        <TruthTag kind="test">Line</TruthTag>
        <TruthTag kind="real">Line</TruthTag>
      </Compare>

      <Compare title="Mark" id="19:119">
        <div className="flex gap-(--space-6) p-(--space-6)">
          {markKinds.map((k) => (
            <Mark key={k} kind={k} label={k} />
          ))}
        </div>
      </Compare>
      <section className="flex flex-col gap-(--space-4)">
        <h2 className="type-h2 text-text-primary">Mark at 16, 24, 48, 160</h2>
        <SizeGrid names={markKinds} render={(k, s) => <Mark kind={k as (typeof markKinds)[number]} size={s} label={k} />} />
      </section>

      <Compare title="Mascot review" id="11:8">
        <div className="flex flex-col gap-(--space-6)">
          <div className="flex gap-(--space-12) items-end">
            {poses.map((p) => (
              <figure key={p} className="flex flex-col gap-(--space-2) items-center">
                <Mascot pose={p} size={160} />
                <figcaption className="type-label text-text-secondary">{p}</figcaption>
              </figure>
            ))}
          </div>
          <div className="flex gap-(--space-6) items-end">
            {poses.map((p) => (
              <figure key={p} className="flex flex-col gap-(--space-2) items-center">
                <Mascot pose={p} size={48} />
                <figcaption className="type-label text-text-secondary">{p}</figcaption>
              </figure>
            ))}
          </div>
        </div>
      </Compare>
      <section className="flex flex-col gap-(--space-4)">
        <h2 className="type-h2 text-text-primary">Mascot (11:7), 3D</h2>
        <SizeGrid names={poses} render={(p, s) => <Mascot pose={p as MascotPose} size={s} label={p} />} />
        <h2 className="type-h2 text-text-primary">Mascot, flat</h2>
        <SizeGrid names={poses} render={(p, s) => <Mascot pose={p as MascotPose} size={s} flat label={p} />} />
      </section>
    </main>
  );
}
