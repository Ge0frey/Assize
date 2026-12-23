import type { Metadata } from "next";
import { Suspense } from "react";
import { Inspect } from "@/screens/Inspect";

export const metadata: Metadata = { title: "Inspector view" };

export default function Page() {
  return (
    <Suspense>
      <Inspect />
    </Suspense>
  );
}
