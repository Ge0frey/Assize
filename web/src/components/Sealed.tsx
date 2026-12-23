import type { CSSProperties, HTMLAttributes, JSX } from "react";
import type { Hex } from "viem";
import { stripes } from "@/lib/stripes";

/** The two inks stripes are drawn in: --color-sealed-line and --color-field-line. */
const LINE = "#0B6B4F";
const FIELD_LINE = "#AFDCCB";

export const sealedStyle = (reference: Hex) => ({ "--stripes": stripes(reference, LINE) }) as CSSProperties;
export const fieldStyle = (reference: Hex) => ({ "--stripes-field": stripes(reference, FIELD_LINE) }) as CSSProperties;

type Props = { reference: Hex; as?: "div" | "span" | "i" | "td" | "p" } & HTMLAttributes<HTMLElement> & {
    "data-label"?: string;
  };

/**
 * A value nobody here can read, drawn from its public reference. It is only ever given the reference, so the
 * page's markup can't leak the value.
 */
export function Sealed({ reference, as = "div", style, ...rest }: Props) {
  const Tag = as as keyof JSX.IntrinsicElements as "div";
  return <Tag data-ref="" style={{ ...sealedStyle(reference), ...style }} {...rest} />;
}
