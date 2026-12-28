"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Address } from "viem";
import { Unreachable } from "@/components/Network";
import { Figure, type LockedPayment } from "@/components/Payment";
import { Message, Screen } from "@/components/Screen";
import { SampleTag } from "@/components/Text";
import { ExplorerLink, Failed, TransactionSteps } from "@/components/Transaction";
import { WhoCanOpen } from "@/components/WhoCanOpen";
import { assizeAbi } from "@/lib/abi";
import { canClose, isUnusedPractice, useAgreement, useOrders, type Agreement, type Period } from "@/lib/agreements";
import { ASSIZE, FEW_CUSTOMERS, NETWORK_NAME, REFUNDS_PER_TRANSACTION } from "@/lib/config";
import { clock, day, duration, inWords, lower, pluralUnit, shortAddress } from "@/lib/format";
import { useNames } from "@/lib/labels";
import { readyLink, useNow, usePageParams } from "@/lib/page";
import { BNB, useReady } from "@/lib/ready";
import { sampleName } from "@/lib/samples";
import { usePublicAnswers } from "@/lib/sealed";
import { useTransaction } from "@/lib/transaction";
import { useWallet } from "@/lib/wallet";

/** SC2: what the world sees of one agreement. No amount appears anywhere on it. */
export function AgreementPage() {
  const { id, period } = usePageParams();
  const agreement = useAgreement(id);
  const a = agreement.data;

  if (id === undefined || a === null) return <NotFound />;
  if (!a) {
    return (
      <Screen className="sc2" title={`Agreement ${id}`} meta="Public page. Anyone can read it.">
        {agreement.isError ? (
          <Unreachable what="The agreement is safe on the chain." onRetry={() => void agreement.refetch()} />
        ) : (
          <div className="lead">
            <div className="act">
              <Message title="Reading this agreement">
                <p className="say">The terms come first, then its customers.</p>
              </Message>
            </div>
          </div>
        )}
      </Screen>
    );
  }
  return <Public key={id} a={a} asked={period} />;
}

export function NotFound() {
  return (
    <Screen title="No such agreement">
      <div className="lead">
        <div className="act">
          <Message title="This link doesn’t open an agreement" small>
            <p className="say">Its number may be wrong. Every agreement is in the public register.</p>
            <Link className="btn" href="/#register">
              Open the register
            </Link>
          </Message>
        </div>
      </div>
    </Screen>
  );
}

/** The period that matters now: refunds still going out, then the open one, then the last result. */
function mainPeriod(a: Agreement): Period {
  const unfinished = a.periods.find((p) => p.closedAt > 0 && !p.finished);
  if (unfinished) return unfinished;
  return a.current.orders === 0 && a.previous ? a.previous : a.current;
}

