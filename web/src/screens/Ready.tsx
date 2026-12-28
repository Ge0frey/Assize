"use client";
import { setOperatorContract } from "@zama-fhe/sdk";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";
import { useConnect, useConnectors, useSwitchChain, type Connector } from "wagmi";
import { Message, Screen } from "@/components/Screen";
import { Failed, TransactionSteps } from "@/components/Transaction";
import { starterAbi } from "@/lib/abi";
import { chain } from "@/lib/chain";
import {
  ASSIZE,
  FAUCET,
  FAUCET_BOT,
  NETWORK_NAME,
  OTHER_FAUCETS,
  PERMISSION_DAYS,
  REFUNDS_PER_TRANSACTION,
  STARTER,
  TOKEN,
} from "@/lib/config";
import { shortAddress } from "@/lib/format";
import { safePath } from "@/lib/page";
import { BNB, useReady } from "@/lib/ready";
import { useTransaction } from "@/lib/transaction";

type Check = "wallet" | "network" | "fees" | "dollars" | "permission";

/** Four decimals, rounded down, so a wallet that is just short never reads as having enough. */
const inBnb = (wei: bigint) => String(Number(wei / 10n ** 14n) / 10_000);

/** SC3: five checks, one button at a time, then back to whatever was waiting. */
export function Ready() {
  const params = useSearchParams();
  const next = safePath(params.get("next"));
  const need = params.get("need");
  const onlyFees = need === "fees" || need === "close";
  // Without somewhere to go back to, this page leads to a practice agreement.
  const practice = need === "practice" || !next || next === "/practice";
  const ready = useReady();
  const tx = useTransaction();
  const [again, setAgain] = useState(false);

  const forFees = need === "close" ? BNB.close(REFUNDS_PER_TRANSACTION) : BNB.small;
  const toPay = (practice ? BNB.practice : BNB.order) + (ready.checks.dollars ? 0n : BNB.setup);
  const enough = onlyFees ? forFees : toPay;
  const passed: Record<Check, boolean> = { ...ready.checks, fees: ready.bnb >= enough };

  const checks: [Check, string, string][] = [
    ["wallet", "Connect your wallet", ready.address ? shortAddress(ready.address) : ""],
    ["network", "Switch to BSC testnet", NETWORK_NAME],
    ["fees", "Get test BNB", `${inBnb(ready.bnb)} test BNB`],
    ["dollars", "Get test dollars", "You have some"],
    ["permission", "Let Assize collect payments", "Allowed"],
  ];
  const needed = onlyFees ? checks.slice(0, 3) : checks;
  const at = needed.findIndex(([check]) => !passed[check]);
  const now = needed[at]?.[0];

  return (
    <Screen
      className="sc3"
      title="Get ready"
      meta={`${onlyFees ? "Three" : "Five"} checks, then you can ${onlyFees ? "go on" : "order"}. Each one stays done.`}
    >
      <div className="lead two">
        <div className="act">
          {tx.active ? (
            <Message title={now === "permission" ? "Allowing payments" : "Getting test dollars"} small>
              <TransactionSteps tx={tx} sealing="Sealing: nothing to seal this time" />
            </Message>
          ) : tx.step === "failed" ? (
            <Message title={tx.failure?.code === "declined" ? "Nothing was sent" : "That didn’t work"}>
              <p className="say">
                {tx.failure?.code === "declined"
                  ? "You declined the request in your wallet. The steps you’ve finished are still done."
                  : tx.failure?.message}
              </p>
              <button className="btn" type="button" onClick={tx.reset}>
                Try again
              </button>
            </Message>
          ) : ready.checking ? (
            <Message title="Checking">
              <p className="say">Reading your wallet’s test money and permission.</p>
            </Message>
          ) : now === undefined && !again ? (
            <Message title="You’re ready">
              <p className="say">
                {onlyFees
                  ? "You have enough test BNB for the network’s fees."
                  : `You have test dollars, and Assize may collect payments with them for ${PERMISSION_DAYS} days after you allowed it.`}
              </p>
              <div className="pair">
                <Link className="btn" href={next ?? "/practice"}>
                  {next && next !== "/practice" ? "Go back to where you were" : "Continue to a practice agreement"}
                </Link>
                {!onlyFees && (
                  <button className="link" type="button" onClick={() => setAgain(true)}>
                    Get more test dollars
                  </button>
                )}
              </div>
            </Message>
          ) : (
            <div className="message">
              <p className="say muted">
                {again ? "Any time" : `Step ${at + 1} of ${needed.length}`}
              </p>
              <Step
                check={again ? "dollars" : now!}
                tx={tx}
                onDone={() => setAgain(false)}
                // Rounded up, as the amount it has is rounded down.
                bnb={{ enough: inBnb(enough + 10n ** 14n - 1n), held: inBnb(ready.bnb) }}
              />
            </div>
          )}
        </div>
        <ol className="steps">
          {needed.map(([check, name, done], i) => (
            <li key={check} className={passed[check] ? "done" : i === at ? "now" : ""}>
              {name}
              <span>
                {passed[check] ? done : i === at ? (tx.active ? "Waiting for the network" : "Now") : "Waiting"}
              </span>
            </li>
          ))}
        </ol>
      </div>
    </Screen>
  );
}

