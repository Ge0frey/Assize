import type { CSSProperties, ReactNode } from "react";
import type { Hex } from "viem";
import { dollars, heldShare, payment, price as asPrice } from "@/lib/format";
import { sealedStyle } from "./Sealed";
import { Chip, Tight } from "./Text";

/**
 * Payments drawn to scale: height is the price, width is the number of units, so the area is the money. The
 * band at the top is the held share, and a refund is the slab that comes off it.
 */

type Name = { name: string; sub?: string };

/** A payment this viewer can't open. Every one looks the same size, whatever it is worth. */
export type LockedPayment = Name & { reference: Hex; chips?: string[]; width?: number };

/** A payment this viewer can open. */
export type OpenPayment = Name & {
  cents: number;
  units: number;
  heldPercent: number;
  /** Money back to the customer, once the period is settled. */
  refund?: bigint;
  /** Width, if not the units: on its own, a payment is drawn against the largest order allowed. */
  width?: number;
  /** Height as a share of the tallest payment beside it. */
  height?: number;
  unit?: string;
  caption?: string;
  slab?: string;
  held?: string;
  /** The whole held share came off, and it wasn't enough. */
  short?: boolean;
  unpaid?: boolean;
  /** Play the stripes clearing from this reference. */
  opening?: Hex;
};

const vars = (values: Record<string, string | number>) => values as CSSProperties;

function BlockName({ name, sub }: Name) {
  return (
    <div className="blk-name">
      {name}
      {sub && <span>{sub}</span>}
    </div>
  );
}

function Locked({ reference, chips = ["Locked"], width = 37, name, sub }: LockedPayment) {
  return (
    <div className="blk is-sealed" style={vars({ "--w": width, "--h": 1 })}>
      <div className="blk-stack" data-ref="" style={{ ...sealedStyle(reference), background: "none" }}>
        <div className="blk-slab" />
        <div className="blk-body">
          {chips.map((chip) => (
            <Chip key={chip}>{chip}</Chip>
          ))}
        </div>
      </div>
      <BlockName name={name} sub={sub} />
    </div>
  );
}

function Open(p: OpenPayment) {
  const paid = payment(p.cents, p.units);
  const refund = p.short ? heldShare(paid, p.heldPercent) : (p.refund ?? 0n);
  const cut = paid > 0n ? Number(refund) / Number(paid) : 0;
  const classes = ["blk", p.short && "is-short", p.unpaid && "is-unpaid", p.opening && "is-opening"].filter(Boolean);
  return (
    <div
      className={classes.join(" ")}
      data-cut={refund > 0n ? undefined : "0"}
      style={vars({
        "--w": p.width ?? p.units,
        "--h": (p.height ?? 1).toFixed(4),
        "--cut": cut.toFixed(4),
        "--held": p.heldPercent / 100,
      })}
    >
      <div
        className="blk-stack"
        style={p.opening && { ...sealedStyle(p.opening), background: "none" }}
        data-ref={p.opening && ""}
      >
        <div className="blk-slab">
          {refund > 0n && (
            <span>
              <Tight>{p.slab ?? dollars(refund)}</Tight>
            </span>
          )}
        </div>
        <div className="blk-held">
          <span>{p.held}</span>
        </div>
        <div className="blk-body">
          {p.short && <span className="deeper">The lowest price is somewhere below this line</span>}
          <span className="display">
            <Tight>{asPrice(p.cents)}</Tight>
          </span>
          <small>
            {p.caption ?? (
              <>
                {p.units.toLocaleString("en-US")} units
                <br />
                {dollars(paid)}
              </>
            )}
          </small>
        </div>
      </div>
      <BlockName name={p.name} sub={p.sub} />
    </div>
  );
}

type FigureProps = {
  payments: ((LockedPayment | OpenPayment) & { id: string })[];
  /** One sentence for people who can't see the drawing. Its numbers are always in a table or list as well. */
  label: string;
  closed?: boolean;
  /** Draws a line at the lowest price, as a share of the tallest payment. */
  lineAt?: number;
  children?: ReactNode;
};

export function Figure({ payments, label, closed = false, lineAt }: FigureProps) {
  return (
    <div className={closed ? "fig is-closed" : "fig"} role="img" aria-label={label}>
      {payments.map(({ id, ...payment }) =>
        "reference" in payment ? <Locked key={id} {...payment} /> : <Open key={id} {...payment} />,
      )}
      {lineAt !== undefined && <div className="fig-line" style={vars({ "--at": lineAt.toFixed(4) })} />}
    </div>
  );
}
