import type { CSSProperties, ReactNode } from "react";
import type { Hex } from "viem";
import { isSealed } from "@/lib/agreements";
import { dollars, price } from "@/lib/format";
import { Sealed } from "./Sealed";
import { Chip, Tight } from "./Text";

type Cell = {
  label: string;
  reference?: Hex;
  /** Undefined while the value is locked. */
  value?: string;
  /** What to say when there is no value yet, such as "Not ordered yet". */
  none?: string;
  note?: ReactNode;
};

const count = (n: number) => ({ "--n": n }) as CSSProperties;

export function Record({ cells }: { cells: Cell[] }) {
  return (
    <dl className="record" style={count(cells.length)}>
      {cells.map(({ label, reference, value, none, note }) =>
        !isSealed(reference) ? (
          <div key={label}>
            <dt>{label}</dt>
            <dd className="none muted">{none}</dd>
          </div>
        ) : value === undefined ? (
          <Sealed key={label} reference={reference}>
            <dt>{label}</dt>
            <dd>
              <Chip>Locked</Chip>
            </dd>
          </Sealed>
        ) : (
          <div key={label}>
            <dt>{label}</dt>
            <dd>
              <Tight>{value}</Tight>
              {note && <small>{note}</small>}
            </dd>
          </div>
        ),
      )}
    </dl>
  );
}

/** The same record as everyone else sees it: one pattern per value. */
export function Outside({ references }: { references: (Hex | undefined)[] }) {
  const sealed = references.filter(isSealed);
  return (
    <div className="outside">
      <h2 className="plain">The same record, to everyone else</h2>
      <div style={count(sealed.length)}>
        {sealed.map((reference, i) => (
          <Sealed as="span" key={i} reference={reference} />
        ))}
      </div>
    </div>
  );
}

/** What a settled order means for the customer. */
export type Outcome =
  | { kind: "unpaid" }
  | { kind: "unpromised" }
  | { kind: "lowest" }
  | { kind: "refunded"; back: bigint; each: bigint; lowest: bigint }
  | { kind: "owed"; back: bigint };

export function outcomeOf(order: {
  cents?: number;
  units?: number;
  promised?: boolean;
  refund?: bigint;
  inFull?: boolean;
}): Outcome | undefined {
  const { cents, units, promised, refund, inFull } = order;
  if (cents === undefined || units === undefined || promised === undefined || refund === undefined) return undefined;
  if (inFull === undefined) return undefined;
  if (units === 0) return { kind: "unpaid" };
  if (!promised) return { kind: "unpromised" };
  if (!inFull) return { kind: "owed", back: refund };
  if (refund === 0n) return { kind: "lowest" };
  const each = refund / BigInt(units);
  return { kind: "refunded", back: refund, each, lowest: BigInt(cents) * 10_000n - each };
}

/** The cells of one order, for its customer and for that customer's inspector. */
export function orderCells(
  o: {
    price?: Hex;
    promised?: Hex;
    units?: Hex;
    held?: Hex;
    refundedInFull?: Hex;
    settled: boolean;
  },
  v: { cents?: number; promised?: boolean; units?: number; held?: bigint; refund?: bigint; inFull?: boolean },
  words: { one: string; many: string },
): Cell[] {
  const noOrder = "Not ordered yet";
  const cells: Cell[] = [
    { label: `Price for each ${words.one}`, reference: o.price, value: v.cents === undefined ? undefined : price(v.cents) },
    {
      label: "Promised the lowest price",
      reference: o.promised,
      value: v.promised === undefined ? undefined : v.promised ? "Yes" : "No",
    },
    {
      label: "Order",
      reference: o.units,
      none: noOrder,
      value:
        v.units === undefined
          ? undefined
          : v.units === 0
            ? "Not paid"
            : `${v.units.toLocaleString("en-US")} ${v.units === 1 ? words.one : words.many}`,
    },
    {
      label: "Held back",
      reference: o.held,
      none: noOrder,
      value: v.held === undefined ? undefined : dollars(v.held),
      note:
        o.settled && v.held !== undefined && v.refund !== undefined && v.held > 0n
          ? `${dollars(v.refund)} back to you, ${dollars(v.held - v.refund)} to the supplier`
          : undefined,
    },
  ];
  if (o.settled) {
    cells.push({
      label: "Refunded in full",
      reference: o.refundedInFull,
      value: v.inFull === undefined ? undefined : v.inFull ? "Yes" : "No",
    });
  }
  return cells;
}
