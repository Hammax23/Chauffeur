import type { Metadata } from "next";
import { notFound } from "next/navigation";
import TopNav from "@/components/TopNav";
import Navbar from "@/components/Navbar";
import Footer from "@/components/Footer";
import AccountSection, { type Section } from "@/components/passenger-auth/AccountSections";

const SECTIONS: string[] = ["rides", "places", "payments", "receipts", "settings"];

export const metadata: Metadata = { title: "My account | SARJ Worldwide", robots: { index: false, follow: false } };

export default async function Page({ params }: { params: Promise<{ section: string }> }) {
  const { section } = await params;
  if (!SECTIONS.includes(section)) notFound();
  return (
    <>
      <TopNav />
      <Navbar />
      <main className="min-h-screen bg-[#FAFAFA] pt-[120px] [color-scheme:light]">
        <AccountSection section={section as Section} />
      </main>
      <Footer />
    </>
  );
}
