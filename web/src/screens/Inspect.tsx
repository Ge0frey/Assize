"use client";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { getAddress, isAddress, type Address } from "viem";
import { Unreachable } from "@/components/Network";
import { orderCells, outcomeOf, Record } from "@/components/Record";
import { Message, Screen } from "@/components/Screen";
import { SampleTag } from "@/components/Text";
import { useSlow } from "@/components/Transaction";
import { accessEnds, isSealed, loadRecords, useInspecting, type AgencyRecord } from "@/lib/agreements";
import { day, dollars, pluralUnit } from "@/lib/format";
import { useNames } from "@/lib/labels";
import { readyLink, useNow } from "@/lib/page";
import { sampleName } from "@/lib/samples";
import { answerOf, moneyOf, numberOf, unsigned, useInspect, type Opened } from "@/lib/sealed";
import { useWallet } from "@/lib/wallet";

/** SC8: an inspector reads one agency's records, until the date that agency picked. */
export function Inspect() {
  const asked = useSearchParams().get("agency") ?? "";
  const agency = isAddress(asked) ? getAddress(asked) : undefined;
  const { address, finding } = useWallet();
  const nameOf = useNames();
  if (finding) {
    return (
      <Shell title="Inspector view">
        <Message title="Finding your wallet">
          <p className="say">An agency’s records open only for the wallet it invited.</p>
        </Message>
      </Shell>
    );
  }
  if (!address) {
    return (
      <Shell title="Inspector view">
        <Message title="Connect the inspector’s wallet">
          <p className="say">An agency’s records open only for the wallet it invited.</p>
          <Link className="btn" href={readyLink(agency ? `/inspect?agency=${agency}` : "/inspect", "fees")}>
            Get ready
          </Link>
        </Message>
      </Shell>
    );
  }
  if (!agency) return <Pick inspector={address} />;
  return <Records key={`${agency}${address}`} agency={agency} inspector={address} name={nameOf(agency).name} />;
}

function Shell({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Screen className="sc8" title={title}>
      <div className="lead">
        <div className="act">{children}</div>
      </div>
    </Screen>
  );
}

function Pick({ inspector }: { inspector: Address }) {
  const invited = useInspecting(inspector);
  const nameOf = useNames();
  const now = useNow();
  if (invited.isError && !invited.data) {
    return (
      <Shell title="Inspector view">
        <Unreachable what="Nothing was lost." onRetry={() => void invited.refetch()} />
      </Shell>
    );
  }
  return (
    <Shell title="Inspector view">
      {!invited.data ? (
        <Message title="Looking for your invitations">
          <p className="say">Reading which agencies let this wallet inspect them.</p>
        </Message>
      ) : invited.data.length === 0 ? (
        <Message title="No agency has invited you">
          <p className="say">An agency can invite this wallet from its own page, and picks the date access ends.</p>
        </Message>
      ) : (
        <Message title="Which agency?" small>
          <ul className="past full">
            {invited.data.map(({ agency, endsAt }) => (
              <li key={agency}>
                <Link href={`/inspect?agency=${agency}`}>{nameOf(agency).name}</Link>
                <span>
                  {endsAt > now ? "Until" : "Ended"} {day(new Date(endsAt * 1000))}
                </span>
              </li>
            ))}
          </ul>
        </Message>
      )}
    </Shell>
  );
}

