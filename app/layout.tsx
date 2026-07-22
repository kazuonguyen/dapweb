import type { Metadata } from "next";
import { headers } from "next/headers";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export async function generateMetadata(): Promise<Metadata> {
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "localhost:3002";
  const protocol = requestHeaders.get("x-forwarded-proto") ?? (host.startsWith("localhost") ? "http" : "https");
  const image = `${protocol}://${host}/og.png`;
  return {
    title: "Claim Workbench — Eligibility Audit",
    description: "Audit locked prediction vectors and determine the highest defensible post-hoc explanation claim.",
    icons: { icon: "/favicon.svg", shortcut: "/favicon.svg" },
    openGraph: {
      title: "Claim-Eligibility Audit Workbench",
      description: "Evidence before interpretation.",
      type: "website",
      images: [{ url: image, width: 1536, height: 1024, alt: "Claim eligibility ladder with feature-specific predictive reliance permitted" }],
    },
    twitter: { card: "summary_large_image", title: "Claim-Eligibility Audit Workbench", description: "Evidence before interpretation.", images: [image] },
  };
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body className={`${geistSans.variable} ${geistMono.variable}`}>{children}</body></html>;
}
