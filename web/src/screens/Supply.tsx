"use client";
import Link from "next/link";
import { useState } from "react";
import { isAddress, isAddressEqual, type Address } from "viem";
import { CopyLink } from "@/components/CopyLink";
import { Unreachable } from "@/components/Network";
import { Figure, type LockedPayment, type OpenPayment } from "@/components/Payment";
import { Message, Screen } from "@/components/Screen";
import { Sealed } from "@/components/Sealed";
import { Chip, SampleTag } from "@/components/Text";
import { ExplorerLink, Failed, TransactionSteps } from "@/components/Transaction";
import { assizeAbi } from "@/lib/abi";
import { isSealed, useAgreement, useOrders, type Agreement, type Customer, type Order } from "@/lib/agreements";
import { ASSIZE } from "@/lib/config";
import { dollars, lower, payment, pluralUnit, price as asPrice, readPrice, shortAddress } from "@/lib/format";
import { saveLabel, useNames } from "@/lib/labels";
import { usePageParams } from "@/lib/page";
import { sampleName } from "@/lib/samples";
import { answerOf, moneyOf, numberOf, useOpened, useUnlock } from "@/lib/sealed";
import { useTransaction } from "@/lib/transaction";
import { NotFound } from "./AgreementPage";
import { useWallet } from "@/lib/wallet";

/** SC7: the supplier invites customers, sets their prices, and sees what was ordered. */
export function Supply() {
  const { id } = usePageParams();
  const agreement = useAgreement(id);
  const { address, finding } = useWallet();
  const a = agreement.data;

  if (id === undefined || a === null) return <NotFound />;
  if (a && address === a.supplier) return <Mine key={id} a={a} />;
  return (
    <Screen className="sc7" title={a ? `Supply: ${lower(a.terms.product)}` : `Agreement ${id}`}>
      <div className="lead">
        <div className="act">
          {agreement.isError && !a ? (
            <Unreachable what="Your agreement is safe on the chain." onRetry={() => void agreement.refetch()} />
          ) : !a || finding ? (
            <Message title="Reading this agreement">
              <p className="say">Your customers come first, then their amounts.</p>
            </Message>
          ) : (
            <Message title="Only the supplier can open this page">
              <p className="say">
                {address
                  ? "This wallet didn’t open the agreement. You can still read its public page."
                  : "Connect the wallet that opened the agreement."}
              </p>
              <Link className="btn" href={address ? `/agreement?id=${id}` : `/ready?need=fees&next=${encodeURIComponent(`/supply?id=${id}`)}`}>
                {address ? "Open the public page" : "Connect your wallet"}
              </Link>
            </Message>
          )}
        </div>
      </div>
    </Screen>
  );
}

function Mine({ a }: { a: Agreement }) {
  const nameOf = useNames();
  const orders = useOrders(a.id, a.currentPeriod);
  const { unlocked, signing, declined, unlock } = useUnlock();
  const byCustomer = new Map(orders.data?.map((o) => [o.customer, o]));
  const { opened, opening, failed, retry } = useOpened(
    [
      ...a.customers.flatMap((c) => [c.price, c.promised]),
      ...(orders.data ?? []).flatMap((o) => [o.price, o.units, o.held]),
    ],
    unlocked,
  );

  const rows = a.customers.map((customer) => {
    const order = byCustomer.get(customer.address);
    const cents = numberOf(opened, order?.price ?? customer.price);
    const units = numberOf(opened, order?.units);
    return { customer, order, cents, units, held: moneyOf(opened, order?.held), ...nameOf(customer.address) };
  });
  const paid = rows.reduce((sum, r) => sum + (r.cents && r.units ? payment(r.cents, r.units) : 0n), 0n);
  const held = rows.reduce((sum, r) => sum + (r.held ?? 0n), 0n);
  const highest = Math.max(1, ...rows.map((r) => (r.units ? (r.cents ?? 0) : 0)));
  const bought = rows.filter((r) => r.order);
  const widest = Math.max(a.terms.minUnits, ...rows.map((r) => r.units ?? 0));
  const allOpen = bought.every((r) => r.cents !== undefined && r.units !== undefined);
  const payments = bought.map((r): (LockedPayment | OpenPayment) & { id: string } =>
    allOpen
      ? {
          id: r.customer.address,
          name: r.name,
          cents: r.cents!,
          units: r.units!,
          width: r.units! || Math.ceil(widest / 5),
          unpaid: r.units === 0,
          caption: r.units === 0 ? "Not paid" : undefined,
          heldPercent: a.terms.heldPercent,
          height: Math.min(1, r.cents! / highest),
          opening: r.order!.price,
        }
      : { id: r.customer.address, name: r.name, reference: r.order!.price },
  );
  const period = a.current;

  return (
    <Screen
      className="sc7"
      title={`Supply: ${lower(a.terms.product)}`}
      meta={
        <>
          Agreement {a.id}, period {a.currentPeriod}, {a.terms.minUnits.toLocaleString("en-US")} to{" "}
          {a.terms.maxUnits.toLocaleString("en-US")} {pluralUnit(a.terms.unit)}, {a.terms.heldPercent}% held back{" "}
          {sampleName(a.supplier) && <SampleTag />} <Link href={`/agreement?id=${a.id}`}>Public page</Link>
        </>
      }
    >
      {payments.length > 0 && (
        <Figure
          key={allOpen ? "open" : "locked"}
          payments={payments}
          label="Every payment this period, drawn to scale. The amounts are in the table below."
        />
      )}
      <div className={rows.length > 0 ? "split" : undefined}>
        {rows.length > 0 && (
          <div>
            <table className="cust">
              <thead>
                <tr>
                  <th scope="col">Customer</th>
                  <th scope="col" className="num">
                    Price
                  </th>
                  <th scope="col">Promised the lowest</th>
                  <th scope="col" className="num">
                    Units
                  </th>
                  <th scope="col" className="num">
                    Held
                  </th>
                  <th scope="col">
                    <span className="sr">Actions</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <Row key={r.customer.address} a={a} {...r} promised={answerOf(opened, r.customer.promised)} />
                ))}
              </tbody>
            </table>
            {!unlocked || failed ? (
              <div className="pair" style={{ marginTop: 16 }}>
                <button className="btn" type="button" onClick={failed ? retry : unlock} disabled={signing}>
                  {signing ? "Sign in your wallet" : failed ? "Try opening them again" : "Unlock with one signature"}
                </button>
                <p className="muted" style={{ maxWidth: "36ch" }}>
                  {declined
                    ? "You didn’t sign, so the amounts stay locked."
                    : failed
                      ? "Zama’s network isn’t responding."
                      : "Opens every price and order you’re the supplier of, until you close this tab."}
                </p>
              </div>
            ) : (
              <p className="small muted" style={{ marginTop: 8 }} aria-live="polite">
                {opening
                  ? "Opening your sealed values"
                  : bought.length === 0
                    ? "Nobody has ordered in this period yet."
                    : `${dollars(held)} is held in the contract this period. ${dollars(paid - held)} has already reached you.`}
                {period.orders > 0 && !opening && " When the period closes, you get what’s left of the held share."}
              </p>
            )}
          </div>
        )}
        <div className="lead">
          <Invite a={a} />
        </div>
      </div>
    </Screen>
  );
}