function Records({ agency, inspector, name }: { agency: Address; inspector: Address; name: string }) {
  const now = useNow();
  const access = useQuery({
    queryKey: ["chain", "access", agency, inspector],
    queryFn: () => accessEnds(agency, inspector),
    refetchInterval: 15_000,
  });
  const records = useQuery({ queryKey: ["chain", "records", agency], queryFn: () => loadRecords(agency) });
  const decrypt = useInspect(agency);
  const slow = useSlow(decrypt.isPending, 30_000);
  const title = `Inspector view: ${name}`;

  if ((access.isError && access.data === undefined) || (records.isError && !records.data)) {
    return (
      <Shell title={title}>
        <Unreachable
          what="The records are safe on the chain."
          onRetry={() => {
            void access.refetch();
            void records.refetch();
          }}
        />
      </Shell>
    );
  }
  if (access.data === undefined || !records.data || now === 0) {
    return (
      <Shell title={title}>
        <Message title="Finding the records">
          <p className="say">Checking your access, and what this agency has ordered.</p>
        </Message>
      </Shell>
    );
  }
  if (access.data === 0) {
    return (
      <Shell title={title}>
        <Message title={`${name} hasn’t invited you`}>
          <p className="say">Only the agency can do that, from its own page.</p>
          <Link className="btn" href="/inspect">
            See who has
          </Link>
        </Message>
      </Shell>
    );
  }
  const ends = day(new Date(access.data * 1000));
  if (access.data <= now) {
    return (
      <Shell title={title}>
        <Message title={`Your access ended on ${ends}`}>
          <p className="say">Ask {name} for a new invitation if you still need these records.</p>
        </Message>
      </Shell>
    );
  }

  const opened: Opened = decrypt.data ?? {};
  const references = records.data.flatMap((r) => [
    r.price,
    r.promised,
    ...(r.order ? [r.order.units, r.order.held, r.order.refund, r.order.refundedInFull] : []),
  ]);
  return (
    <Screen
      className="sc8"
      title={title}
      meta={
        <>
          Read only, until {ends} {sampleName(agency) && <SampleTag />}
        </>
      }
    >
      <div className="lead">
        <div className="act">
          {records.data.length === 0 ? (
            <Message title="Nothing ordered yet" small>
              <p className="say">{name} is in no agreement so far.</p>
            </Message>
          ) : decrypt.isPending ? (
            <Message title="Opening the sealed values" small>
              <p className="say">
                {slow
                  ? "Still working. A new invitation can take a minute to reach Zama’s network."
                  : "Sign in your wallet. Then it usually takes a few seconds."}
              </p>
            </Message>
          ) : decrypt.data ? (
            <Message title={`${name}’s records are open to you`} small>
              <p className="say">Prices, orders, refunds and answers. You can’t change anything.</p>
            </Message>
          ) : (
            <Message title={`${name}’s records are locked`} small>
              <p className="say">Sign once to open them in this tab.</p>
              <button className="btn" type="button" onClick={() => decrypt.mutate(references)}>
                Unlock with one signature
              </button>
              {decrypt.isError && (
                <p className="err">
                  {/reject|denied|AccountRefused/i.test(String(decrypt.error))
                    ? unsigned(decrypt.error, "the records")
                    : "Zama’s network didn’t open them. A new invitation can take a minute to arrive, so try again."}
                </p>
              )}
            </Message>
          )}
        </div>
      </div>
      {records.data.map((r) => (
        <OneRecord key={`${r.agreementId}-${r.period}`} r={r} opened={opened} supplier={r.supplier} />
      ))}
    </Screen>
  );
}

function OneRecord({ r, opened, supplier }: { r: AgencyRecord; opened: Opened; supplier: Address }) {
  const nameOf = useNames();
  const settled = isSealed(r.order?.refund);
  const v = {
    cents: numberOf(opened, r.price),
    promised: answerOf(opened, r.promised),
    units: numberOf(opened, r.order?.units),
    held: moneyOf(opened, r.order?.held),
    refund: moneyOf(opened, r.order?.refund),
    inFull: answerOf(opened, r.order?.refundedInFull),
  };
  const outcome = settled ? outcomeOf(v) : undefined;
  const said =
    outcome?.kind === "refunded"
      ? `${dollars(outcome.back)} refunded, in full. The lowest price was ${dollars(outcome.lowest)}.`
      : outcome?.kind === "owed"
        ? `${dollars(outcome.back)} refunded, but not in full. The agency is still owed.`
        : outcome
          ? "No refund was due."
          : undefined;
  return (
    <section aria-label={`${r.product}, period ${r.period}`}>
      <h2 className="plain" style={{ marginBottom: 12 }}>
        <Link href={`/agreement?id=${r.agreementId}`}>{r.product}</Link>, period {r.period}, from{" "}
        {nameOf(supplier).name}
      </h2>
      <Record cells={orderCells({ price: r.price, promised: r.promised, ...r.order, settled }, v, { one: r.unit, many: pluralUnit(r.unit) })} />
      {said && (
        <p className={outcome?.kind === "owed" ? "warnline" : undefined} style={{ marginTop: 12 }}>
          {said}
        </p>
      )}
    </section>
  );
}
