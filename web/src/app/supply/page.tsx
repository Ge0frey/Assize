import type { Metadata } from "next";
import { Suspense } from "react";
import { Supply } from "@/screens/Supply";

export const metadata: Metadata = { title: "Supply" };

export default function Page() {
  return (
    <Suspense>
      <Supply />
    </Suspense>
  );
}
