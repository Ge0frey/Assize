"use client";
import Link from "next/link";
import { useState } from "react";
import { Unreachable } from "@/components/Network";
import { Sealed } from "@/components/Sealed";
import { useSlow } from "@/components/Transaction";
import { canClose, isUnusedPractice, useRegister, type Listing } from "@/lib/agreements";
import { NETWORK_NAME } from "@/lib/config";
import { plural, pluralUnit } from "@/lib/format";
import { useNames } from "@/lib/labels";
import { useNow } from "@/lib/page";
import { sampleName } from "@/lib/samples";
import { usePublicAnswers } from "@/lib/sealed";

export function statusOf(a: Listing, now: number) {
  if (a.previous && !a.previous.finished) return `Sending refunds, ${a.previous.settled} of ${a.previous.orders}`;
  if (canClose(a, now)) return isUnusedPractice(a, now) ? "Open to join" : "Ready to close";
  if (a.terms.endsAt <= now) return "Ended";
  return a.terms.openToJoin ? "Open to join" : "Open";
}

export function Register() {
  const register = useRegister();
  const now = useNow();
  const nameOf = useNames();
  const [search, setSearch] = useState("");
  const [practice, setPractice] = useState(false);
  const slow = useSlow(register.isPending, 10_000);

  const all = register.data ?? [];
  const text = search.trim().toLowerCase();
  const found = all.filter((a) => `${a.terms.product} ${nameOf(a.supplier).name}`.toLowerCase().includes(text));
  // Practice agreements are many and alike, so they stay folded until someone looks for them.
  const hidden = found.filter((a) => a.practice).length;
  const listed = practice || text ? found : found.filter((a) => !a.practice);
  const answers = usePublicAnswers(all.map((a) => (a.previous?.finished ? a.previous.allPaidInFull : undefined)));

  return (
    <section className="band register" id="register" aria-labelledby="reg-h">
      <div className="register-head">
        <div>
          <h2 id="reg-h">The register</h2>
          <p className="measure" style={{ marginTop: 12 }}>
            Every agreement on {NETWORK_NAME}, readable without a wallet. All amounts are test dollars, and the
            organizations we run are marked as samples.
          </p>
        </div>
        <div>
          <label htmlFor="reg-filter">Filter by supplier or product</label>
          <input
            id="reg-filter"
            type="search"
            autoComplete="off"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </div>
      </div>

      {register.isPending ? (
        <div aria-live="polite">
          <p>Reading the register from {NETWORK_NAME}</p>
          {[0, 1, 2].map((i) => (
            <i className="skel" key={i} />
          ))}
          {slow && (
            <button className="btn quiet" type="button" onClick={() => void register.refetch()} style={{ marginTop: 16 }}>
              It’s taking a while. Try again
            </button>
          )}
        </div>
      ) : register.isError && all.length === 0 ? (
        <Unreachable what="Nothing is lost: the register lives on the chain." onRetry={() => void register.refetch()} />
      ) : all.length === 0 ? (
        <div className="notice">
          <h3>No agreements yet</h3>
          <Link className="btn" href="/open">
            Open the first one
          </Link>
        </div>
      ) : (
        <>
          {listed.length > 0 ? (
            <table className="reg">
              <thead>
                <tr>
                  <th scope="col">Agreement</th>
                  <th scope="col">Order size</th>
                  <th scope="col">Customers</th>
                  <th scope="col">Period</th>
                  <th scope="col">Last refunds paid in full</th>
                </tr>
              </thead>
              <tbody>
                {listed.map((a) => {
                  const answer = a.previous?.finished ? answers.data?.[a.previous.allPaidInFull] : undefined;
                  return (
                    <tr key={a.id}>
                      <td>
                        <Link href={`/agreement?id=${a.id}`}>{a.terms.product}</Link>
                        <small>
                          {nameOf(a.supplier).name} {sampleName(a.supplier) && <span className="tag">Sample</span>}
                        </small>
                      </td>
                      <td data-label="Order size:">
                        {a.terms.minUnits.toLocaleString("en-US")} to {a.terms.maxUnits.toLocaleString("en-US")}{" "}
                        {pluralUnit(a.terms.unit)}
                      </td>
                      <td data-label="Customers:">
                        <span className="locks" aria-hidden="true">
                          {a.locks.map((reference, i) => (
                            <Sealed as="i" key={i} reference={reference} />
                          ))}
                        </span>
                        {a.customerCount}
                      </td>
                      <td data-label="Period:">
                        Period {a.currentPeriod}
                        <small>{statusOf(a, now)}</small>
                      </td>
                      <td data-label="Last refunds paid in full:">
                        <span className={answer === undefined ? "answer none" : "answer"}>
                          {answer !== undefined
                            ? answer
                              ? "Yes"
                              : "No"
                            : a.previous?.finished
                              ? "Opening the answer"
                              : a.previous
                                ? "Refunds still going out"
                                : "No period closed yet"}
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            found.length === 0 && <p className="notice">No agreement matches that supplier or product.</p>
          )}
          {hidden > 0 && !text && (
            <p style={{ marginTop: 24 }}>
              <button className="btn quiet" type="button" onClick={() => setPractice(!practice)}>
                {practice ? "Hide the practice agreements" : `Show ${plural(hidden, "practice agreement")}`}
              </button>
            </p>
          )}
        </>
      )}
    </section>
  );
}
