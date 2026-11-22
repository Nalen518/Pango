import Image from "next/image";
import { Mark, type MarkKind } from "./Mark";

// Figma Trick ticket 59:1336. One trick on the Landing ticket strip. Playing = the trick on stage now.
export function TrickTicket({
  number,
  group,
  groupMark,
  title,
  playing,
}: {
  number: string;
  group: string;
  groupMark: MarkKind;
  title: string;
  playing?: boolean;
}) {
  return (
    <div className={`relative h-[92px] w-[196px] ${playing ? "drop-shadow-card-raised" : "drop-shadow-card"}`}>
      <Image
        src={playing ? "/icons/ticket-playing.svg" : "/icons/ticket.svg"}
        width={playing ? 197.5 : 197}
        height={playing ? 93.5 : 93}
        alt=""
        aria-hidden
        className="absolute -left-[0.5px] -top-[0.5px] max-w-none"
      />
      <Image
        src="/icons/ticket-perforation.svg"
        width={68}
        height={1.5}
        alt=""
        aria-hidden
        className="absolute left-[14px] top-[45px] -rotate-90 max-w-none"
      />
      <p className={`absolute left-[14px] top-[37px] type-label-mono ${playing ? "text-brand-pango" : "text-text-secondary"}`}>{number}</p>
      <p className="absolute left-[62px] top-[14px] flex gap-[6px] items-center type-caption text-text-secondary whitespace-nowrap">
        <Mark kind={groupMark} size={16} />
        {group}
      </p>
      <p className="absolute left-[62px] top-[40px] w-[122px] type-body-strong text-text-primary">{title}</p>
    </div>
  );
}
