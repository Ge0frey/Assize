"use client";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { parseEventLogs, zeroHash } from "viem";
import { Message, Screen } from "@/components/Screen";
import { Failed, TransactionSteps } from "@/components/Transaction";
import { assizeAbi } from "@/lib/abi";
import { ASSIZE } from "@/lib/config";
import { readPrice } from "@/lib/format";
import { readyLink } from "@/lib/page";
import { BNB, useReady } from "@/lib/ready";
import { useTransaction } from "@/lib/transaction";
import { useWallet } from "@/lib/wallet";

const inThreeMonths = () => new Date(Date.now() + 90 * 86_400_000).toISOString().slice(0, 10);
const PERIODS = [
  [30 * 86_400, "30 days"],
  [7 * 86_400, "7 days"],
  [86_400, "1 day"],
  [60, "1 minute, for practice"],
] as const;

/** Getting a wallet ready leaves this page, so what was typed waits in this tab. */
const DRAFT = "assize.draft";

type Field = "product" | "unit" | "band" | "date" | "price";

/** SC6: a supplier sets the public terms once. */
export function OpenAgreement() {
  const router = useRouter();
  const { address } = useWallet();
  const ready = useReady();
  const tx = useTransaction();
  const [form, setForm] = useState(() => ({
    product: "",
    unit: "unit",
    minUnits: "1",
    maxUnits: "99",
    held: 20,
    period: PERIODS[0][0] as number,
    ends: inThreeMonths(),
    open: false,
    price: "",
  }));
  const [error, setError] = useState<{ field: Field; text: string }>();
  useEffect(() => {
    const timer = setTimeout(() => {
      const saved = sessionStorage.getItem(DRAFT);
      if (!saved) return;
      sessionStorage.removeItem(DRAFT);
      setForm((form) => ({ ...form, ...(JSON.parse(saved) as Partial<typeof form>) }));
    }, 0);
    return () => clearTimeout(timer);
  }, []);
  const set = (change: Partial<typeof form>) => {
    setForm({ ...form, ...change });
    setError(undefined);
  };
  const wrong = (field: Field) => ({
    "aria-invalid": error?.field === field,
    "aria-describedby": error?.field === field ? "form-err" : undefined,
  });

  const submit = async () => {
    const product = form.product.trim();
    const unit = form.unit.trim();
    const minUnits = Number(form.minUnits);
    const maxUnits = Number(form.maxUnits);
    const endsAt = Math.floor(new Date(`${form.ends}T23:59:59`).getTime() / 1000);
    const cents = form.open ? readPrice(form.price) : 0;
    if (!product) return setError({ field: "product", text: "Name the product, so customers can find it." });
    if (!unit) return setError({ field: "unit", text: "Say what one unit is, such as tablet or case." });
    if (!(Number.isInteger(minUnits) && Number.isInteger(maxUnits) && minUnits >= 1 && maxUnits <= 65_535 && minUnits <= maxUnits)) {
      return setError({ field: "band", text: "Order sizes run from 1 to 65,535, smallest first." });
    }
    if (!(endsAt >= Date.now() / 1000 + form.period + 60)) {
      return setError({
        field: "date",
        text: "The agreement would end before its first period could close. Pick a later date or a shorter period.",
      });
    }
    if (cents === undefined) return setError({ field: "price", text: "Enter a price in dollars, such as 410 or 4.10." });
    if (!ready.canSend(BNB.small)) {
      sessionStorage.setItem(DRAFT, JSON.stringify(form));
      return router.push(readyLink("/open", "fees"));
    }

    const terms = {
      product,
      unit,
      minUnits,
      maxUnits,
      heldPercent: form.held,
      openToJoin: form.open,
      shortestPeriod: form.period,
      endsAt: BigInt(endsAt),
    };
    const receipt = await tx.run({
      seal: form.open ? [{ type: "euint32", value: BigInt(cents) }] : undefined,
      call: ({ references, proof }) => ({
        address: ASSIZE,
        abi: assizeAbi,
        functionName: "openAgreement",
        args: [terms, references[0] ?? zeroHash, proof],
      }),
    });
    if (!receipt) return;
    const [opened] = parseEventLogs({ abi: assizeAbi, eventName: "AgreementOpened", logs: receipt.logs });
    router.push(opened ? `/supply?id=${opened.args.id}` : "/agreements");
  };

  return (
    <Screen className="sc6" title="Open an agreement" meta="One transaction. You can invite customers as soon as it’s done.">
      <div className="lead two">
        <div className="act">
          {tx.active || tx.step === "done" ? (
            <Message title="Opening the agreement">
              <TransactionSteps
                tx={tx}
                sealing={form.open ? "Sealing the shared price" : "Sealing: nothing to seal this time"}
              />
            </Message>
          ) : (
            <Message title="What will you sell?" small>
              <form
                className="form"
                style={{ marginTop: 20 }}
                noValidate
                onSubmit={(event) => {
                  event.preventDefault();
                  void submit();
                }}
              >
                <div className="row2 full">
                  <div>
                    <label htmlFor="product">Product</label>
                    <input
                      id="product"
                      type="text"
                      maxLength={60}
                      value={form.product}
                      onChange={(event) => set({ product: event.target.value })}
                      {...wrong("product")}
                    />
                  </div>
                  <div>
                    <label htmlFor="unit">Sold by the</label>
                    <input
                      id="unit"
                      type="text"
                      maxLength={20}
                      value={form.unit}
                      onChange={(event) => set({ unit: event.target.value })}
                      {...wrong("unit")}
                    />
                  </div>
                </div>
                <div className="row2 full">
                  <div>
                    <label htmlFor="from">Smallest order</label>
                    <input
                      id="from"
                      type="number"
                      min={1}
                      value={form.minUnits}
                      onChange={(event) => set({ minUnits: event.target.value })}
                      {...wrong("band")}
                    />
                  </div>
                  <div>
                    <label htmlFor="to">Largest order</label>
                    <input
                      id="to"
                      type="number"
                      min={1}
                      value={form.maxUnits}
                      onChange={(event) => set({ maxUnits: event.target.value })}
                      {...wrong("band")}
                    />
                  </div>
                </div>
                <div className="full">
                  <label htmlFor="share">Share of every payment held until the period closes</label>
                  <div className="share">{form.held}%</div>
                  <input
                    id="share"
                    type="range"
                    min={5}
                    max={50}
                    value={form.held}
                    onChange={(event) => set({ held: Number(event.target.value) })}
                    aria-describedby="share-say"
                  />
                </div>
                <div className="row2 full">
                  <div>
                    <label htmlFor="short">Shortest period</label>
                    <select
                      id="short"
                      value={form.period}
                      onChange={(event) => set({ period: Number(event.target.value) })}
                    >
                      {PERIODS.map(([seconds, name]) => (
                        <option key={seconds} value={seconds}>
                          {name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="end">Ends on</label>
                    <input
                      id="end"
                      type="date"
                      value={form.ends}
                      onChange={(event) => set({ ends: event.target.value })}
                      {...wrong("date")}
                    />
                  </div>
                </div>
                <fieldset className="radio">
                  <legend>Who can join</legend>
                  <label className="check" style={{ marginRight: 20 }}>
                    <input type="radio" name="join" checked={!form.open} onChange={() => set({ open: false })} /> Invite
                    only
                  </label>
                  <label className="check">
                    <input type="radio" name="join" checked={form.open} onChange={() => set({ open: true })} /> Open to
                    join
                  </label>
                </fieldset>
                {form.open && (
                  <div className="full">
                    <label htmlFor="shared-price">Shared price, in test dollars</label>
                    <input
                      id="shared-price"
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={form.price}
                      onChange={(event) => set({ price: event.target.value })}
                      {...wrong("price")}
                    />
                    <p className="small muted" style={{ marginTop: 6 }}>
                      Sealed. Anyone who joins can open it.
                    </p>
                  </div>
                )}
                <p className="err" id="form-err" role="alert" hidden={!error}>
                  {error?.text}
                </p>
                <button className="btn" type="submit">
                  {address ? "Open the agreement" : "Get ready, then open it"}
                </button>
                <Failed tx={tx} />
              </form>
            </Message>
          )}
        </div>
        <div>
          <div className="fig" role="img" aria-label={`A payment with its top ${form.held}% held back`}>
            <div
              className="blk"
              data-cut="0"
              style={{ "--w": 1, "--h": 1, "--cut": 0, "--held": form.held / 100 } as React.CSSProperties}
            >
              <div className="blk-stack">
                <div className="blk-slab" />
                <div className="blk-held">
                  <span>{form.held}% held</span>
                </div>
                <div className="blk-body">
                  <small>
                    <b>Paid to you at once</b>
                  </small>
                </div>
              </div>
            </div>
          </div>
          <p id="share-say" style={{ marginTop: 16, maxWidth: 320 }}>
            A refund can take a price down by up to {form.held}%, and no further. Refunds are capped at the held share.
          </p>
        </div>
      </div>
    </Screen>
  );
}
