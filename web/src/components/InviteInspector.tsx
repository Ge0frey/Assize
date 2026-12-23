"use client";
import { delegateForUserDecryptionContract } from "@zama-fhe/sdk";
import { useState } from "react";
import { isAddress, isAddressEqual, type Address } from "viem";
import { ACCESS_LIST } from "@/lib/chain";
import { ASSIZE } from "@/lib/config";
import { day } from "@/lib/format";
import { useTransaction } from "@/lib/transaction";
import { CopyLink } from "./CopyLink";
import { ExplorerLink, Failed, TransactionSteps } from "./Transaction";

const inputDate = (daysAhead: number) => new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);

/** F11: a customer lets its inspector open the same values it can, until a date it picks. */
export function InviteInspector({ agency }: { agency: Address }) {
  const [open, setOpen] = useState(false);
  const [inspector, setInspector] = useState("");
  const [until, setUntil] = useState("");
  const [error, setError] = useState<{ field: "address" | "date"; text: string }>();
  const [granted, setGranted] = useState<{ to: Address; until: Date }>();
  const tx = useTransaction();

  const submit = async () => {
    const address = inspector.trim();
    if (!isAddress(address)) {
      return setError({ field: "address", text: "That isn’t a wallet address. It starts with 0x and has 42 characters." });
    }
    if (isAddressEqual(address, agency)) return setError({ field: "address", text: "That’s your own wallet." });
    const end = new Date(`${until}T23:59:59`);
    // Zama's access list needs at least an hour.
    if (!(end.getTime() > Date.now() + 3_600_000)) {
      return setError({ field: "date", text: "Pick a later date." });
    }
    setError(undefined);
    const done = await tx.run({
      call: () =>
        delegateForUserDecryptionContract(ACCESS_LIST, address, ASSIZE, BigInt(Math.floor(end.getTime() / 1000))),
    });
    if (done) setGranted({ to: address, until: end });
  };

  if (!open) {
    return (
      <p>
        <button
          className="btn quiet"
          type="button"
          onClick={() => {
            setUntil(inputDate(30));
            setOpen(true);
          }}
        >
          Invite an inspector
        </button>
      </p>
    );
  }
  return (
    <div className="lead inspector">
      <div className="act">
        {tx.active ? (
          <div className="message">
            <h2 className="plain">Inviting your inspector</h2>
            <TransactionSteps tx={tx} sealing="Sealing: nothing to seal this time" />
          </div>
        ) : granted ? (
          <div className="message">
            <h2 className="plain">Your inspector can read your records until {day(granted.until)}</h2>
            <p>Send them this link. It only opens for their wallet.</p>
            <div className="pair">
              <CopyLink path={`/inspect?agency=${agency}`}>Copy the inspector’s link</CopyLink>
              <ExplorerLink hash={tx.hash} />
            </div>
          </div>
        ) : (
          <form
            className="form"
            noValidate
            onSubmit={(event) => {
              event.preventDefault();
              void submit();
            }}
          >
            <h2 className="plain">Invite an inspector</h2>
            <p>
              They’ll be able to open whatever you can in Assize: your prices, orders, refunds and answers, in every
              agreement you’re in. Nothing else, and only until the date you pick.
            </p>
            <div className="row2 full">
              <div>
                <label htmlFor="inspector">Inspector’s wallet address</label>
                <input
                  id="inspector"
                  type="text"
                  autoComplete="off"
                  spellCheck={false}
                  value={inspector}
                  onChange={(event) => setInspector(event.target.value)}
                  aria-invalid={error?.field === "address"}
                  aria-describedby="inspector-err"
                />
              </div>
              <div>
                <label htmlFor="until">Until the end of</label>
                <input
                  id="until"
                  type="date"
                  value={until}
                  onChange={(event) => setUntil(event.target.value)}
                  aria-invalid={error?.field === "date"}
                  aria-describedby="inspector-err"
                />
              </div>
            </div>
            <p className="err" id="inspector-err" hidden={!error}>
              {error?.text}
            </p>
            <button className="btn" type="submit">
              Invite inspector
            </button>
            <Failed tx={tx} />
          </form>
        )}
      </div>
    </div>
  );
}