type RowProps = {
  a: Agreement;
  customer: Customer;
  order?: Order;
  cents?: number;
  units?: number;
  held?: bigint;
  promised?: boolean;
  name: string;
  known: boolean;
};

function Row({ a, customer, order, cents, units, held, promised, name, known }: RowProps) {
  const [changing, setChanging] = useState(false);
  const cell = (label: string, reference: `0x${string}` | undefined, value: string | undefined, num = true) =>
    !isSealed(reference) ? (
      <td className={num ? "num" : undefined} data-label={label}>
        –
      </td>
    ) : value === undefined ? (
      <Sealed as="td" className={num ? "num" : undefined} data-label={label} reference={reference}>
        <Chip>Locked</Chip>
      </Sealed>
    ) : (
      <td className={num ? "num" : undefined} data-label={label}>
        {value}
      </td>
    );
  return (
    <>
      <tr>
        <td>
          <b>{name}</b>
          <small>
            {known && shortAddress(customer.address)}
            {customer.joined && " Joined"}
          </small>
        </td>
        {cell("Price", order?.price ?? customer.price, cents === undefined ? undefined : asPrice(cents))}
        {cell(
          "Promised the lowest",
          customer.promised,
          promised === undefined ? undefined : promised ? "Yes" : "No",
          false,
        )}
        {cell(
          "Units",
          order?.units,
          units === undefined ? undefined : units === 0 ? "Not paid" : units.toLocaleString("en-US"),
        )}
        {cell("Held", order?.held, held === undefined ? undefined : dollars(held))}
        <td>
          <button className="link" type="button" aria-expanded={changing} onClick={() => setChanging(!changing)}>
            {changing ? "Cancel" : "Change price"}
          </button>
        </td>
      </tr>
      {changing && (
        <tr>
          <td colSpan={6}>
            <ChangePrice a={a} customer={customer.address} name={name} ordered={!!order} />
          </td>
        </tr>
      )}
    </>
  );
}

type ChangeProps = { a: Agreement; customer: Address; name: string; ordered: boolean };

function ChangePrice({ a, customer, name, ordered }: ChangeProps) {
  const tx = useTransaction();
  const [text, setText] = useState("");
  const [wrong, setWrong] = useState(false);
  const field = `price-${customer}`;
  const starts = ordered
    ? `Starts in period ${a.currentPeriod + 1}, because ${name} has already ordered.`
    : "Starts with their next order.";

  if (tx.active) return <TransactionSteps tx={tx} sealing="Sealing the new price" />;
  if (tx.step === "done") {
    return (
      <p role="status">
        <b>The new price is sealed.</b> {starts}
      </p>
    );
  }
  return (
    <form
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const cents = readPrice(text);
        setWrong(cents === undefined);
        if (cents === undefined) return;
        void tx.run({
          seal: [{ type: "euint32", value: BigInt(cents) }],
          call: ({ references, proof }) => ({
            address: ASSIZE,
            abi: assizeAbi,
            functionName: "changePrice",
            args: [BigInt(a.id), customer, references[0], proof],
          }),
        });
      }}
    >
      <div className="change">
        <div>
          <label htmlFor={field}>New price, in test dollars</label>
          <input
            id={field}
            type="text"
            inputMode="decimal"
            autoComplete="off"
            value={text}
            onChange={(event) => setText(event.target.value)}
            aria-invalid={wrong}
            aria-describedby={`${field}-say`}
          />
        </div>
        <button className="btn slim" type="submit">
          Seal price
        </button>
      </div>
      <p className={wrong ? "err small" : "small muted"} id={`${field}-say`} style={{ marginTop: 6 }}>
        {wrong ? "Enter a price in dollars, such as 410 or 4.10." : starts}
      </p>
      <Failed tx={tx} />
    </form>
  );
}

