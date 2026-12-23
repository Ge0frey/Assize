"use client";
import Link from "next/link";
import { useState } from "react";
import { Figure, type LockedPayment, type OpenPayment } from "@/components/Payment";
import { fieldStyle, Sealed, sealedStyle } from "@/components/Sealed";
import { Tight } from "@/components/Text";
import { WhoCanOpen } from "@/components/WhoCanOpen";
import { EXAMPLE, EXAMPLE_REFERENCES } from "@/lib/example";
import { centsToMoney, dollars, heldShare, payment } from "@/lib/format";
import { readyLink } from "@/lib/page";
import { Register } from "./Register";

const PRACTICE = readyLink("/practice");

export function Home() {
  return (
    <>
      <Hero />
      <NobodyAsked />
      <CloseItYourself />
      <Loupe />
      <section className="band" aria-labelledby="who-h">
        <div className="who-top">
          <h2 id="who-h">Who can open what</h2>
          <p className="measure">
            A refund tells an agency what the lowest price was. It never says who paid it. And if the held share can’t
            cover the whole difference, the agency gets all of it and reads “you are still owed”.
          </p>
        </div>
        <WhoCanOpen inspector />
        <div className="visible">
          <h3 className="plain">What anyone can still see</h3>
          <ul>
            <li>Wallet addresses, and which agreement each one is in</li>
            <li>Who joined rather than was invited</li>
            <li>When orders happen, and the share held back</li>
            <li>A “no”, which also says that someone paid much less than someone else</li>
          </ul>
        </div>
      </section>
      <Register />
    </>
  );
}

function Hero() {
  const [shut, setShut] = useState(false);
  return (
    <section className={shut ? "hero is-shut" : "hero"} style={fieldStyle(EXAMPLE_REFERENCES.refund)}>
      <div className="hero-head">
        <h1>
          <Tight>Your supplier sold for less. You’ve been refunded.</Tight>
        </h1>
        <div className="hero-side">
          <p>
            Assize pays public agencies back when a supplier breaks its lowest-price promise, without showing anyone’s
            price.
          </p>
          <Link className="btn" href={PRACTICE}>
            Try it with your wallet
          </Link>
        </div>
      </div>
      <div className="hero-view" data-ref="" style={sealedStyle(EXAMPLE_REFERENCES.refund)}>
        <div className="hero-money" aria-hidden={shut}>
          <p className="sees">
            City of Marlow sees <span className="tag">Example, sample organization</span>
          </p>
          <b>
            <Tight>$2,320</Tight>
          </b>
          <p>back in its wallet. It paid $58 more than the lowest price for each of 40 tablets.</p>
        </div>
        <div className="hero-out">
          <p className="chip" aria-live="polite">
            {shut ? "Nobody outside can tell if a refund was paid" : "Everyone else sees only this"}
          </p>
          <button className="btn" type="button" onClick={() => setShut(!shut)}>
            {shut ? "Unlock it as City of Marlow" : "Lock it again"}
          </button>
        </div>
      </div>
    </section>
  );
}

function NobodyAsked() {
  return (
    <section className="band asked" aria-labelledby="asked-h">
      <h2 id="asked-h">
        <b>26 of 30</b> <span>purchasing officers didn’t ask</span>
      </h2>
      <div className="asked-text">
        <p>
          A Texas technology contract says that if the supplier sells the same thing for less, the state’s price “shall
          be adjusted to that lower price”. It relies on the supplier to report it. In a US Postal Service audit, 26 of
          the 30 purchasing officers surveyed didn’t ask suppliers for price data.
        </p>
        <div>
          <p>With Assize the payment is the price record, so nobody has to ask and nobody has to report.</p>
          <p className="small">
            <a href="https://static.carahsoft.com/concrete/files/1817/7245/7481/DIR-CPO-6151_Contract.pdf">
              Texas contract, section 4.2
            </a>{" "}
            and{" "}
            <a href="https://www.uspsoig.gov/sites/default/files/reports/2023-01/SM-AR-17-002.pdf">
              Postal Service audit
            </a>
          </p>
        </div>
      </div>
    </section>
  );
}

