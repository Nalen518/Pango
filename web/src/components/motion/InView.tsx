"use client";
import { useEffect, useRef, useState, type ElementType, type ComponentPropsWithoutRef } from "react";

/** Holds the .m-* animations inside until the element first scrolls into view, then plays them once. */
export function InView<T extends ElementType = "div">({ as, ...rest }: { as?: T } & ComponentPropsWithoutRef<T>) {
  const Tag: ElementType = as ?? "div";
  const ref = useRef<HTMLElement>(null);
  const [play, setPlay] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => {
      if (e.isIntersecting) {
        setPlay(true);
        io.disconnect();
      }
    }, { threshold: 0.2 });
    io.observe(el);
    return () => io.disconnect();
  }, []);
  return <Tag ref={ref} data-inview="" data-play={play ? "" : undefined} {...rest} />;
}
