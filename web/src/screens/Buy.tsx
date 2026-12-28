"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";

import { InviteInspector } from "@/components/InviteInspector";
import { Unreachable } from "@/components/Network";
import { Figure, type LockedPayment, type OpenPayment } from "@/components/Payment";
import { orderCells, outcomeOf, Outside, Record } from "@/components/Record";
import { Message, Screen } from "@/components/Screen";
import { Sealed } from "@/components/Sealed";
import { Chip, SampleTag, Tight } from "@/components/Text";
import { ExplorerLink, Failed, TransactionSteps, useSlow } from "@/components/Transaction";
import { assizeAbi } from "@/lib/abi";
import { isSealed, useAgreement, useMyOrders, type Agreement, type Customer } from "@/lib/agreements";
import { ASSIZE } from "@/lib/config";
import { dollars, heldShare, lower, payment, pluralUnit } from "@/lib/format";
import { useNames } from "@/lib/labels";
import { readyLink, useNow, usePageParams } from "@/lib/page";
import { useReady } from "@/lib/ready";
import { sampleName } from "@/lib/samples";
import { answerOf, moneyOf, numberOf, unsigned, useOpened, useUnlock } from "@/lib/sealed";
import { useTransaction } from "@/lib/transaction";
import { NotFound } from "./AgreementPage";
import { useWallet } from "@/lib/wallet";

/** SC5: one customer's own page. Its price, its order and its refund, opened by its own signature. */
export function Buy() {
  const { id, period } = usePageParams();
  const agreement = useAgreement(id);
  const { address, finding } = useWallet();
  const a = agreement.data;

  if (id === undefined || a === null) return <NotFound />;
  const me = a?.customers.find((c) => c.address === address);
  if (a && me) return <MyPage key={`${id}${me.address}`} a={a} me={me} asked={period} />;

  return (
    <Screen className="sc5" title={a ? `Buy: ${lower(a.terms.product)}` : `Agreement ${id}`}>
      <div className="lead">
        <div className="act">
          {agreement.isError && !a ? (
            <Unreachable what="Your order is safe on the chain." onRetry={() => void agreement.refetch()} />
          ) : !a || finding ? (
            <Message title="Finding your record">
              <p className="say">Reading this agreement and your place in it.</p>
            </Message>
          ) : !address ? (
            <Message title="Connect the wallet you buy with">
              <p className="say">Your price and your orders open only for the wallet they belong to.</p>
              <Link className="btn" href={readyLink(`/buy?id=${id}`)}>
                Get ready
              </Link>
            </Message>
          ) : (
            <NotACustomer a={a} />
          )}
        </div>
      </div>
    </Screen>
  );
}

function NotACustomer({ a }: { a: Agreement }) {
  const supplier = useNames()(a.supplier).name;
  return (
    <Message title="You’re not in this agreement">
      <p className="say">
        {a.terms.openToJoin
          ? "It’s open, so you can join at its shared price."
          : `It’s invite only, so ${supplier} has to add your wallet. You can still read the public page.`}
      </p>
      <Link className="btn" href={`/agreement?id=${a.id}`}>
        {a.terms.openToJoin ? "Look at it, and join" : "Open the public page"}
      </Link>
    </Message>
  );
}