function Invite({ a }: { a: Agreement }) {
  const nameOf = useNames();
  const { address: me } = useWallet();
  const tx = useTransaction();
  const empty = { address: "", label: "", price: "", promised: true };
  const [form, setForm] = useState(empty);
  const [error, setError] = useState<{ field: "address" | "price"; text: string }>();
  const set = (change: Partial<typeof form>) => {
    setForm({ ...form, ...change });
    setError(undefined);
  };
  const address = form.address.trim();
  const who = form.label.trim() || (isAddress(address) ? nameOf(address).name : "Your customer");

  const submit = async () => {
    if (!isAddress(address)) {
      return setError({ field: "address", text: "That isn’t a wallet address. It starts with 0x and has 42 characters." });
    }
    if (me && isAddressEqual(address, me)) {
      return setError({ field: "address", text: "That’s your own wallet. Invite someone else’s." });
    }
    if (a.customers.some((c) => isAddressEqual(c.address, address))) {
      return setError({ field: "address", text: "That address is already a customer in this agreement." });
    }
    const cents = readPrice(form.price);
    if (cents === undefined) {
      return setError({ field: "price", text: "Enter a price in dollars, such as 410 or 4.10." });
    }
    const done = await tx.run({
      seal: [
        { type: "euint32", value: BigInt(cents) },
        { type: "ebool", value: form.promised },
      ],
      call: ({ references, proof }) => ({
        address: ASSIZE,
        abi: assizeAbi,
        functionName: "invite",
        args: [BigInt(a.id), address, references[0], references[1], proof],
      }),
    });
    if (done && form.label.trim()) saveLabel(address, form.label.trim());
  };

  if (tx.active) {
    return (
      <div className="act">
        <Message title={`Inviting ${who}`}>
          <TransactionSteps tx={tx} sealing="Sealing the price" />
        </Message>
      </div>
    );
  }
  if (tx.step === "done") {
    return (
      <div className="act">
        <Message title={`${who} can now order`}>
          <p>Send them this link. It opens the agreement, not the price.</p>
          <div className="pair">
            <CopyLink path={`/buy?id=${a.id}`}>Copy the invitation link</CopyLink>
            <ExplorerLink hash={tx.hash} />
            <button
              className="link"
              type="button"
              onClick={() => {
                setForm(empty);
                tx.reset();
              }}
            >
              Invite another customer
            </button>
          </div>
        </Message>
      </div>
    );
  }
  return (
    <div className="act">
      <Message title={a.customers.length === 0 ? "Invite your first customer" : "Invite a customer"}>
        {a.customers.length === 0 && <p>Nobody can order until you’ve set a price for them.</p>}
        <form
          className="form"
          style={{ marginTop: 20 }}
          noValidate
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="full">
            <label htmlFor="inv-addr">Wallet address</label>
            <input
              id="inv-addr"
              type="text"
              autoComplete="off"
              spellCheck={false}
              value={form.address}
              onChange={(event) => set({ address: event.target.value })}
              aria-invalid={error?.field === "address"}
              aria-describedby="inv-err"
            />
          </div>
          <div className="row2 full">
            <div>
              <label htmlFor="inv-price">Price, in test dollars</label>
              <input
                id="inv-price"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                value={form.price}
                onChange={(event) => set({ price: event.target.value })}
                aria-invalid={error?.field === "price"}
                aria-describedby="inv-err"
              />
            </div>
            <div>
              <label htmlFor="inv-label">Name, kept in this browser</label>
              <input
                id="inv-label"
                type="text"
                autoComplete="off"
                maxLength={40}
                value={form.label}
                onChange={(event) => set({ label: event.target.value })}
              />
            </div>
          </div>
          <p className="err" id="inv-err" role="alert" hidden={!error}>
            {error?.text}
          </p>
          <label className="check">
            <input
              type="checkbox"
              checked={form.promised}
              onChange={(event) => set({ promised: event.target.checked })}
            />{" "}
            <span>Promise this customer the lowest price</span>
          </label>
          <p className="small muted">
            The price and the promise are sealed before they leave this browser. Only you and this customer can open
            them.
          </p>
          <button className="btn" type="submit">
            Invite customer
          </button>
          <Failed tx={tx} />
        </form>
      </Message>
    </div>
  );
}
