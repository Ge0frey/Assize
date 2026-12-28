"use client";
import { useQueryClient } from "@tanstack/react-query";
import { useEncrypt } from "@zama-fhe/react-sdk";
import type { EncryptInput } from "@zama-fhe/sdk";
import { useRef, useState } from "react";
import { BaseError, ContractFunctionRevertedError, UserRejectedRequestError, type Abi, type Address, type Hex, type TransactionReceipt } from "viem";
import { getPublicClient, simulateContract, waitForTransactionReceipt, writeContract } from "wagmi/actions";
import { wagmiConfig } from "./chain";
import { ASSIZE, NETWORK_NAME } from "./config";
import { AccountRefusedError, useWallet, withAccount } from "./wallet";

export type Step = "idle" | "sealing" | "confirm" | "waiting" | "done" | "failed";
export type Failure = { code: string; message: string };
type Call = { address: Address; abi: Abi | readonly unknown[]; functionName: string; args: readonly unknown[] };
type Sealed = { references: readonly Hex[]; proof: Hex };
type Job = {
  /** Values to seal in this browser before the wallet opens. */
  seal?: EncryptInput[];
  call: (sealed: Sealed) => Call;
};

const NOTHING_SENT = "Nothing was sent.";
const MESSAGES: Record<string, string> = {
  AlreadyClosed: "Someone else closed this period first.",
  PeriodTooYoung: "This period hasn’t run its shortest time yet.",
  NothingToClose: "Nobody has ordered in this period yet.",
  NothingToContinue: "Every refund of that period has already been sent.",
  AlreadyCustomer: "That address is already a customer in this agreement.",
  NotACustomer: "This wallet isn’t a customer in this agreement.",
  NotOpenToJoin: "This agreement is invite only.",
  AgreementEnded: "This agreement has ended.",
  NotTheSupplier: "Only the supplier can do this.",
  PriceHasChanged: "The supplier changed your price a moment ago. Look at the new total, then order again.",
  NotAllowedToCollectPayments: "Assize doesn’t have your permission to collect payments. Get ready again first.",
  EndsTooSoon: "The agreement would end before its first period could close.",
  BadTerms: "The contract doesn’t accept these terms.",
};

function explain(error: unknown): Failure {
  const base = error instanceof BaseError ? error : undefined;
  if (base?.walk((e) => e instanceof UserRejectedRequestError) || /user rejected|denied/i.test(String(error))) {
    return { code: "declined", message: `${NOTHING_SENT} You declined the request in your wallet.` };
  }
  if (error instanceof AccountRefusedError) {
    return { code: "account", message: `${NOTHING_SENT} ${error.message}` };
  }
  const reverted = base?.walk((e) => e instanceof ContractFunctionRevertedError);
  const name = reverted instanceof ContractFunctionRevertedError ? reverted.data?.errorName : undefined;
  if (name && MESSAGES[name]) return { code: name, message: MESSAGES[name] };
  const text = base ? `${base.shortMessage} ${base.details}` : String(error);
  if (/insufficient funds/i.test(text)) {
    return { code: "gas", message: `${NOTHING_SENT} This wallet doesn’t have enough test BNB for the network fee.` };
  }
  if (/relayer|encrypt|fetch|timeout|timed out/i.test(text)) {
    return { code: "network", message: `${NOTHING_SENT} Zama’s network or ${NETWORK_NAME} isn’t responding. Try again.` };
  }
  return { code: "unknown", message: base?.shortMessage ?? "Something went wrong. Try again." };
}

// `HCUBlockLimitExceeded()`, by name or by the selector viem prints when it can't name the error.
const isBusy = (error: unknown) => /HCUBlockLimitExceeded|0xad251174/i.test(String(error));
// This device's clock can run a little ahead of the chain's, so the contract may still be seconds from ready.
const isEarly = (error: unknown) => explain(error).code === "PeriodTooYoung";
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

/**
 * Runs one transaction and reports its four steps: sealing, confirm in your wallet, waiting for the network,
 * done. It is tried without sending first, so a contract that would refuse says why before any fee is paid.
 */
export function useTransaction() {
  const encrypt = useEncrypt();
  const queries = useQueryClient();
  const { address } = useWallet();
  const [step, setStep] = useState<Step>("idle");
  const [hash, setHash] = useState<Hex>();
  const [failure, setFailure] = useState<Failure>();
  const [busy, setBusy] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const running = useRef(false);

  /** Resolves to the receipt, or to undefined if the transaction didn’t go through. */
  async function run({ seal, call }: Job): Promise<TransactionReceipt | undefined> {
    if (running.current || !address) return undefined; // a second press does nothing until the first one ends
    running.current = true;
    setFailure(undefined);
    setHash(undefined);
    setStep("sealing");
    try {
      let sealed: Sealed = { references: [], proof: "0x" };
      if (seal?.length) {
        const result = await encrypt.mutateAsync({ values: seal, contractAddress: ASSIZE, userAddress: address });
        sealed = { references: result.encryptedValues, proof: result.inputProof };
      }
      // Calls come from several interfaces, so their argument types are checked where each call is written.
      const request = { ...call(sealed), account: address } as never;
      setStep("confirm");
      let estimate: bigint;
      for (let tries = 0; ; tries++) {
        try {
          await simulateContract(wagmiConfig, request);
          estimate = await getPublicClient(wagmiConfig)!.estimateContractGas(request);
          break;
        } catch (error) {
          // Zama limits how much encrypted work fits in one block. The next block usually has room.
          if (!(isBusy(error) || isEarly(error)) || tries >= 8) throw error;
          setBusy(isBusy(error));
          await pause(2_000);
        }
      }
      setBusy(false);
      // Someone else's order in the same block can make this one cost a little more than it did a moment ago.
      const sent = await withAccount(
        address,
        () => writeContract(wagmiConfig, { ...(request as object), gas: (estimate * 13n) / 10n } as never),
        () => setReconnecting(true),
      );
      setHash(sent);
      setStep("waiting");
      const receipt = await waitForTransactionReceipt(wagmiConfig, { hash: sent, timeout: 120_000 });
      if (receipt.status !== "success") {
        setFailure({ code: "reverted", message: "The network refused the transaction, so no money moved. Try again." });
        setStep("failed");
        return undefined;
      }
      await queries.invalidateQueries({ queryKey: ["chain"] });
      setStep("done");
      return receipt;
    } catch (error) {
      const reason = explain(error);
      if (reason.code !== "declined") console.error("Transaction failed", error);
      setFailure(reason);
      setStep("failed");
      return undefined;
    } finally {
      setBusy(false);
      setReconnecting(false);
      running.current = false;
    }
  }

  return {
    step,
    hash,
    failure,
    busy,
    /** The wallet is being asked to connect this account once more, then to confirm. */
    reconnecting,
    active: step === "sealing" || step === "confirm" || step === "waiting",
    run,
    reset: () => {
      setStep("idle");
      setFailure(undefined);
    },
  };
}
export type Transaction = ReturnType<typeof useTransaction>;
