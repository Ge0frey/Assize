import type { Metadata } from "next";
import { Suspense } from "react";
import { Buy } from "@/screens/Buy";

export const metadata: Metadata = { title: "Buy" };

export default function Page() {
  return (
    <Suspense>
      <Buy />
    </Suspense>
  );
}
