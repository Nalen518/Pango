import { m } from "@/lib/motion";

// Headline words (MOTION.md; Figma 103:318): each word rises 48 px and fades in, 85 ms apart, 242 ms each.
export function Words({ text, start = 100 }: { text: string; start?: number }) {
  return text.split(" ").map((w, i) => (
    <span key={i}>
      {i > 0 && " "}
      <span className="inline-block m-in" style={m({ d: start + i * 85, f: 242, y: 48 })}>
        {w}
      </span>
    </span>
  ));
}
