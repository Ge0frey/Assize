import { Fragment, type ReactNode } from "react";

/** Display type is monospaced: its punctuation takes a whole cell, so it is wrapped and pulled in by CSS. */
export function Tight({ children }: { children: string }) {
  return children.split(/([,.’])/).map((part, i) =>
    i % 2 ? (
      <span className="tight" key={i}>
        {part}
      </span>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

export const Chip = ({ children }: { children: ReactNode }) => <span className="chip">{children}</span>;

export const SampleTag = ({ many = false }: { many?: boolean }) => (
  <span className="tag">{many ? "Sample organizations" : "Sample organization"}</span>
);
