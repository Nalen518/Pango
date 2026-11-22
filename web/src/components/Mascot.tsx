import Image from "next/image";

// Figma Mascot set 11:7. Figma vectors (640 px master) in public/mascot/vector, flat SVGs in public/mascot.
export const mascotPoses = {
  Walking: "walking",
  Peeking: "peeking",
  "Half curled": "half-curled",
  Curled: "curled",
  Sleeping: "sleeping",
} as const;
export type MascotPose = keyof typeof mascotPoses;

/** The pose is also always said in words nearby (chip or caption), so the image is decorative unless `label` is given. */
export function Mascot({
  pose,
  size,
  flat = false,
  label,
  className,
  style,
}: {
  pose: MascotPose;
  size: number;
  flat?: boolean;
  label?: string;
  className?: string;
  style?: React.CSSProperties;
}) {
  const file = mascotPoses[pose];
  return (
    <Image
      src={flat ? `/mascot/${file}.svg` : `/mascot/vector/${file}.svg`}
      width={size}
      height={size}
      alt={label ?? ""}
      aria-hidden={label ? undefined : true}
      className={className}
      style={style}
    />
  );
}
