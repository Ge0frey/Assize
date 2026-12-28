"use client";
import { EXPLORER, LOCAL, NETWORK_NAME } from "@/lib/config";
import type { Transaction } from "@/lib/transaction";
import type { Hex } from "viem";
import { useEffect, useState, type ReactNode } from "react";

export function ExplorerLink({ hash, children = "See the transaction" }: { hash?: Hex; children?: ReactNode }) {
  if (!hash) return null;
  if (LOCAL) return <span className="small muted">Local transaction {hash.slice(0, 10)}…</span>;
  return (
    <a href={`${EXPLORER}/tx/${hash}`} target="_blank" rel="noreferrer">
      {children}
    </a>
  );
}

/** The four steps every transaction goes through. It takes the place of the button that started it. */
export function TransactionSteps({ tx, sealing }: { tx: Transaction; sealing: string }) {
  const at = { sealing: 0, confirm: 1, waiting: 2, done: 4, idle: -1, failed: -1 }[tx.step];
  const slow = useSlow(tx.step === "sealing" || tx.step === "waiting", 30_000);
  const steps = [
    sealing,
    tx.busy ? "Busy, trying again" : tx.reconnecting ? "Connect again in your wallet, then confirm" : "Confirm in your wallet",
    `Waiting for ${NETWORK_NAME}`,
    "Done",
  ];
  return (
    <div className="full" aria-live="polite">
      <ol className="tx">
        {steps.map((step, i) => (
          <li key={i} className={i < at ? "done" : i === at ? "now" : ""} aria-current={i === at ? "step" : undefined}>
            {step}
          </li>
        ))}
      </ol>
      <p className="small muted" style={{ marginTop: 12 }}>
        {tx.hash ? <ExplorerLink hash={tx.hash} /> : slow ? "Still working. This can take a minute." : " "}
      </p>
    </div>
  );
}

/** True once `active` has been so for `after` milliseconds. */
export function useSlow(active: boolean, after: number) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (!active) return;
    const timer = setTimeout(() => setSlow(true), after);
    return () => {
      clearTimeout(timer);
      setSlow(false);
    };
  }, [active, after]);
  return slow;
}

export function Failed({ tx }: { tx: Transaction }) {
  return tx.failure ? (
    <p className="err" role="alert">
      {tx.failure.message}
    </p>
  ) : null;
}
