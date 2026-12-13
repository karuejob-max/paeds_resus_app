import { useState } from "react";
import { trpc } from "@/lib/trpc";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

const COURSE: Record<string, string> = { bls: "BLS", acls: "ACLS", pals: "PALS", nrp: "NRP" };
const PROGRAMME: Record<string, string> = { ierp: "IERP", nerp: "NERP", ilsp: "ILSP", aha_direct: "AHA Direct" };
const dayLabel = (iso: string) => new Date(`${iso}T12:00:00+03:00`).toLocaleDateString("en-GB", { weekday: "short", day: "numeric", month: "short", timeZone: "Africa/Nairobi" });

/** Life support progress: phase counts, Phase 3 days learners asked for, stage-completion emails and the Life Support exam. */
export default function AdminLifeSupportProgress() {
  const utils = trpc.useUtils();
  const overview = trpc.lifeSupportProgress.adminOverview.useQuery(undefined, { retry: false });
  const [showPreview, setShowPreview] = useState(false);
  const preview = trpc.lifeSupportProgress.previewCatchUp.useQuery(undefined, { enabled: showPreview, retry: false });
  const [showBank, setShowBank] = useState(false);
  const bank = trpc.lifeSupportProgress.examBank.useQuery(undefined, { enabled: showBank });
  const send = trpc.lifeSupportProgress.sendCatchUp.useMutation({
    onSuccess: r => { toast.success(`Sent ${r.sent}. Failed ${r.failed}. Skipped ${r.skipped}.`); void utils.lifeSupportProgress.invalidate(); },
    onError: e => toast.error(e.message),
  });
  const [sendAt, setSendAt] = useState("");
  const schedule = trpc.lifeSupportProgress.scheduleCatchUp.useMutation({
    onSuccess: r => { toast.success(r.catchUpAt ? "Catch-up scheduled." : "Scheduled catch-up cancelled."); void utils.lifeSupportProgress.adminOverview.invalidate(); },
    onError: e => toast.error(e.message),
  });
  const auto = trpc.lifeSupportProgress.setAutoStageEmails.useMutation({ onSuccess: () => utils.lifeSupportProgress.adminOverview.invalidate(), onError: e => toast.error(e.message) });
  const live = trpc.lifeSupportProgress.setExamLive.useMutation({ onSuccess: () => utils.lifeSupportProgress.adminOverview.invalidate(), onError: e => toast.error(e.message) });

  const o = overview.data;
  if (overview.isLoading) return <div className="p-8 flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>;
  if (!o) return <div className="p-8 text-muted-foreground">Could not load life support progress.</div>;
  const recipients = preview.data?.recipients ?? [];

  return (
    <div className="mx-auto w-full max-w-6xl px-4 pb-12 space-y-6">
      <h1 className="text-2xl font-bold">Life support progress</h1>

      <Card>
        <CardHeader><CardTitle className="text-base">Learners who have finished each phase</CardTitle><CardDescription>People, not enrolments. Cancelled enrolments and staff accounts are left out.</CardDescription></CardHeader>
        <CardContent className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-3">Course</th><th>Enrolled</th><th>Phase 1</th><th>Certificates to check</th><th>Phase 2</th><th>Phase 3</th><th>Final exam</th><th>Ready for Phase 3</th><th>Ready, no session</th></tr></thead>
            <tbody>
              {o.phaseCounts.filter(c => c.enrolled > 0).map(c => (
                <tr key={c.course} className="border-t"><td className="py-1 pr-3 font-medium">{COURSE[c.course]}</td><td>{c.enrolled}</td><td>{c.phase1}</td><td>{c.course === "bls" ? "–" : c.phase1AwaitingProof}</td><td>{c.phase2}</td><td>{c.phase3}</td><td>{c.course === "bls" ? "–" : c.finalExam}</td><td>{c.readyForPhase3}</td><td>{c.readyNoSession}</td></tr>
              ))}
            </tbody>
          </table>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle className="text-base">Phase 3 days learners asked for</CardTitle><CardDescription>{o.requests.learners} learner(s) waiting. Nothing is booked for them: when you create a hands-on session on one of these days, everyone who chose it gets an email with a link to book.</CardDescription></CardHeader>
        <CardContent className="overflow-x-auto">
          {o.requests.days.length ? (
            <table className="w-full text-sm">
              <thead><tr className="text-left text-muted-foreground"><th className="py-1 pr-3">Day</th><th>Learners</th><th>Courses</th><th>Morning / afternoon only</th><th>Who</th></tr></thead>
              <tbody>
                {o.requests.days.slice(0, 30).map(d => (
                  <tr key={d.date} className="border-t align-top"><td className="py-1 pr-3 whitespace-nowrap">{dayLabel(d.date)}</td><td>{d.learners}</td><td>{Object.entries(d.byCourse).map(([c, n]) => `${COURSE[c] ?? c} ${n}`).join(", ")}</td><td>{d.morning} / {d.afternoon}</td><td className="text-muted-foreground">{d.names.slice(0, 8).join(", ")}{d.names.length > 8 ? "…" : ""}</td></tr>
                ))}
              </tbody>
            </table>
          ) : <p className="text-sm text-muted-foreground">No requests yet.</p>}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Stage-completion emails</CardTitle>
          <CardDescription>
            {o.stageEmails.learnersEmailed} learner(s) emailed so far. Automatic emails for newly finished stages are{" "}
            <strong>{o.stageEmails.autoSince ? `on since ${new Date(o.stageEmails.autoSince).toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })}` : "off"}</strong>.
            Learners who switched off email or achievement notifications are never emailed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4 text-sm">
          <div className="rounded-md border p-3 space-y-2">
            <p>
              One-off catch-up email:{" "}
              <strong>{o.stageEmails.catchUpAt ? `set to go ${new Date(o.stageEmails.catchUpAt).toLocaleString("en-GB", { timeZone: "Africa/Nairobi", weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} (Nairobi)` : "not scheduled"}</strong>.
              {o.stageEmails.lastCatchUp ? ` Last sent ${new Date(o.stageEmails.lastCatchUp.at).toLocaleString("en-GB", { timeZone: "Africa/Nairobi" })}: ${o.stageEmails.lastCatchUp.sent} sent, ${o.stageEmails.lastCatchUp.failed} failed, ${o.stageEmails.lastCatchUp.skipped} skipped.` : ""}
            </p>
            <p className="text-muted-foreground">It is built from each learner's records at the moment it goes, and skips anyone already emailed.</p>
            <div className="flex flex-wrap items-center gap-2">
              <input type="datetime-local" className="rounded-md border px-2 py-1" value={sendAt} onChange={e => setSendAt(e.target.value)} aria-label="Send the catch-up at" />
              <Button variant="outline" disabled={!sendAt || schedule.isPending} onClick={() => schedule.mutate({ sendAt: new Date(sendAt).toISOString() })}>Schedule the catch-up</Button>
              {o.stageEmails.catchUpAt ? <Button variant="outline" disabled={schedule.isPending} onClick={() => schedule.mutate({ sendAt: null })}>Cancel the scheduled send</Button> : null}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => auto.mutate({ enabled: !o.stageEmails.autoSince })} disabled={auto.isPending}>
              {o.stageEmails.autoSince ? "Switch automatic emails off" : "Switch automatic emails on"}
            </Button>
            <Button variant="outline" onClick={() => setShowPreview(v => !v)}>{showPreview ? "Hide catch-up preview" : "Preview the one-off catch-up email"}</Button>
          </div>
          {showPreview ? (
            preview.isLoading ? <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Building the list…</p>
            : preview.data ? (
              <div className="space-y-3">
                <p><strong>{recipients.length}</strong> learner(s) would get it: {Object.entries(preview.data.byProgramme).filter(([, n]) => n > 0).map(([k, n]) => `${PROGRAMME[k] ?? k} ${n}`).join(", ") || "none"}.</p>
                <p className="text-muted-foreground">Not emailed: {preview.data.skippedFreeAccess} joined only during free access (no programme, purchase or waiver), {preview.data.skippedProgrammeUnpaid} on NERP or IERP with no instalment paid, {preview.data.skippedOptedOut} switched off emails, {preview.data.skippedAlreadySent} already emailed, {preview.data.skippedNoCompletedStage} with no finished stage.</p>
                {Object.entries(preview.data.samples).map(([k, sample]) => sample ? (
                  <details key={k} className="rounded-md border">
                    <summary className="cursor-pointer border-b p-2 font-medium">{PROGRAMME[k] ?? k} sample: {sample.subject}</summary>
                    <iframe title={`${PROGRAMME[k] ?? k} sample email`} srcDoc={sample.html} className="h-[420px] w-full" sandbox="" />
                  </details>
                ) : null)}
                <details><summary className="cursor-pointer">Recipient list</summary>
                  <ul className="mt-2 max-h-72 overflow-auto space-y-1">{recipients.map(r => <li key={r.userId}>{r.name || "(no name)"} ({PROGRAMME[r.programme] ?? r.programme}): {r.stages.join(", ")}{r.next ? ` → ${r.next.replace(/^https?:\/\/[^/]+/, "")}` : ""}</li>)}</ul>
                </details>
                <Button
                  disabled={!recipients.length || send.isPending}
                  onClick={() => { if (window.confirm(`Email ${recipients.length} learner(s) now? This cannot be undone.`)) send.mutate({ confirmRecipients: recipients.length }); }}
                >
                  {send.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : null}Send to {recipients.length} learner(s)
                </Button>
              </div>
            ) : <p className="text-muted-foreground">Could not build the preview.</p>
          ) : null}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-base">Life Support final exam (BLS, ACLS)</CardTitle>
          <CardDescription>
            For Life Support programme learners who do not need the AHA card. 20 questions drawn from the bank, 40 minutes, pass mark 84%, opens after Phase 2.
            It is <strong>{o.exam.live ? "open to learners" : "closed until the questions are clinically reviewed"}</strong>. {o.exam.attempts} attempt(s), {o.exam.passed} passed.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setShowBank(v => !v)}>{showBank ? "Hide questions" : "Review the questions"}</Button>
            <Button
              variant={o.exam.live ? "outline" : "default"}
              disabled={live.isPending}
              onClick={() => { if (o.exam.live || window.confirm("Open the exam to learners? Confirm you have reviewed every question and answer.")) live.mutate({ live: !o.exam.live }); }}
            >
              {o.exam.live ? "Close the exam" : "I have reviewed the questions: open the exam"}
            </Button>
          </div>
          {showBank && bank.data ? (
            <ol className="list-decimal pl-5 space-y-3">
              {bank.data.questions.map(q => (
                <li key={q.id}>
                  <p className="font-medium">[{q.course.toUpperCase()}] {q.stem}</p>
                  <ul className="pl-4">{q.options.map((op, i) => <li key={i} className={i === q.answer ? "text-emerald-700 font-medium" : ""}>{i === q.answer ? "✓ " : "· "}{op}</li>)}</ul>
                  <p className="text-muted-foreground">{q.explanation}</p>
                </li>
              ))}
            </ol>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
