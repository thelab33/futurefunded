import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { localJournalConfigured } from "@/server/campaigns/local-journal";
import { JournalCheck } from "./JournalCheck";

export const dynamic = "force-dynamic";
export const metadata = { title: "Local journal check | FutureFunded", robots: { index: false, follow: false } };

export default async function JournalCheckPage({ params }: { params: Promise<{ slug: string }> }) {
  if (process.env.NODE_ENV !== "development" || process.env.VERCEL || process.env.VERCEL_ENV) notFound();
  const { slug } = await params;
  if (slug !== "connect-atx-elite") notFound();
  const request = await headers();
  if (request.get("host") !== "127.0.0.1:3355") notFound();
  return <JournalCheck settings={{
    studioEnabled: process.env.FF_DEVELOPMENT_STUDIO === "1",
    previewSwitchEnabled: process.env.FF_DEV_JOURNAL_PREVIEW === "1",
    organizerOriginMatches: process.env.BETTER_AUTH_URL === "http://127.0.0.1:3355",
    configured: localJournalConfigured(),
    forwardedHeadersMatch:
      (!request.has("x-forwarded-host") || request.get("x-forwarded-host") === "127.0.0.1:3355") &&
      (!request.has("x-forwarded-proto") || request.get("x-forwarded-proto") === "http"),
    liveGivingOff: process.env.FF_LIVE_CHECKOUT_ENABLED !== "1",
  }} />;
}