function MyPage({ a, me, asked }: { a: Agreement; me: Customer; asked?: number }) {
  const supplier = useNames()(a.supplier).name;
  const orders = useMyOrders(a, me.address);
  const { unlocked, checking, signing, declined, unlock } = useUnlock();
  const [chosen, setChosen] = useState(asked);
  const [adding, setAdding] = useState(false);
  const now = useNow();
  const tx = useTransaction();
  const [units, setUnits] = useState<string>();

  // Stay on the latest period with an order in it, so its result appears here by itself.
  const latest = orders.data && Math.max(0, ...orders.data.keys());
  const number = chosen ?? (latest || a.currentPeriod);
  const period = a.periods.find((p) => p.number === number) ?? a.current;
  const order = orders.data?.get(period.number);
  const settled = isSealed(order?.refund);
  const open = period.closedAt === 0;

  const price = order?.price ?? me.price;
  const { opened, opening, failed, retry } = useOpened(
    [price, me.promised, order?.units, order?.held, order?.lastPaid, order?.refund, order?.refundedInFull],
    unlocked,
  );
  const slow = useSlow(opening, 30_000);
  const v = {
    cents: numberOf(opened, price),
    promised: answerOf(opened, me.promised),
    units: numberOf(opened, order?.units),
    held: moneyOf(opened, order?.held),
    lastPaid: answerOf(opened, order?.lastPaid),
    refund: moneyOf(opened, order?.refund),
    inFull: answerOf(opened, order?.refundedInFull),
  };
  const outcome = settled ? outcomeOf(v) : undefined;
  const locked =
    v.cents === undefined || v.promised === undefined || (!!order && v.lastPaid === undefined) || (settled && !outcome);

  const words = { one: a.terms.unit, many: pluralUnit(a.terms.unit) };
  const { minUnits, maxUnits, heldPercent } = a.terms;
  const suggested = String(Math.min(maxUnits, Math.max(minUnits, 10)));
  const text = units ?? suggested;
  const amount = /^\d{1,5}$/.test(text) ? Number(text) : NaN;
  const inBand = amount >= minUnits && amount <= maxUnits;
  const ordering = open && !locked && (!order || adding) && a.terms.endsAt > now;

  return (
    <Screen
      className="sc5"
      title={`${order ? "Your order" : "Buy"}: ${lower(a.terms.product)} from ${supplier}`}
      meta={
        <>
          Agreement {a.id}, period {period.number}, {minUnits.toLocaleString("en-US")} to{" "}
          {maxUnits.toLocaleString("en-US")} {words.many}, {heldPercent}% held back{" "}
          {sampleName(a.supplier) && <SampleTag />}
        </>
      }
    >
      <div className="lead two">
        <div className="act">
          {settled && (locked || outcome?.kind === "refunded" || outcome?.kind === "owed") && (
            <Slab
              key={outcome ? "open" : "locked"}
              reference={order!.refund}
              amount={outcome && "back" in outcome ? outcome.back : undefined}
            />
          )}
          {message()}
        </div>
        <div>
          <Figure key={locked ? "locked" : "open"} {...figure()} />
          {ordering && (
            <p className="edge">
              <span>1 {words.one}</span>
              <span>
                {maxUnits.toLocaleString("en-US")} {words.many}
              </span>
            </p>
          )}
        </div>
      </div>

      <Record cells={orderCells({ ...me, ...order, price, settled }, v, words)} />
      {!locked && (
        <Outside
          references={[price, me.promised, order?.units, order?.held, order?.refund, order?.refundedInFull]}
        />
      )}
      <Periods a={a} shown={period.number} ordered={[...(orders.data?.keys() ?? [])]} onChoose={setChosen} />
      <InviteInspector agency={me.address} />
    </Screen>
  );

  /** What this customer's payment looks like now, drawn against the largest order the agreement allows. */
  function figure() {
    if (locked) {
      const payments: (LockedPayment & { id: string })[] = [{ id: "me", name: "", reference: price, width: 99 }];
      return { payments, closed: settled, label: "Your payment, locked" };
    }
    const cents = v.cents!;
    if (order && !ordering && v.units === 0) {
      // The contract keeps no size for an order it couldn't collect, so the outline is empty and full width.
      const unpaid: OpenPayment & { id: string } = {
        id: "me",
        name: "",
        cents,
        units: 0,
        heldPercent,
        width: 99,
        unpaid: true,
        caption: `a ${words.one}. Nothing was paid`,
        opening: price,
      };
      return { payments: [unpaid], closed: false, label: "An empty outline: nothing was paid" };
    }
    const drawn = ordering ? (inBand ? amount : minUnits) : v.units || minUnits;
    const total = payment(cents, drawn);
    const held = heldShare(total, heldPercent);
    const result = outcome && outcome.kind !== "unpaid";
    const share = Math.max(4, (drawn / maxUnits) * 99);
    const payments: (OpenPayment & { id: string })[] = [
      {
        id: "me",
        name: "",
        cents,
        units: drawn,
        heldPercent,
        width: result ? 99 : share,
        refund: outcome?.kind === "refunded" ? outcome.back : 0n,
        short: outcome?.kind === "owed",
        slab:
          outcome?.kind === "refunded"
            ? `${dollars(outcome.each)} too much on each ${words.one}`
            : "The whole held share",
        held:
          outcome?.kind === "refunded"
            ? `${dollars(outcome.lowest)}, the lowest price`
            : `${dollars(held)} ${result ? "held, now released" : "held back"}`,
        caption: `a ${words.one}, ${drawn.toLocaleString("en-US")} ${drawn === 1 ? words.one : words.many}, ${dollars(total)}`,
        opening: price,
      },
    ];
    const label =
      outcome?.kind === "refunded"
        ? `${dollars(outcome.back)} taken off the top of your ${dollars(total)} payment`
        : `Your payment, as tall as the price and as wide as the number of ${words.many}`;
    return { payments, closed: !!result, label };
  }

  function message() {
    if (checking || orders.isPending) {
      return (
        <Message title="Finding your record">
          <p className="say">Reading this agreement and your place in it.</p>
        </Message>
      );
    }
    if (failed && locked) {
      return (
        <Message title="Zama’s network isn’t responding" small>
          <p className="say">Your values are safe, and still locked. Nothing about your money depends on this.</p>
          <button className="btn" type="button" onClick={retry}>
            Try again
          </button>
        </Message>
      );
    }
    if (opening || signing) {
      return (
        <Message title={signing ? "Sign in your wallet" : "Opening your sealed values"}>
          <p className="say">
            {signing
              ? "The signature is free. It lets this tab open the values that belong to you."
              : slow
                ? "Still working. You can leave this page and come back."
                : "This usually takes a few seconds."}
          </p>
        </Message>
      );
    }
    if (locked) {
      return (
        <Message
          title={settled ? `Period ${period.number} closed. Your result is locked.` : "Your price is locked"}
          small={settled}
        >
          <p className="say">
            {settled
              ? "If your supplier sold for less, the refund is already in your wallet. You didn’t have to claim it, and nobody outside can tell."
              : `${supplier} set it for you. Sign once to open it, and everything else that’s yours opens too, until you close this tab.`}
          </p>
          <button className="btn" type="button" onClick={unlock}>
            Unlock with one signature
          </button>
          {declined && <p className="err">{unsigned(declined, "your values")}</p>}
        </Message>
      );
    }
    if (tx.active) {
      return (
        <Message title="Paying for your order" small>
          <TransactionSteps tx={tx} sealing="Sealing your order size" />
        </Message>
      );
    }
    if (outcome) return result();
    if (order && !open) {
      return (
        <Message title="Your refund is queued" small>
          <p className="say">
            Period {period.number} is closed. Refunds go out a few at a time, and anyone can send the next ones.
          </p>
          <Link className="btn" href={`/agreement?id=${a.id}`}>
            Open the public page
          </Link>
        </Message>
      );
    }
    if (order && !adding) return v.lastPaid ? paid() : notPaid();
    if (a.terms.endsAt <= now) {
      return (
        <Message title="This agreement has ended">
          <p className="say">It no longer takes orders. Your past periods are listed below.</p>
        </Message>
      );
    }
    return (
      <OrderForm
        a={a}
        cents={v.cents!}
        priceSeen={price}
        supplier={supplier}
        text={text}
        amount={amount}
        inBand={inBand}
        onType={setUnits}
        onPaid={() => {
          setAdding(false);
          setChosen(a.currentPeriod);
        }}
        tx={tx}
        words={words}
      />
    );
  }

  function paid() {
    return (
      <Message title="Order paid">
        <p className="say">
          Your price and your order stay sealed. When the period closes, the held share goes to {supplier}, less any
          refund you’re due.
        </p>
        <div className="pair">
          <Link className="btn" href={`/agreement?id=${a.id}`}>
            Open the public page
          </Link>
          <button className="link" type="button" onClick={() => setAdding(true)}>
            Order more
          </button>
          <ExplorerLink hash={tx.hash} />
        </div>
      </Message>
    );
  }

  function notPaid() {
    return (
      <Message title="Not paid: not enough test dollars" small error>
        <p className="say">
          No money moved, and this order doesn’t count toward the lowest price. Only you and {supplier} can read this.
          To everyone else it looks like any other order.
        </p>
        <div className="pair">
          <Link className="btn" href={readyLink(`/buy?id=${a.id}`)}>
            Get test dollars
          </Link>
          <button className="btn quiet" type="button" onClick={() => setAdding(true)}>
            Change the order
          </button>
        </div>
      </Message>
    );
  }

  function result() {
    const next = period.number !== a.currentPeriod && a.terms.endsAt > now && (
      <button className="link" type="button" onClick={() => setChosen(a.currentPeriod)}>
        Go to period {a.currentPeriod}
      </button>
    );
    const outsideLink = (
      <Link className="btn" href={`/agreement?id=${a.id}&period=${period.number}`}>
        See what the public sees
      </Link>
    );
    switch (outcome!.kind) {
      case "refunded":
        return (
          <Message title={<Tight>Your supplier sold for less. You’ve been refunded.</Tight>} small>
            <p className="say">
              <b>{dollars(outcome!.back)}</b> is back in your wallet: {dollars(outcome!.each)} for each of{" "}
              {v.units!.toLocaleString("en-US")} {v.units === 1 ? words.one : words.many}.{" "}
              <span className="ok">Refunded in full.</span>
            </p>
            <p>
              So the lowest price anyone paid was {dollars(outcome!.lowest)}. Your refund doesn’t say who paid it.
            </p>
            <div className="pair">
              {outsideLink}
              {next}
            </div>
          </Message>
        );
      case "owed":
        return (
          <Message title={<Tight>Your supplier sold for less. You are still owed.</Tight>} small>
            <p className="say">
              <b>{dollars(outcome!.back)}</b> is back in your wallet.{" "}
              <span className="warnline">Refunded, but not in full.</span>
            </p>
            <p>
              That was the whole held share. The lowest price is lower than it could cover, and the contract doesn’t
              reveal by how much. Take this record to your supplier or to your inspector.
            </p>
            <div className="pair">
              {outsideLink}
              {next}
            </div>
          </Message>
        );
      default:
        return (
          <Message
            title={
              outcome!.kind === "lowest"
                ? "You already had the lowest price"
                : outcome!.kind === "unpromised"
                  ? "This order wasn’t promised the lowest price"
                  : "Nothing was paid, so nothing is due"
            }
            small
          >
            <p className="say">
              Period {period.number} closed and no refund was due. From outside, your record looks the same as everyone
              else’s.
            </p>
            <div className="pair">
              {outsideLink}
              {next}
            </div>
          </Message>
        );
    }
  }
}

