"use client";
import { useEffect, useState } from "react";
import { SandboxJournalWorkflow } from "./SandboxJournalWorkflow";
import styles from "./JournalCheck.module.css";

type Settings = { studioEnabled: boolean; previewSwitchEnabled: boolean; organizerOriginMatches: boolean; configured: boolean; forwardedHeadersMatch: boolean; liveGivingOff: boolean };
type Result = { organizerApiStatus: number; previewHttpStatus: number; previewBanner: boolean; journalUnavailable: boolean; journalEntries: number };
const preview = "/c/connect-atx-elite?studio=journal";
const studio = "/organizer/connect-atx-elite";

export function JournalCheck({ settings }: { settings: Settings }) {
  const [result, setResult] = useState<Result | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 20000);
    const options: RequestInit = { method: "GET", credentials: "same-origin", cache: "no-store", redirect: "error", signal: controller.signal };
    void (async () => {
      if (location.origin !== "http://127.0.0.1:3355") throw new Error("Wrong origin");
      const [api, campaign] = await Promise.all([
        fetch("/api/organizer/connect-atx-elite/dispatch", options), fetch(preview, options)
      ]);
      await api.body?.cancel(); // Do not read, display or persist organizer update content.
      const doc = new DOMParser().parseFromString(await campaign.text(), "text/html");
      const banner = doc.querySelector('[aria-label="Organizer journal preview"]');
      if (!controller.signal.aborted) setResult({
        organizerApiStatus: api.status, previewHttpStatus: campaign.status,
        previewBanner: Boolean(banner),
        journalUnavailable: Boolean(banner?.textContent?.includes("Updates could not be loaded")),
        journalEntries: doc.querySelectorAll('[data-season-journal] [data-dispatch-id]').length,
      });
    })().catch(() => { if (!controller.signal.aborted) setFailed(true); })
      .finally(() => clearTimeout(timer));
    const onTimeout = setTimeout(() => { if (!controller.signal.aborted) return; setFailed(true); }, 20100);
    return () => { controller.abort(); clearTimeout(timer); clearTimeout(onTimeout); };
  }, []);
  const report = JSON.stringify({ ...settings, ...(result ?? {}), checkFinished: Boolean(result), requestFailed: failed }, null, 2);
  const connected = settings.configured && settings.forwardedHeadersMatch && result?.organizerApiStatus === 200 && result.previewHttpStatus === 200 && result.previewBanner && !result.journalUnavailable;
  const instruction = !settings.previewSwitchEnabled ? "The running server does not have the journal preview switch. Restart Next.js with FF_DEV_JOURNAL_PREVIEW=1."
    : !settings.studioEnabled ? "The development Studio switch is off. Share the check results before changing settings."
    : !settings.organizerOriginMatches ? "The Studio origin does not exactly match port 3355. Share the check results before changing settings."
    : !settings.forwardedHeadersMatch ? "The request forwarding headers do not match the local preview. Share the check results."
    : failed ? "A read-only request failed or timed out. Keep Next.js running and use Run check again."
    : !result ? "Checking your existing browser session and the campaign preview…"
    : result.organizerApiStatus === 401 || result.organizerApiStatus === 403 ? "This browser is not signed into an authorized Studio session. Open Studio, sign in there, then return here and run the check again."
    : result.organizerApiStatus !== 200 ? "Studio is not responding successfully. Copy the check results for review."
    : result.journalUnavailable ? "Your preview is authorized, but journal records could not be loaded. Copy the check results for review."
    : !result.previewBanner ? "Studio sign-in works, but the campaign preview banner is missing. Copy the check results for a focused repair."
    : result.journalEntries === 0 ? "The preview connection works. There are no visible published updates. Open Studio and deliberately publish a test note to the local preview."
    : "The preview connection works and published journal content is present. Open the campaign preview below.";
  async function copy() {
    try { await navigator.clipboard.writeText(report); setCopied(true); }
    catch { setCopied(false); document.getElementById("journal-check-results")?.focus(); }
  }
  return <main className={styles.page}>
    <div className={styles.shell}>
      <header className={styles.header}><a href="/">FutureFunded</a><span>Local tools · Sandbox journal verification</span></header>
      <section className={styles.card} aria-labelledby="check-title">
        <p className={styles.eyebrow}>Organizer Studio / Campaign journal</p>
        <h1 id="check-title">{connected ? "Your preview is connected." : result || failed ? "Here’s what needs attention." : "Checking your journal preview…"}</h1>
        <p role="status" className={styles.instruction}>{instruction}</p>
        <dl className={styles.checks}>
          <div><dt>Preview switch on this server</dt><dd>{settings.previewSwitchEnabled ? "On" : "Off"}</dd></div>
          <div><dt>Studio origin and local settings</dt><dd>{settings.configured && settings.forwardedHeadersMatch ? "Ready" : "Needs attention"}</dd></div>
          <div><dt>Existing organizer session</dt><dd>{result ? result.organizerApiStatus === 200 ? "Authorized" : `HTTP ${result.organizerApiStatus}` : failed ? "Not confirmed" : "Checking…"}</dd></div>
          <div><dt>Campaign preview banner</dt><dd>{result ? result.previewBanner ? "Present" : "Missing" : failed ? "Not confirmed" : "Checking…"}</dd></div>
          <div><dt>Published journal notes</dt><dd>{result ? result.journalUnavailable ? "Unavailable" : result.journalEntries : failed ? "Not confirmed" : "Checking…"}</dd></div>
          <div><dt>Live-giving switch</dt><dd>{settings.liveGivingOff ? "Off" : "On — review configuration"}</dd></div>
        </dl>
        <nav className={styles.actions} aria-label="Diagnostic next actions">
          <a href={connected ? preview : studio}>{connected ? "Open campaign preview →" : "Open Studio →"}</a>
          <button type="button" onClick={() => location.reload()}>Run check again</button>
          <button type="button" onClick={() => void copy()}>{copied ? "Results copied" : "Copy check results"}</button>
        </nav>
        <details><summary>Check results to share</summary><pre id="journal-check-results" tabIndex={0}>{report}</pre></details>
        <p className={styles.note}>The diagnostic above sends GET requests only. It does not publish, send email, create a checkout, or change your data. Results contain no cookies, email addresses, or update text.</p>
        <SandboxJournalWorkflow enabled={Boolean(connected && settings.liveGivingOff)} />
      </section>
    </div>
  </main>;
}