type Viewer = "supplier" | "marlow" | "quill" | "public";
const VIEWERS: [Viewer, string][] = [
  ["supplier", "The supplier"],
  ["marlow", "City of Marlow"],
  ["quill", "Quill Freight"],
  ["public", "Everyone else"],
];
const SAY: Record<Viewer, [open: string, closed: string]> = {
  supplier: [
    "The supplier set these prices, so it can open all five. One side is the price, the other is the number of tablets, so the area is the money.",
    "Everything above $352 came off: $6,510, back to four agencies. The rest of the held share went to the supplier.",
  ],
  marlow: [
    "Marlow can open its own payment: $410 a tablet, for 40. The top fifth is held until the period closes. The other four stay locked.",
    "Marlow paid $58 a tablet more than the lowest price, so $2,320 went back to its wallet. That gives away the lowest price, but not who paid it.",
  ],
  quill: [
    "Quill Freight can open its own payment: $352 a tablet, for 50. It can’t see that everyone else paid more.",
    "Quill Freight already had the lowest price, so its refund was zero. From outside, its payment looks like the rest.",
  ],
  public: [
    "Everyone else sees five locked payments, all the same size, because nobody outside can tell which one is bigger.",
    "All five changed in the same way, so nobody outside can tell who got money back. One answer is public: every refund was paid in full.",
  ],
};

function CloseItYourself() {
  const [viewer, setViewer] = useState<Viewer>("supplier");
  const [closed, setClosed] = useState(false);
  const highest = Math.max(...EXAMPLE.customers.map((c) => c.cents));
  const payments = EXAMPLE.customers.map((c): (LockedPayment | OpenPayment) & { id: string } => {
    if (viewer !== "supplier" && viewer !== c.id) {
      return { id: c.id, name: c.name, reference: EXAMPLE_REFERENCES[c.id], width: viewer === "public" ? 37 : 19 };
    }
    const paid = payment(c.cents, c.units);
    const refund = c.promised ? centsToMoney(c.cents - EXAMPLE.lowest) * BigInt(c.units) : 0n;
    const held = heldShare(paid, EXAMPLE.heldPercent);
    const alone = viewer !== "supplier";
    return {
      id: c.id,
      name: c.name,
      cents: c.cents,
      units: c.units,
      heldPercent: EXAMPLE.heldPercent,
      refund,
      height: alone ? 1 : c.cents / highest,
      caption: alone ? `a tablet, ${c.units} tablets, ${dollars(paid)}` : undefined,
      held: alone ? (closed ? `${dollars(held - refund)} held, now released` : `${dollars(held)} held`) : undefined,
    };
  });
  return (
    <section className="band" aria-labelledby="play-h">
      <div className="play-head">
        <h2 id="play-h">
          Close the period yourself <span className="tag">Example, sample organizations</span>
        </h2>
        <fieldset className="look">
          <legend>Look at five payments as</legend>
          <div>
            {VIEWERS.map(([value, label]) => (
              <label key={value}>
                <input type="radio" name="look" checked={viewer === value} onChange={() => setViewer(value)} />
                <span>{label}</span>
              </label>
            ))}
          </div>
        </fieldset>
      </div>
      <ul className="legend" aria-label="What the fills mean">
        <li>
          <Sealed as="i" reference={EXAMPLE_REFERENCES.marlow} />
          Locked
        </li>
        <li>
          <i className="l-open" />
          Open to you
        </li>
        <li>
          <i className="l-held" />
          Held until closing
        </li>
        <li>
          <i className="l-back" />
          Money back
        </li>
      </ul>
      <Figure
        key={viewer}
        payments={payments}
        closed={closed}
        lineAt={viewer === "supplier" ? EXAMPLE.lowest / highest : undefined}
        label={`Five payments drawn to scale. ${SAY[viewer][closed ? 1 : 0]}`}
      />
      <div className="play-foot">
        <p aria-live="polite">{SAY[viewer][closed ? 1 : 0]}</p>
        <button className="btn" type="button" onClick={() => setClosed(!closed)}>
          {closed ? "Start the period again" : "Close this period"}
        </button>
      </div>
    </section>
  );
}

function Loupe() {
  return (
    <section className="loupe" aria-labelledby="loupe-h">
      <Sealed
        className="loupe-pic"
        reference={EXAMPLE_REFERENCES.marlow}
        role="img"
        aria-label="Stripes drawn from the reference of Marlow’s locked price"
      />
      <div className="loupe-text">
        <h2 id="loupe-h">
          This is{" "}
          <span className="nb">
            <Tight>$410,</Tight>
          </span>{" "}
          to everyone else
        </h2>
        <div>
          <p>
            A locked value has a public reference. Each of its 256 bits turns one tile of stripes, so every value gets
            its own pattern, and the pattern says nothing about the number.
          </p>
          <p className="ref">
            <span className="sr">Reference of this price on BSC testnet: </span>
            {EXAMPLE_REFERENCES.marlow}
          </p>
        </div>
      </div>
    </section>
  );
}
