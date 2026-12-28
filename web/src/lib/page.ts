"use client";
import { useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

function wholeNumber(text: string | null) {
  return text !== null && /^[1-9]\d{0,8}$/.test(text) ? Number(text) : undefined;
}

/** Pages are static files, so the agreement they show comes from the address: /buy?id=12&period=3 */
export function usePageParams() {
  const params = useSearchParams();
  return { id: wholeNumber(params.get("id")), period: wholeNumber(params.get("period")) };
}

/** The current time in seconds, or 0 while the page is still being built. */
export function useNow() {
  const [now, setNow] = useState(0);
  useEffect(() => {
    const tick = () => setNow(Math.floor(Date.now() / 1000));
    tick();
    const timer = setInterval(tick, 1_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/** Only addresses inside this app: a link can't send someone elsewhere after "Get ready". */
export function safePath(path: string | null): string | undefined {
  return path && /^\/[a-z]*(\?[\w=&]*)?$/.test(path) ? path : undefined;
}

/** "practice" asks for enough test BNB to go all the way to a refund, and "close" for enough to close a full period. */
export const readyLink = (next: string, need: "fees" | "pay" | "close" | "practice" = "pay") =>
  `/ready?need=${need}&next=${encodeURIComponent(next)}`;
