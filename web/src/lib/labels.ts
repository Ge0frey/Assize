"use client";
import { useSyncExternalStore } from "react";
import type { Address } from "viem";
import { shortAddress } from "./format";
import { sampleName } from "./samples";

/** Names a supplier gives its customers. They stay in this browser and never reach the chain. */
const KEY = "assize.labels";
const listeners = new Set<() => void>();

function read(): string {
  try {
    return localStorage.getItem(KEY) ?? "{}";
  } catch {
    return "{}";
  }
}

export function saveLabel(address: Address, label: string) {
  const labels = JSON.parse(read()) as Record<string, string>;
  labels[address.toLowerCase()] = label;
  try {
    localStorage.setItem(KEY, JSON.stringify(labels));
  } catch {
    // Storage is off in this browser: the address is shown instead.
  }
  listeners.forEach((listener) => listener());
}

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
};

/** Turns an address into a name: a sample organization, a private label, or the short address. */
export function useNames(): (address: Address) => { name: string; known: boolean } {
  const labels = JSON.parse(useSyncExternalStore(subscribe, read, () => "{}")) as Record<string, string>;
  return (address) => {
    const name = sampleName(address) ?? labels[address.toLowerCase()];
    return { name: name ?? shortAddress(address), known: name !== undefined };
  };
}
