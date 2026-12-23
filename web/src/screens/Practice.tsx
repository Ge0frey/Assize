"use client";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Unreachable } from "@/components/Network";
import { Message, Screen } from "@/components/Screen";
import { isUnusedPractice, useRegister } from "@/lib/agreements";
import { useNow } from "@/lib/page";

/** Sends the visitor to a practice agreement nobody has used, picked at random so two visitors rarely meet. */
export function Practice() {
  const register = useRegister();
  const router = useRouter();
  const now = useNow();
  const { data } = register;

  useEffect(() => {
    if (!data) return;
    const unused = data.filter((a) => isUnusedPractice(a, Date.now() / 1000));
    const pick = unused[Math.floor(Math.random() * unused.length)];
    if (pick) router.replace(`/agreement?id=${pick.id}`);
  }, [data, router]);

  const none = now > 0 && data && !data.some((a) => isUnusedPractice(a, now));
  const finished = data?.find((a) => a.practice && a.previous?.finished);
  return (
    <Screen title="Practice agreements" meta="Run by the Assize team, with test dollars">
      <div className="lead">
        <div className="act">
          {register.isError && !data ? (
            <Unreachable what="Practice agreements are on the chain." onRetry={() => void register.refetch()} />
          ) : none ? (
            <Message title="Every practice agreement is taken" small>
              <p className="say">
                Others have used them all. You can look at a finished one, or open your own agreement and invite a
                second wallet.
              </p>
              <div className="pair">
                <Link className="btn" href="/open">
                  Open an agreement
                </Link>
                {finished && <Link href={`/agreement?id=${finished.id}`}>See a finished one</Link>}
              </div>
            </Message>
          ) : (
            <Message title="Finding a practice agreement" small>
              <p className="say">Looking for one that nobody has joined yet.</p>
            </Message>
          )}
        </div>
      </div>
    </Screen>
  );
}
