"use client";
import { NETWORK_NAME } from "@/lib/config";
import { capital } from "@/lib/format";

/** Shown when neither public endpoint answers. */
export function Unreachable({ what, onRetry }: { what: string; onRetry: () => void }) {
  return (
    <div className="notice" role="alert">
      <h3 className="err">{capital(NETWORK_NAME)} can’t be reached</h3>
      <p>Two public endpoints were tried. {what}</p>
      <button className="btn" type="button" onClick={onRetry}>
        Try again
      </button>
    </div>
  );
}
