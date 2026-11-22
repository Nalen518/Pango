import { Mark } from "./Mark";

// Figma Testnet banner 13:160. On every app screen. Owner only when the connected Base Account is the one viewed.
export function TestnetBanner({ role, account }: { role: "visitor" | "owner"; account?: string }) {
  return (
    <div className="type-label text-text-on-ink bg-action-primary flex items-center justify-between px-(--space-8) py-(--space-2) w-full">
      <p className="flex items-center gap-(--space-2) whitespace-nowrap">
        <Mark kind="checked" size={16} />
        Test network. Test money. Nothing here is real.
      </p>
      <p className="flex items-center gap-(--space-2) whitespace-nowrap">
        <Mark kind={role === "owner" ? "owner" : "pango"} size={16} />
        {role === "owner"
          ? `Owner, connected as ${account}. Pause or revoke any time.`
          : "Visitor. You are watching a demo account. Only its owner can move its money."}
      </p>
    </div>
  );
}
