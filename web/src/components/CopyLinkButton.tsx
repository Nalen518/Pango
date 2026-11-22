"use client";
import { useState } from "react";
import { Button } from "./Button";

/** Copies this page's address. The label says it worked for 2 s; a screen reader hears it through aria-live. */
export function CopyLinkButton({ children }: { children: React.ReactNode }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      variant="secondary"
      aria-live="polite"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(window.location.href);
          setCopied(true);
          setTimeout(() => setCopied(false), 2000);
        } catch {
          // Clipboard blocked (insecure origin or denied): leave the label as it is.
        }
      }}
    >
      {copied ? "Link copied" : children}
    </Button>
  );
}
