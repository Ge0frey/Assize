"use client";
import Link from "next/link";
import { useState } from "react";
import type { Address } from "viem";
import { Unreachable } from "@/components/Network";
import { Message, Screen } from "@/components/Screen";
import { SampleTag } from "@/components/Text";
import { canClose, isSealed, useInspecting, useMyAgreements } from "@/lib/agreements";
import { day, inWords, lower } from "@/lib/format";
import { useNames } from "@/lib/labels";
import { readyLink, useNow } from "@/lib/page";
import { sampleName } from "@/lib/samples";
import { useWallet } from "@/lib/wallet";

/** SC4: everything this wallet buys, supplies and inspects, with whatever is waiting first. */
export function MyAgreements() {
  const { address, finding } = useWallet();
  return (
    <Screen
      className="sc4"
      title="My agreements"
      meta={<>Everything this wallet buys and supplies {sampleName(address) && <SampleTag />}</>}
    >
      {address ? (
        <Lists key={address} address={address} />
      ) : (
        <div className="act">
          <Message title={finding ? "Finding your wallet" : "Connect your wallet"}>
            <p className="say">Your agreements are listed by wallet address.</p>
            <div className="pair">
              <Link className="btn" href={readyLink("/agreements", "fees")}>
                Get ready
              </Link>
              <Link href="/#register">Browse the public register</Link>
            </div>
          </Message>
        </div>
      )}
    </Screen>
  );
}

function Lists({ address }: { address: Address }) {
  const mine = useMyAgreements(address);
  const inspecting = useInspecting(address);
  const nameOf = useNames();
  const now = useNow();
  const [opened, setOpened] = useState<string[]>(() => {
    try {
      return JSON.parse(localStorage.getItem("assize.seen") ?? "[]") as string[];
    } catch {
      return [];
    }
  });

  if (mine.isError && !mine.data) {
    return <Unreachable what="Your agreements are safe on the chain." onRetry={() => void mine.refetch()} />;
  }
  if (!mine.data) {
    return (
      <div className="act">
        <Message title="Finding your agreements">
          <p className="say">Reading what this wallet buys and supplies.</p>
        </Message>
      </div>
    );
  }

  const { buying, supplying } = mine.data;
  const agencies = inspecting.data ?? [];
  if (buying.length + supplying.length + agencies.length === 0) {
    return (
      <div className="act">
        <Message title="Nothing here yet">
          <p className="say">Start as a buyer with a practice agreement, or as a supplier with your own.</p>
          <div className="pair">
            <Link className="btn" href={readyLink("/practice")}>
              Join a practice agreement
            </Link>
            <Link className="btn quiet" href="/open">
              Open an agreement
            </Link>
          </div>
        </Message>
      </div>
    );
  }

  const seen = (key: string) => {
    const next = [...opened, key].slice(-200);
    setOpened(next);
    try {
      localStorage.setItem("assize.seen", JSON.stringify(next));
    } catch {
      // Storage is off in this browser: the row simply stays.
    }
  };
  const results = buying.flatMap(({ agreement: a, before }) => {
    const key = `${address}:${a.id}:${a.currentPeriod - 1}`;
    return before && isSealed(before.refund) && !opened.includes(key) ? [{ a, key }] : [];
  });
  const closable = [...new Map([...supplying, ...buying.map((b) => b.agreement)].map((a) => [a.id, a])).values()].filter(
    (a) => canClose(a, now) && !(a.previous && !a.previous.finished),
  );

  return (
    <>
      {results.length + closable.length > 0 && (
        <ul className="wait" aria-label="Waiting for you">
          {results.map(({ a, key }) => (
            <li key={key}>
              <div>
                <h2>A result to unlock</h2>
                <p>
                  {a.terms.product}, period {a.currentPeriod - 1}, from {nameOf(a.supplier).name}
                </p>
              </div>
              <Link className="btn" href={`/buy?id=${a.id}&period=${a.currentPeriod - 1}`} onClick={() => seen(key)}>
                Open it
              </Link>
            </li>
          ))}
          {closable.map((a) => (
            <li key={a.id}>
              <div>
                <h2>Period {a.currentPeriod} can be closed</h2>
                <p>
                  {a.terms.product}, {lower(inWords(a.current.orders))} {a.current.orders === 1 ? "order" : "orders"}
                </p>
              </div>
              <Link className="btn" href={`/agreement?id=${a.id}`}>
                Open the public page
              </Link>
            </li>
          ))}
        </ul>
      )}
      <div className="lists">
        <div>
          <h2 className="plain">You buy</h2>
          {buying.length === 0 && <p className="muted">Nothing yet. A supplier has to invite you, or you can join an open agreement.</p>}
          <ul>
            {buying.map(({ agreement: a, now: order, before }) => (
              <li key={a.id}>
                <span>
                  <Link href={`/buy?id=${a.id}`}>{a.terms.product}</Link>
                  <small>{nameOf(a.supplier).name}</small>
                </span>
                <span>{order ? "Ordered" : before ? `Period ${a.currentPeriod - 1} closed` : "No order yet"}</span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <h2 className="plain">You supply</h2>
          <ul>
            {supplying.map((a) => (
              <li key={a.id}>
                <span>
                  <Link href={`/supply?id=${a.id}`}>{a.terms.product}</Link>
                  <small>
                    Period {a.currentPeriod}, {a.customerCount === 0 ? "no" : lower(inWords(a.customerCount))}{" "}
                    {a.customerCount === 1 ? "customer" : "customers"}
                  </small>
                </span>
                <span>{canClose(a, now) ? "Ready to close" : a.terms.endsAt <= now ? "Ended" : "Open"}</span>
              </li>
            ))}
          </ul>
          <Link className="btn quiet" href="/open" style={{ marginTop: 16 }}>
            New agreement
          </Link>
        </div>
        {agencies.length > 0 && (
          <div>
            <h2 className="plain">You inspect</h2>
            <ul>
              {agencies.map(({ agency, endsAt }) => (
                <li key={agency}>
                  <span>
                    <Link href={`/inspect?agency=${agency}`}>{nameOf(agency).name}</Link>
                    <small>
                      {endsAt > now ? "Until" : "Ended"} {day(new Date(endsAt * 1000))}
                    </small>
                  </span>
                  <span>{endsAt > now ? "Open" : "Closed"}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </>
  );
}
