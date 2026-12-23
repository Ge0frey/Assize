"use client";
import { useState, type ReactNode } from "react";

export function CopyLink({ path, children }: { path: string; children: ReactNode }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.origin + path);
      setState("copied");
    } catch {
      setState("failed");
    }
  };
  return (
    <>
      <button className="btn" type="button" onClick={() => void copy()} aria-live="polite">
        {state === "copied" ? "Link copied" : children}
      </button>
      {state === "failed" && (
        <span className="small" style={{ overflowWrap: "anywhere" }}>
          Your browser didn’t allow copying. The link is {window.location.origin + path}
        </span>
      )}
    </>
  );
}
