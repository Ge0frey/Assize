import type { Metadata } from "next";
import { Suspense } from "react";
import { Ready } from "@/screens/Ready";

export const metadata: Metadata = { title: "Get ready" };

export default function Page() {
  return (
    <Suspense>
      <Ready />
    </Suspense>
  );
}