type StepProps = {
  check: Check;
  tx: ReturnType<typeof useTransaction>;
  onDone: () => void;
  bnb: { enough: string; held: string };
};

function Step({ check, tx, onDone, bnb }: StepProps) {
  const switching = useSwitchChain();
  if (check === "wallet") return <Connect />;
  if (check === "network") {
    return (
      <Message title="Switch to BSC testnet">
        <p className="say">Your wallet will ask you to change networks.</p>
        <button
          className="btn"
          type="button"
          disabled={switching.isPending}
          onClick={() => switching.mutate({ chainId: chain.id })}
        >
          Switch network
        </button>
        {switching.error && <p className="err">Your wallet didn’t switch. You can also change the network inside it.</p>}
      </Message>
    );
  }
  if (check === "fees") {
    return (
      <Message title="Get test BNB">
        <p className="say">
          It pays the network’s fees and has no value. You need {bnb.enough}, and this wallet has {bnb.held}. The
          official faucet only serves wallets that hold 0.002 real BNB. If yours doesn’t, ask BNB Chain’s Telegram bot.
          This page notices when the test BNB arrives.
        </p>
        <div className="pair">
          <a className="btn" href={FAUCET} target="_blank" rel="noreferrer">
            Open the faucet
          </a>
          <a href={FAUCET_BOT} target="_blank" rel="noreferrer">
            Ask the Telegram bot
          </a>
          <a href={OTHER_FAUCETS} target="_blank" rel="noreferrer">
            Refused? Try another one
          </a>
        </div>
      </Message>
    );
  }
  if (check === "dollars") {
    return (
      <Message title="Get test dollars">
        <p className="say">One transaction gives this wallet private test dollars. They have no value.</p>
        <button
          className="btn"
          type="button"
          onClick={async () => {
            const call = () => ({ address: STARTER, abi: starterAbi, functionName: "getTestDollars", args: [] });
            if (await tx.run({ call })) onDone();
          }}
        >
          Get 100,000 test dollars
        </button>
        <Failed tx={tx} />
      </Message>
    );
  }
  return (
    <Message title="Let Assize collect payments">
      <p className="say">
        One transaction. The contract can then collect the exact price of an order you place. The permission ends by
        itself after {PERMISSION_DAYS} days.
      </p>
      <button
        className="btn"
        type="button"
        onClick={() =>
          void tx.run({
            call: () => {
              const until = Math.floor(Date.now() / 1000) + PERMISSION_DAYS * 86_400;
              return setOperatorContract(TOKEN, ASSIZE, until);
            },
          })
        }
      >
        Let Assize collect payments
      </button>
    </Message>
  );
}

function Connect() {
  const connect = useConnect();
  const connectors = useConnectors();
  // The page is built without a browser, so nothing is said about wallets until it runs in one. Wallets also
  // announce themselves a moment after the page loads.
  const [looking, setLooking] = useState<"not yet" | "looking" | "looked">("not yet");
  useEffect(() => {
    const timers = [setTimeout(() => setLooking("looking"), 0), setTimeout(() => setLooking("looked"), 600)];
    return () => timers.forEach(clearTimeout);
  }, []);
  const named = connectors.filter((c) => c.id !== "injected");
  const generic = looking !== "not yet" && "ethereum" in window;
  const usable: readonly Connector[] =
    looking === "not yet" ? [] : named.length > 0 ? named : generic ? connectors : [];

  if (looking === "looked" && usable.length === 0) {
    return (
      <Message title="No wallet found">
        <p className="say">
          A wallet is a browser extension that holds your test dollars. Install one, then come back to this page.
        </p>
        <div className="pair">
          <a className="btn" href="https://metamask.io/download/" target="_blank" rel="noreferrer">
            Install a wallet
          </a>
          <Link href="/#register">Browse without one</Link>
        </div>
      </Message>
    );
  }
  return (
    <Message title="Connect your wallet">
      <p className="say">Assize reads your address. It can’t move anything yet.</p>
      <div className="pair">
        {(usable.length > 0 ? usable : connectors.slice(0, 1)).map((connector) => (
          <button
            className="btn"
            type="button"
            key={connector.uid}
            disabled={connect.isPending || usable.length === 0}
            onClick={() => connect.mutate({ connector })}
          >
            {usable.length > 1 ? `Connect ${connector.name}` : "Connect wallet"}
          </button>
        ))}
      </div>
      {connect.error && <p className="err">Your wallet didn’t connect. Nothing was shared or sent.</p>}
    </Message>
  );
}