function Slab({ reference, amount }: { reference: `0x${string}`; amount?: bigint }) {
  return amount === undefined ? (
    <Sealed className="got is-locked" reference={reference}>
      <Chip>Your result, locked</Chip>
    </Sealed>
  ) : (
    <Sealed className="got is-opening" reference={reference}>
      <b>
        <Tight>{dollars(amount)}</Tight>
      </b>
    </Sealed>
  );
}

type OrderFormProps = {
  a: Agreement;
  cents: number;
  priceSeen: `0x${string}`;
  supplier: string;
  text: string;
  amount: number;
  inBand: boolean;
  onType: (text: string) => void;
  onPaid: () => void;
  tx: ReturnType<typeof useTransaction>;
  words: { one: string; many: string };
};

function OrderForm(p: OrderFormProps) {
  const { a, words, tx } = p;
  const router = useRouter();
  const ready = useReady();
  const total = p.inBand ? payment(p.cents, p.amount) : undefined;
  const held = total && heldShare(total, a.terms.heldPercent);
  const band = `${a.terms.minUnits.toLocaleString("en-US")} to ${a.terms.maxUnits.toLocaleString("en-US")}`;

  const order = async () => {
    if (!ready.canPay) return router.push(readyLink(`/buy?id=${a.id}`));
    const paid = await tx.run({
      seal: [{ type: "euint16", value: BigInt(p.amount) }],
      // The reference of the price on screen goes along, so a price changed in the meantime can't be charged.
      call: ({ references, proof }) => ({
        address: ASSIZE,
        abi: assizeAbi,
        functionName: "order",
        args: [BigInt(a.id), p.priceSeen, references[0], proof],
      }),
    });
    if (paid) p.onPaid();
  };

  return (
    <Message title={`How many ${words.many}?`} small>
      <form
        onSubmit={(event) => {
          event.preventDefault();
          void order();
        }}
        noValidate
      >
        <div className="units">
          <div>
            <label htmlFor="units">
              {words.many.charAt(0).toUpperCase() + words.many.slice(1)}, from {band}
            </label>
            <input
              id="units"
              type="number"
              inputMode="numeric"
              min={a.terms.minUnits}
              max={a.terms.maxUnits}
              value={p.text}
              onChange={(event) => p.onType(event.target.value)}
              aria-invalid={!p.inBand}
              aria-describedby="units-err split"
            />
          </div>
          <p>
            <span className="small muted">You pay exactly</span>
            <span className="total" aria-live="polite">
              {total === undefined ? "–" : <Tight>{dollars(total)}</Tight>}
            </span>
          </p>
        </div>
        <p className="err" id="units-err" hidden={p.inBand}>
          This agreement covers {band} {words.many}.
        </p>
        <p className="muted" id="split">
          {total !== undefined && held !== undefined
            ? `${dollars(total - held)} goes to ${p.supplier} now. ${dollars(held)} is held until the period closes. All of it is test money.`
            : ""}
        </p>
        <button className="btn" type="submit" disabled={!p.inBand}>
          {total === undefined ? "Order and pay" : `Order and pay ${dollars(total)}`}
        </button>
        <Failed tx={tx} />
      </form>
    </Message>
  );
}

type PeriodsProps = { a: Agreement; shown: number; ordered: number[]; onChoose: (period: number) => void };

function Periods({ a, shown, ordered, onChoose }: PeriodsProps) {
  const others = [...new Set([...ordered, a.currentPeriod])].filter((n) => n !== shown).sort((x, y) => y - x);
  if (others.length === 0) return null;
  return (
    <p className="pair">
      <span className="muted">Your other periods:</span>
      {others.map((n) => (
        <button className="link" type="button" key={n} onClick={() => onChoose(n)}>
          Period {n}
          {n === a.currentPeriod && ", open now"}
        </button>
      ))}
    </p>
  );
}

