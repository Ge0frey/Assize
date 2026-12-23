import type { ReactNode } from "react";

type Props = { className?: string; title: ReactNode; meta?: ReactNode; children: ReactNode };

/** The frame of every product screen: a plain title, one line about it, then the screen itself. */
export function Screen({ className = "", title, meta, children }: Props) {
  return (
    <div className={`screen ${className}`}>
      <div className="sc-head">
        <h1>{title}</h1>
        {meta && <p>{meta}</p>}
      </div>
      {children}
    </div>
  );
}

/** One message in the main window: a headline, then whatever explains it. */
export function Message({ title, small, error, children }: { title: ReactNode; small?: boolean; error?: boolean; children?: ReactNode }) {
  return (
    <div className="message">
      <h2 className={[small && "mid", error && "err"].filter(Boolean).join(" ") || undefined}>{title}</h2>
      {children}
    </div>
  );
}
