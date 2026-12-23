import type { Metadata } from "next";
import { Suspense } from "react";
import { Practice } from "@/screens/Practice";

export const metadata: Metadata = { title: "Practice agreement" };

export default function Page() {
  return (
    <Suspense>
      <Practice />
    </Suspense>
  );
}
