import type { Metadata } from "next";
import { GeneratorScreen } from "@/components/generator-page";

export const metadata: Metadata = {
  title: "Free invoice generator: make a PDF invoice online",
  description:
    "Make a professional invoice online for free: your details, lines and tax, a live preview, five designs and a PDF download. No sign-up. Exact totals in any currency.",
  alternates: { canonical: "/tools/invoice-generator" },
};

export default function InvoiceGeneratorPage() {
  return <GeneratorScreen />;
}