function Public({ a, asked }: { a: Agreement; asked?: number }) {
  const [chosen, setChosen] = useState(asked);
  const { address } = useWallet();
  const nameOf = useNames();
  const period = a.periods.find((p) => p.number === chosen) ?? mainPeriod(a);
  const orders = useOrders(a.id, period.number);
  const closed = period.closedAt > 0;
  const finished = a.periods.filter((p) => p.finished);
  const answers = usePublicAnswers(finished.map((p) => p.allPaidInFull));

  const ordered = new Map(orders.data?.map((o) => [o.customer, o]));
  const shown: (LockedPayment & { id: Address })[] = (
    closed
      ? a.customers.flatMap(({ address }) => {
          const order = ordered.get(address);
          return order ? [{ address, reference: order.price, chip: "All locked" }] : [];
        })
      : a.customers.map((c) => ({
          address: c.address,
          reference: ordered.get(c.address)?.price ?? c.price,
          chip: ordered.has(c.address) ? "Price and order locked" : "Price locked, no order yet",
        }))
  ).map(({ address, reference, chip }) => {
    const { name, known } = nameOf(address);
    return { id: address, reference, chips: [chip], name, sub: known ? shortAddress(address) : undefined };
  });
  const supplier = nameOf(a.supplier).name;

  return (
    <Screen
      className="sc2"
      title={`${a.terms.product}, sold by ${supplier}`}
      meta={
        <>
          Public page of agreement {a.id}. Anyone can read it. {sampleName(a.supplier) && <SampleTag many />}
        </>
      }
    >
      {shown.length > 0 && (
        <Figure
          key={period.number}
          payments={shown.slice(0, 12)}
          closed={closed}
          label={`${shown.length} locked ${shown.length === 1 ? "payment" : "payments"}, all drawn the same size`}
        />
      )}
      {shown.length > 12 && <p className="small muted">And {shown.length - 12} more customers, all locked.</p>}

      <div className="lead">
        <div className="act">
          <Action a={a} period={period} answer={answers.data?.[period.allPaidInFull]} onClose={setChosen} />
          <MyLink a={a} address={address} />
        </div>
      </div>

      <dl className="terms">
        <Term name="Order size">
          {a.terms.minUnits.toLocaleString("en-US")} to {a.terms.maxUnits.toLocaleString("en-US")}{" "}
          {pluralUnit(a.terms.unit)}
        </Term>
        <Term name="Held share">{a.terms.heldPercent}%</Term>
        <Term name="Shortest period">{duration(a.terms.shortestPeriod)}</Term>
        <Term name="Ends">{day(new Date(a.terms.endsAt * 1000))}</Term>
        <Term name="Who can join">{a.terms.openToJoin ? "Open to join" : "Invite only"}</Term>
      </dl>

      <div className="grid2">
        <div>
          <h2 className="plain">Who can open what</h2>
          <WhoCanOpen references={a.customers.map((c) => c.price)} />
          <p className="small muted" style={{ marginTop: 12 }}>
            An agency’s inspector can open whatever that agency can, until a date the agency picks. Assize compares the
            prices inside this agreement. It can’t see sales made elsewhere, or in another agreement.
          </p>
        </div>
        {finished.length > 0 && (
          <div>
            <h2 className="plain">Past periods, paid in full?</h2>
            <ul className="past" style={{ marginTop: 12 }}>
              {[...finished].reverse().map((p) => {
                const answer = answers.data?.[p.allPaidInFull];
                return (
                  <li key={p.number}>
                    <button className="link" type="button" onClick={() => setChosen(p.number)}>
                      Period {p.number}
                    </button>
                    <span className={answer === undefined ? "answer none" : "answer"}>
                      {answer === undefined ? "Opening the answer" : answer ? "Yes" : "No"}
                    </span>
                  </li>
                );
              })}
            </ul>
            {period.number !== a.currentPeriod && (
              <button className="link small" type="button" onClick={() => setChosen(a.currentPeriod)}>
                Go to period {a.currentPeriod}, which is open now
              </button>
            )}
          </div>
        )}
      </div>
    </Screen>
  );
}

const Term = ({ name, children }: { name: string; children: React.ReactNode }) => (
  <div>
    <dt>{name}</dt>
    <dd>{children}</dd>
  </div>
);

function MyLink({ a, address }: { a: Agreement; address?: Address }) {
  if (address === a.supplier) {
    return (
      <p style={{ marginTop: 16 }}>
        <Link href={`/supply?id=${a.id}`}>You supply this. Open your page</Link>
      </p>
    );
  }
  if (a.customers.some((c) => c.address === address)) {
    return (
      <p style={{ marginTop: 16 }}>
        <Link href={`/buy?id=${a.id}`}>You buy here. Open your own page</Link>
      </p>
    );
  }
  return null;
}

type ActionProps = { a: Agreement; period: Period; answer?: boolean; onClose: (period: number) => void };

