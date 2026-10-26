"use client";
import { useEffect, useRef, useState } from "react";
import { API, PREVIEW, STORAGE, SANDBOX_TITLE, sandboxEntry, readCheckpoint, persisted, canMutate, assertOwned, requireCheck, type Checkpoint } from "./sandbox-journal-protocol";
import styles from "./SandboxJournalWorkflow.module.css";

type Report = { result: "PASS" | "STOP"; stage: string; checks: string[]; finalState?: "draft"; reason?: string; visualEvidence?: string };
export function SandboxJournalWorkflow({ enabled }: { enabled: boolean }) {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("Ready to check the existing Sandbox workflow check note.");
  const [report, setReport] = useState<Report | null>(null);
  const [resume, setResume] = useState(false);
  const [frameUrl, setFrameUrl] = useState("");
  const [copied, setCopied] = useState(false);
  const lock = useRef(false);
  const frame = useRef<HTMLIFrameElement>(null);
  const frameWaiter = useRef<{resolve:()=>void;reject:(error:Error)=>void;id:string;timer:ReturnType<typeof setTimeout>} | null>(null);
  const deadline = useRef(0);
  useEffect(() => {
    try {
      const saved = readCheckpoint(sessionStorage.getItem(STORAGE));
      if (saved?.phase === "complete") setMessage("This tab already completed the check. No additional publication will run.");
      else if (saved) { setResume(true); setMessage("An earlier check is incomplete. Resume uses that same note; it will not publish a second time."); }
    } catch { setMessage("Saved browser state could not be read. No publication will run."); }
    return () => {
      if (frameWaiter.current) { clearTimeout(frameWaiter.current.timer); frameWaiter.current.reject(new Error("VIEW_CLOSED")); frameWaiter.current=null; }
    };
  }, []);
  useEffect(() => {
    if (!busy) return;
    const prevent = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", prevent);
    return () => window.removeEventListener("beforeunload", prevent);
  }, [busy]);
  function save(checkpoint: Checkpoint) {
    const text=JSON.stringify(checkpoint);
    sessionStorage.setItem(STORAGE,text);
    requireCheck(sessionStorage.getItem(STORAGE)===text,"CHECKPOINT_NOT_SAVED");
  }
  async function request(url: string, options: RequestInit = {}) {
    requireCheck(location.origin === "http://127.0.0.1:3355", "LOCAL_ORIGIN_REQUIRED");
    requireCheck(Date.now() < deadline.current, "WORKFLOW_DEADLINE");
    return fetch(url, { ...options, credentials: options.credentials ?? "same-origin", cache: "no-store", redirect: "error", signal: AbortSignal.timeout(Math.max(1, Math.min(20000, deadline.current-Date.now()))) });
  }
  async function readEntry() {
    const response=await request(API);
    requireCheck(response.status===200,"ORGANIZER_ACCESS_UNAVAILABLE");
    return sandboxEntry(await response.json());
  }
  async function mutate(action: "publish" | "unpublish", checkpoint: Checkpoint) {
    const version=checkpoint.originalVersion+(action==="unpublish"?1:0);
    const url=`${API}/${checkpoint.id}`;
    requireCheck(canMutate(url,action,version,checkpoint),"UNAPPROVED_MUTATION");
    const response=await request(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action,version})});
    requireCheck(response.status===200,"MUTATION_NOT_CONFIRMED");
    const body=await response.json();
    requireCheck(body.version===version+1,"UNEXPECTED_MUTATION_VERSION");
  }
  async function documentAt(url:string, anonymous=false) {
    const response=await request(url,{credentials:anonymous?"omit":"same-origin"});
    requireCheck(response.status===200,"CAMPAIGN_READ_FAILED");
    return new DOMParser().parseFromString(await response.text(),"text/html");
  }
  function hasNote(doc:Document,id:string) { return Boolean(doc.querySelector(`[data-season-journal] [data-dispatch-id="${id}"]`)); }
  async function verifyPrivate(checkpoint:Checkpoint) {
    const [ordinary,anonymous]=await Promise.all([documentAt("/c/connect-atx-elite"),documentAt(PREVIEW,true)]);
    requireCheck(!hasNote(ordinary,checkpoint.id),"NOTE_VISIBLE_ON_ORDINARY_CAMPAIGN");
    requireCheck(!hasNote(anonymous,checkpoint.id)&&!anonymous.querySelector('[aria-label="Organizer journal preview"]'),"NOTE_VISIBLE_WITHOUT_ORGANIZER_SESSION");
    checkpoint.publicHidden=true;checkpoint.anonymousHidden=true;save(checkpoint);
  }
  async function evidence(checkpoint:Checkpoint) {
    const url=`${PREVIEW}&journalCheck=${checkpoint.run}`;
    const doc=await documentAt(url);
    requireCheck(Boolean(doc.querySelector('[aria-label="Organizer journal preview"]'))&&hasNote(doc,checkpoint.id),"PUBLISHED_NOTE_MISSING_FROM_PREVIEW");
    await new Promise<void>((resolve,reject)=>{
      const timer=setTimeout(()=>{frameWaiter.current=null;reject(new Error("VISUAL_PREVIEW_TIMEOUT"));},Math.max(1,Math.min(25000,deadline.current-Date.now())));
      frameWaiter.current={resolve,reject,id:checkpoint.id,timer};setFrameUrl(url);
    });
    checkpoint.previewVerified=true;save(checkpoint);
  }
  function loadedFrame() {
    const waiter=frameWaiter.current;
    if (!waiter) return;
    try {
      const doc=frame.current?.contentDocument;
      requireCheck(doc&&hasNote(doc,waiter.id),"VISUAL_NOTE_MISSING");
      const target=doc.querySelector(`[data-dispatch-id="${waiter.id}"]`);
      requireCheck(target?.textContent?.includes(SANDBOX_TITLE),"VISUAL_NOTE_MISMATCH");
      doc.querySelector('[data-season-journal]')?.scrollIntoView({block:"start",behavior:"instant"});
      clearTimeout(waiter.timer);frameWaiter.current=null;waiter.resolve();
    } catch { clearTimeout(waiter.timer);frameWaiter.current=null;waiter.reject(new Error("VISUAL_PREVIEW_FAILED")); }
  }
  async function run() {
    if(lock.current||!enabled)return;
    deadline.current=Date.now()+90000;
    lock.current=true;setBusy(true);setReport(null);setCopied(false);
    let stage="PREFLIGHT";
    const checks:string[]=[];
    let checkpoint:Checkpoint|null=null;
    try {
      checkpoint=readCheckpoint(sessionStorage.getItem(STORAGE));
      if(checkpoint?.phase==="complete") {setMessage("This check already passed. No additional publication was requested.");return;}
      let entry=await readEntry();
      if(!checkpoint) {
        checkpoint=persisted(entry);save(checkpoint);
        stage="PUBLISH";setMessage("Publishing only Sandbox workflow check to the local preview…");
        await mutate("publish",checkpoint);
        checkpoint.phase="published";save(checkpoint);
      }
      entry=await readEntry();assertOwned(entry,checkpoint);
      if(entry.status==="draft"&&entry.version===checkpoint.originalVersion+2) {
        requireCheck(checkpoint.previewVerified&&checkpoint.publicHidden&&checkpoint.anonymousHidden,"CLEANUP_FINISHED_BUT_VISUAL_CHECK_INCOMPLETE");
      } else {
        requireCheck(entry.status==="published"&&entry.version===checkpoint.originalVersion+1,"PUBLICATION_STATE_UNCONFIRMED_NO_RETRY");
        checks.push("The designated test note is published under its expected version.");
        stage="VERIFY_VISIBILITY";setMessage("Checking the signed-in preview and keeping the note out of ordinary and signed-out views…");
        await verifyPrivate(checkpoint);
        checks.push("The test note is absent from the ordinary campaign and anonymous preview.");
        if(!checkpoint.previewVerified) {
          stage="CAPTURE_PREVIEW";setMessage("Loading the actual journal for visual evidence…");
          await evidence(checkpoint);
        }
        checks.push("The actual campaign journal displayed the matching test note.");
        checkpoint.phase="unpublish_requested";save(checkpoint);
        stage="UNPUBLISH";setMessage("Returning the test note to its original private-draft state…");
        await mutate("unpublish",checkpoint);
      }
      stage="VERIFY_CLEANUP";
      entry=await readEntry();assertOwned(entry,checkpoint);
      requireCheck(entry.status==="draft"&&entry.version===checkpoint.originalVersion+2,"DRAFT_RESTORE_NOT_CONFIRMED");
      const refreshed=await documentAt(`${PREVIEW}&journalCheck=${checkpoint.run}-after`);
      requireCheck(!hasNote(refreshed,checkpoint.id),"NOTE_STILL_VISIBLE_AFTER_UNPUBLISH");
      requireCheck(checkpoint.previewVerified&&checkpoint.publicHidden&&checkpoint.anonymousHidden,"INCOMPLETE_PASS_REFUSED");
      checks.push("Unpublish returned the same note to draft; a fresh campaign response no longer contains it.");
      checkpoint.phase="complete";save(checkpoint);
      setResume(false);setMessage("PASS: Published → visible in local preview → unpublished → absent after reload. The test note is back in draft.");
      setReport({result:"PASS",stage:"COMPLETE",checks,finalState:"draft",visualEvidence:frameUrl||frame.current?"Journal view loaded before cleanup; the test note is now unpublished.":"Visual evidence was verified in the earlier tab session."});
    } catch(error) {
      const safe=error instanceof Error&&/^[A-Z_]{3,90}$/.test(error.message)?error.message:"REQUEST_OR_BROWSER_FAILURE";
      let cleaned = false;
      // Only a confirmed publication of the unchanged designated note may be cleaned up.
      // Ambiguous POST results are reconciled on Resume, never blindly retried here.
      if(checkpoint?.phase === "published") {
        deadline.current=Date.now()+40000;
        try {
          const current = await readEntry(); assertOwned(current,checkpoint);
          if(current.status === "published" && current.version === checkpoint.originalVersion + 1) {
            checkpoint.phase="unpublish_requested";save(checkpoint);
            await mutate("unpublish",checkpoint);
            const restored = await readEntry();
            const fresh = await documentAt(`${PREVIEW}&journalCheck=${checkpoint.run}-cleanup`);
            cleaned = restored.id === checkpoint.id && restored.status === "draft" && restored.version === checkpoint.originalVersion+2 && !hasNote(fresh,checkpoint.id);
          }
        } catch { /* Keep the checkpoint for explicit reconciliation. */ }
      }
      setResume(Boolean(checkpoint) && !cleaned);
      setMessage(cleaned ? "STOP: The check did not finish, but the test note was returned to draft and removed from the fresh preview. Copy the report for review."
        : checkpoint ? "STOP: No automatic retry or new publication will run. Keep this tab open and use Resume check to inspect the saved note and complete cleanup." : "STOP: The designated test note or organizer session could not be verified. No publication was requested.");
      setReport({result:"STOP",stage,checks,reason:safe,...(cleaned?{finalState:"draft" as const}:{})});
    } finally {lock.current=false;setBusy(false);}
  }
  async function copy() { if(!report)return;try{await navigator.clipboard.writeText(JSON.stringify(report,null,2));setCopied(true);}catch{document.getElementById("sandbox-journal-report")?.focus();} }
  return <section className={styles.section} aria-labelledby="sandbox-journal-title">
    <h2 id="sandbox-journal-title">Run the sandbox journal check.</h2>
    <p>Checks only the existing <strong>Sandbox workflow check</strong> note. It publishes to the private local preview, verifies visibility, then unpublishes and verifies removal. No new note, email or payment is created.</p>
    <p className={styles.progress} role="status">{message}</p>
    <button type="button" disabled={!enabled||busy||report?.result==="PASS"} onClick={()=>void run()}>{busy?"Checking…":resume?"Resume check":"Run sandbox journal check"}</button>
    <button type="button" disabled={!report||busy} onClick={()=>void copy()}>{copied?"Report copied":"Copy workflow report"}</button>
    {!enabled&&<p>First complete the read-only checks above with an authorized organizer session and live giving off.</p>}
    {frameUrl&&<div className={styles.evidence}><strong>Journal view captured before cleanup</strong><p>{report?.result==="PASS"?"The note shown below has now been returned to draft. This loaded view is visual evidence from before cleanup, not the current campaign state.":"This is the journal loaded during the check. Keep the tab open until cleanup is confirmed."}</p><iframe ref={frame} onLoad={loadedFrame} title="Journal visual evidence from the sandbox check" src={frameUrl} tabIndex={-1} className={styles.frame}/></div>}
    {report&&<details open><summary>Workflow result</summary><pre id="sandbox-journal-report" tabIndex={0}>{JSON.stringify(report,null,2)}</pre></details>}
  </section>;
}
