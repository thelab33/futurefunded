import type { Campaign } from "@/domain/campaigns/types";
import { CampaignUpdateCard } from "./CampaignUpdateCard";
import styles from "./CampaignUpdates.module.css";
import polish from "./CampaignJournalV11.module.css";

type Props = { campaign: Campaign; onShare: () => void };
const date = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

/** Receives the server's public projection; never reads private organizer records. */
export function CampaignUpdates({ campaign, onShare }: Props) {
  const updates = (campaign.community?.updates ?? []).filter(update =>
    update.status === "published" && Boolean(update.title?.trim()) && Boolean(update.summary?.trim()) &&
    typeof update.publishedAt === "string" && Number.isFinite(Date.parse(update.publishedAt))
  );
  if (!updates.length) return null;
  const [latest, ...older] = updates;
  return (
    <section className={`${styles.section} ${polish.section}`} aria-labelledby="season-journal-title" data-season-journal="published">
      <div className={`${styles.inner} ${polish.inner}`}>
        <header className={`${styles.heading} ${polish.heading}`}>
          <p>From the program</p>
          <h2 id="season-journal-title">The season, in motion.</h2>
        </header>
        <CampaignUpdateCard organization={campaign.organization} id={latest.id}
          title={latest.title} summary={latest.summary} publishedAt={latest.publishedAt} />
        {older.length > 0 && (
          <details className={`${styles.older} ${polish.older}`}>
            <summary>Read {older.length} earlier {older.length === 1 ? "update" : "updates"}</summary>
            <ol className={polish.olderList}>{older.map(update => (
              <li key={update.id} className={polish.olderItem} data-dispatch-id={update.id}>
                <time dateTime={update.publishedAt}>Published {date.format(new Date(update.publishedAt!))}</time>
                <h3>{update.title}</h3><p>{update.summary}</p>
              </li>
            ))}</ol>
          </details>
        )}
        <button type="button" onClick={onShare} aria-haspopup="dialog" aria-controls="campaign-detail-dialog" className={`${styles.share} ${polish.share}`}>
          Share this campaign <span aria-hidden="true">→</span>
        </button>
      </div>
    </section>
  );
}
