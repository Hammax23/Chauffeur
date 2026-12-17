import type { Metadata } from "next";
import { Suspense } from "react";
import LoginForm from "@/components/passenger-auth/LoginForm";

export const metadata: Metadata = {
  title: "Sign in | SARJ Worldwide",
  robots: { index: false, follow: false },
};

export default function Page() {
  return (
    <Suspense fallback={null}>
      <LoginForm />
    </Suspense>
  );
}