function Action({ a, period, answer, onClose }: ActionProps) {
  const now = useNow();
  const router = useRouter();
  const ready = useReady();
  const tx = useTransaction();
  const [doing, setDoing] = useState<"close" | "continue" | "join">();
  const here = `/agreement?id=${a.id}`;
  const member = a.customers.some((c) => c.address === ready.address);
  const ended = now > 0 && a.terms.endsAt <= now;

  const start = async (what: "close" | "continue" | "join") => {
    if (what === "join") {
      if (!ready.canSend(a.practice ? BNB.practice : BNB.small)) {
        return router.push(readyLink(here, a.practice ? "practice" : "pay"));
      }
    } else if (!ready.canSend(BNB.close(Math.min(period.orders - period.settled, REFUNDS_PER_TRANSACTION)))) {
      return router.push(readyLink(here, "close"));
    }
    setDoing(what);
    const id = BigInt(a.id);
    const done = await tx.run({
      call: () => ({
        address: ASSIZE,
        abi: assizeAbi,
        ...(what === "join"
          ? { functionName: "join", args: [id] }
          : {
              functionName: what === "close" ? "closePeriod" : "continueRefunds",
              args: [id, BigInt(period.number)],
            }),
      }),
    });
    if (done && what === "join") router.push(`/buy?id=${a.id}`);
    else if (done) onClose(period.number);
  };

  if (tx.active || (doing === "join" && tx.step === "done")) {
    return (
      <Message title={doing === "join" ? "Joining" : doing === "close" ? "Closing the period" : "Sending the next refunds"}>
        <TransactionSteps tx={tx} sealing="Sealing: nothing to seal this time" />
      </Message>
    );
  }
  // Someone else was faster: the page already shows their result, so say what happened above it.
  const beaten = tx.failure?.code === "AlreadyClosed" && (
    <p className="say">
      <b>Already closed.</b> Someone else closed this period first, so your transaction wasn’t sent. This is the result.
    </p>
  );

  if (period.closedAt > 0 && !period.finished) {
    return (
      <Message title="Some refunds are still queued">
        <p className="say">
          Period {period.number} is closed, and {period.settled} of {period.orders} customers are settled. Refunds go
          out {REFUNDS_PER_TRANSACTION} at a time. Anyone can send the next ones.
        </p>
        <button className="btn" type="button" onClick={() => void start("continue")}>
          Continue refunds
        </button>
        <Failed tx={tx} />
      </Message>
    );
  }
  if (period.finished) {
    return (
      <div className="message">
        {beaten}
        {answer === undefined ? (
          <Message title="Refunds are paid. The public answer is still being unlocked." small>
            <p className="say">The money has arrived. Only this yes or no is waiting.</p>
            <ExplorerLink hash={tx.hash} />
          </Message>
        ) : (
          <div className="verdict">
            <div>
              <h2 className="plain">Period {period.number} is closed. Refunds paid.</h2>
              <p className="say">
                Every customer was sent a locked amount, even if it was zero, so nobody outside can tell who was
                refunded.
              </p>
              <ExplorerLink hash={tx.hash} />
            </div>
            <div>
              <p className="say">All refunds paid in full:</p>
              <p className="answer-big">{answer ? "Yes" : "No"}</p>
            </div>
          </div>
        )}
      </div>
    );
  }

  const joinable = a.terms.openToJoin && !member && !ended && ready.address !== a.supplier;
  if (joinable) {
    return (
      <Message title="Join at the shared price">
        <p className="say">
          {isUnusedPractice(a, now)
            ? "Practice: a lower price has already been paid. Join, order, close the period, and see your refund arrive."
            : "Everyone who joins gets the same sealed price, and the promise of the lowest one."}
        </p>
        <p className="warnline">Anyone who joins can open the shared price.</p>
        <button className="btn" type="button" onClick={() => void start("join")}>
          Join this agreement
        </button>
        <Failed tx={tx} />
      </Message>
    );
  }
  if (period.orders === 0) {
    return (
      <Message title="No orders this period, nothing to close">
        <p className="say">{ended ? "This agreement has ended." : "The period stays open until someone orders."}</p>
      </Message>
    );
  }

  const few = period.orders < FEW_CUSTOMERS;
  const closesFrom = period.openedAt + a.terms.shortestPeriod;
  const young = !canClose(a, now);
  return (
    <Message title={young ? `Period ${period.number} is still running` : `Period ${period.number} can be closed`} small>
      {few && (
        <p className="say warnline">With this few customers, a refund could hint at whose price was lowest.</p>
      )}
      <p className="say">
        {inWords(period.orders)} {period.orders === 1 ? "customer has" : "customers have"} ordered
        {young
          ? `. Anyone can close it from ${closing(closesFrom, now)}.`
          : `, and the period has run its shortest time. Anyone can close it. The contract then finds the lowest price, sends every refund and pays the supplier the rest.`}
      </p>
      <button className="btn" type="button" disabled={young} onClick={() => void start("close")}>
        Close this period
      </button>
      {young && now > 0 && (
        <p className="small muted">The button works once the shortest period, {lower(duration(a.terms.shortestPeriod))}, has passed.</p>
      )}
      <Failed tx={tx} />
      {tx.failure?.code === "network" && <p className="small muted">{NETWORK_NAME} may be busy.</p>}
    </Message>
  );
}

function closing(at: number, now: number) {
  const date = new Date(at * 1000);
  return at - now < 86_400 ? clock(date) : day(date);
}

