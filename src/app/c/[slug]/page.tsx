import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { campaignCheckoutContext } from "@/server/donations/context";
import { newsletterReady } from "@/server/newsletter-store";
import { getCampaign } from "@/data/campaigns";
import { publicCampaignSnapshot } from "@/domain/campaigns/season-dispatch";
import { getCampaignCanonicalUrl } from "@/config/site";
import { CampaignExperience } from "@/components/campaign/CampaignExperience";
import { toCampaignPresentationV1 } from "@/server/campaigns/presentation-adapter";
import { localJournalPreview } from "@/server/campaigns/local-journal";
import journalStyles from "@/components/campaign/CampaignJournalPreview.module.css";
export const dynamic = "force-dynamic";
type Props = {params: Promise<{slug: string}>; searchParams: Promise<{checkout?: string; studio?: string|string[]}>};
export async function generateMetadata({params}: Pick<Props,"params">): Promise<Metadata> {
  const {slug} = await params;
  const campaign = getCampaign(slug);
  if (!campaign) return {};
  const canonical = getCampaignCanonicalUrl(slug);
  return {
    title: `${campaign.headline} | ${campaign.organization}`,
    description: campaign.subhead,
    alternates: canonical ? {canonical} : undefined,
    robots: {index: false, follow: false},
    openGraph: {title:campaign.headline,description:campaign.subhead,type:"website",url:canonical ?? undefined},
  };
}
export default async function CampaignPage({params,searchParams}: Props) {
  const {slug} = await params;
  const source = getCampaign(slug);
  if (!source) notFound();
  const query = await searchParams;
  const journal = await localJournalPreview(source, query.studio);
  const snapshot = publicCampaignSnapshot(journal.campaign,new Date().toISOString());
  const checkout = await campaignCheckoutContext(slug);
  // Production records come only from verified ledger projections, never source demo totals.
  const campaign = checkout.funding || process.env.NODE_ENV==="production" ? {
    ...snapshot, raised:checkout.funding?.raised??0, supporters:checkout.funding?.gifts??0,
    branding:{...snapshot.branding,supporterLabel:checkout.funding?.source==="test_payment_ledger"?"test gifts":"recorded gifts"},
  } : snapshot;
  const presentation = toCampaignPresentationV1(campaign,{
    checkoutReady:checkout.ready, checkoutMode:checkout.mode, funding:checkout.funding, details:checkout.details, purposes:[], canonicalUrl:getCampaignCanonicalUrl(slug),
  });
  return <>
    {journal.state !== "off" && <aside className={journalStyles.banner} aria-label="Organizer journal preview">
      <strong>Local organizer preview</strong>
      <span>{journal.state === "unavailable" ? "Updates could not be loaded. Return to Studio and retry." : "Published Studio updates · Signed-in organizers only. The public campaign is unchanged."}</span>
      <a href={`/organizer/${slug}`}>Return to Studio →</a>
    </aside>}
    <CampaignExperience campaign={campaign} presentation={presentation}
    returned={query.checkout === "returned"} cancelled={query.checkout === "cancelled"}
    newsletterConfigured={await newsletterReady(slug)} />
  </>;
}
