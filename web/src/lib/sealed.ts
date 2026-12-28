"use client";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useDecryptValues, useGrantPermit, useHasPermit, useZamaSDK } from "@zama-fhe/react-sdk";
import type { ClearValue } from "@zama-fhe/sdk";
import type { Address, Hex } from "viem";
import { isSealed } from "./agreements";
import { ASSIZE } from "./config";
import { AccountRefusedError, useWallet, withAccount } from "./wallet";

export type Opened = Readonly<Record<Hex, ClearValue>>;

const valueOf = (opened: Opened, reference: Hex | undefined) => (isSealed(reference) ? opened[reference] : undefined);

/** Values this wallet has opened. A locked value reads as undefined. Small ones arrive as plain numbers. */
export const numberOf = (opened: Opened, reference: Hex | undefined) => {
  const value = valueOf(opened, reference);
  return typeof value === "bigint" || typeof value === "number" ? Number(value) : undefined;
};
export const moneyOf = (opened: Opened, reference: Hex | undefined) => {
  const value = valueOf(opened, reference);
  return typeof value === "bigint" || typeof value === "number" ? BigInt(value) : undefined;
};
export const answerOf = (opened: Opened, reference: Hex | undefined) => {
  const value = valueOf(opened, reference);
  return typeof value === "boolean" ? value : value === undefined ? undefined : Number(value) === 1;
};

const asInputs = (references: (Hex | undefined)[], contractAddress: Address) =>
  [...new Set(references.filter(isSealed))].sort().map((encryptedValue) => ({ encryptedValue, contractAddress }));

/**
 * Opening can fail for a moment: the network is busy, a new permission hasn't spread yet, or this computer's
 * clock runs a second ahead of the chain. Those are worth another try. A refusal isn't.
 */
const FINAL = new Set(["SigningRejectedError", "UserRejectedRequestError", "AccountRefusedError", "NotEntitledError", "NoCiphertextError", "DelegationExpiredError"]);
export const patience = {
  retry: (count: number, error: Error) => count < 6 && !FINAL.has(error.name),
  retryDelay: 2_500,
};

/** What to say when a signature didn't happen: the person declined it, or the wallet refused the account. */
export const unsigned = (error: Error, what: string) =>
  error instanceof AccountRefusedError ? error.message : `You didn’t sign, so ${what} stay locked.`;

/** One signature opens everything this wallet may read in Assize, until the tab closes. */
export function useUnlock() {
  const { address } = useWallet();
  const permit = useHasPermit({ contractAddresses: [ASSIZE] }, { enabled: !!address });
  const permission = useGrantPermit();
  const grant = useMutation({
    mutationFn: (wallet: Address) => withAccount(wallet, () => permission.mutateAsync([ASSIZE])),
  });
  return {
    unlocked: permit.data === true,
    checking: !!address && permit.isPending,
    signing: grant.isPending,
    declined: grant.error,
    unlock: () => address && grant.mutate(address),
  };
}

/** Opens the given references once the wallet has signed. Nothing is requested before that. */
export function useOpened(references: (Hex | undefined)[], unlocked: boolean) {
  const inputs = asInputs(references, ASSIZE);
  const query = useDecryptValues(inputs, {
    enabled: unlocked && inputs.length > 0,
    placeholderData: (previous) => previous,
    ...patience,
  });
  return {
    opened: unlocked ? ((query.data ?? {}) as Opened) : {},
    opening: unlocked && inputs.length > 0 && query.isPending,
    failed: unlocked ? query.error : null,
    retry: () => void query.refetch(),
  };
}

/** Opens an agency's values with the permission it gave this inspector. Asks for one signature the first time. */
export function useInspect(agency: Address) {
  const sdk = useZamaSDK();
  const { address } = useWallet();
  return useMutation({
    ...patience,
    mutationFn: async (references: (Hex | undefined)[]) => {
      const open = () => sdk.decryption.delegatedDecryptValues(asInputs(references, ASSIZE), agency);
      return (address ? await withAccount(address, open) : await open()) as Opened;
    },
  });
}

const ANSWERS = "assize.answers";
const savedAnswers = (): Record<Hex, boolean> => {
  try {
    return JSON.parse(localStorage.getItem(ANSWERS) ?? "{}") as Record<Hex, boolean>;
  } catch {
    return {};
  }
};

/**
 * "All refunds paid in full", for finished periods. Anyone can open these, with no wallet. An answer never
 * changes, so each one is asked for once and then kept in the browser.
 */
export function usePublicAnswers(references: (Hex | undefined)[]) {
  const sdk = useZamaSDK();
  const wanted = [...new Set(references.filter(isSealed))].sort();
  return useQuery({
    queryKey: ["answers", ...wanted],
    enabled: wanted.length > 0,
    placeholderData: (previous) => previous,
    staleTime: Infinity,
    retry: 20,
    retryDelay: 5_000,
    queryFn: async () => {
      const known = savedAnswers();
      const missing = wanted.filter((reference) => known[reference] === undefined);
      if (missing.length > 0) {
        const { clearValues } = await sdk.decryption.decryptPublicValues(missing);
        for (const reference of missing) known[reference] = answerOf(clearValues, reference) ?? false;
        try {
          localStorage.setItem(ANSWERS, JSON.stringify(known));
        } catch {
          // Storage is off in this browser: the answers are asked for again next time.
        }
      }
      return known;
    },
  });
}
