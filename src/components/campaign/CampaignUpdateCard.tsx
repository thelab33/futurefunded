import styles from "./CampaignUpdateCard.module.css";
import polish from "./CampaignJournalV11.module.css";

type Props = { organization: string; title: string; summary: string; publishedAt?: string; preview?: boolean; id?: string };
const date = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", month: "short", day: "numeric", year: "numeric" });

/** The same editorial card in Studio's draft preview and the campaign journal. */
export function CampaignUpdateCard({ organization, title, summary, publishedAt, preview = false, id }: Props) {
  const validDate = publishedAt && Number.isFinite(Date.parse(publishedAt));
  return <article className={`${styles.card} ${polish.card}`} data-dispatch-id={id}>
    <div className={`${styles.meta} ${polish.meta}`}>
      <span>Program update · {organization}</span>
      {preview ? <span>Draft preview · Not published</span> : validDate ?
        <time dateTime={publishedAt}>Published {date.format(new Date(publishedAt!))}</time> : null}
    </div>
    <h3>{title}</h3><p>{summary}</p>
  </article>;
}
