import { useState } from "react";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";
import { BLS_SKILLS_STATIONS } from "@shared/bls-skills-checklist";
import { ACLS_SKILLS_STATIONS } from "@shared/acls-skills-checklist";
import { MAX_HANDS_ON_VIDEO_BYTES } from "@shared/code-ready-handson";

/** Where an instructor runs a Code Ready hands-on day, and where Lead Instructors and admins review sampled days. */
export default function CodeReadyInstructor() {
  const q = trpc.codeReady.instructorDays.useQuery(undefined, { retry: false });
  const [dayId, setDayId] = useState<number | null>(null);
  if (q.isLoading) return <div className="flex justify-center p-10"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>;
  if (q.error) return <p className="p-6 text-muted-foreground">{q.error.message}</p>;
  const data = q.data!;
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-4">
      <h1 className="text-2xl font-semibold">Hands-on days</h1>
      <Card>
        <CardHeader><CardTitle className="text-base">Your days</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {data.days.length === 0 ? <p className="text-muted-foreground">No days assigned to you.</p> : null}
          {data.days.map((d) => (
            <div key={d.id} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
              <span>{d.teamName}: {d.scheduledFor ? new Date(d.scheduledFor).toLocaleString() : "no date"} at {d.venue}</span>
              <Button size="sm" variant="outline" onClick={() => setDayId(d.id)}>Open</Button>
            </div>
          ))}
        </CardContent>
      </Card>
      {dayId ? <Day key={dayId} dayId={dayId} /> : null}
      {data.reviewer ? <Reviews /> : null}
    </div>
  );
}

function Day({ dayId }: { dayId: number }) {
  const q = trpc.codeReady.dayDetail.useQuery({ dayId }, { retry: false });
  if (q.error) return <p className="text-sm text-destructive">{q.error.message}</p>;
  if (!q.data) return <Loader2 className="h-5 w-5 animate-spin" aria-label="Loading" />;
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-semibold">{q.data.teamName}</h2>
      <p className="text-sm text-muted-foreground">Tick a skill only if you saw it done. Tell each learner you are recording, and film only compressions and the team run: no patients.</p>
      {q.data.learners.map((l) => <Learner key={l.userId} dayId={dayId} learner={l} canSign={q.data!.yours} />)}
    </div>
  );
}

type LearnerRow = { userId: number; name: string; track?: "code_ready" | "bls_only"; guest?: boolean; cards?: { bls: boolean; acls: boolean; readiness: "no_card" | "paid_in_time" | "paid_late" | "balance_due" }; blsMarks: Record<string, boolean>; aclsMarks: Record<string, boolean>; hasVideo: boolean; signedOff: boolean; blocks: string[] };

const readFile = (file: File) => new Promise<string>((resolve, reject) => {
  const r = new FileReader();
  r.onload = () => resolve(String(r.result));
  r.onerror = () => reject(new Error("Could not read that file."));
  r.readAsDataURL(file);
});

function Learner({ dayId, learner, canSign }: { dayId: number; learner: LearnerRow; canSign: boolean }) {
  const utils = trpc.useUtils();
  const [open, setOpen] = useState(false);
  const [bls, setBls] = useState<Record<string, boolean>>(learner.blsMarks);
  const [acls, setAcls] = useState<Record<string, boolean>>(learner.aclsMarks);
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState("");
  const refresh = () => utils.codeReady.dayDetail.invalidate({ dayId });
  const save = trpc.codeReady.saveAssessment.useMutation({ onSuccess: () => { setFile(null); void refresh(); } });
  const sign = trpc.codeReady.signOffLearner.useMutation({ onSuccess: refresh });
  const submit = async () => {
    setFileError("");
    if (file && file.size > MAX_HANDS_ON_VIDEO_BYTES) return setFileError("The video must be under 25 MB.");
    const video = file ? { contentType: file.type, dataBase64: await readFile(file) } : undefined;
    save.mutate({ dayId, learnerId: learner.userId, blsMarks: bls, aclsMarks: acls, video });
  };
  const list = (title: string, stations: readonly { id: string; title: string; items: { id: string; text: string }[] }[], marks: Record<string, boolean>, set: (m: Record<string, boolean>) => void) => (
    <div className="space-y-2">
      <p className="font-semibold">{title}</p>
      {stations.map((s) => (
        <fieldset key={s.id}>
          <legend className="font-medium">{s.title}</legend>
          {s.items.map((i) => (
            <label key={i.id} className="flex min-h-9 items-start gap-2">
              <input type="checkbox" className="mt-1 h-4 w-4" checked={!!marks[i.id]} disabled={!canSign || learner.signedOff} onChange={(e) => set({ ...marks, [i.id]: e.target.checked })} />
              <span>{i.text}</span>
            </label>
          ))}
        </fieldset>
      ))}
    </div>
  );
  return (
    <Card>
      <CardHeader className="flex flex-row items-center justify-between gap-2">
        <div>
          <CardTitle className="text-base">{learner.name}{learner.track === "bls_only" ? " (BLS only)" : ""}{learner.guest ? " (joined this day)" : ""}</CardTitle>
          <CardDescription>{learner.signedOff ? "Signed off" : learner.blocks.length ? learner.blocks.join(". ") : "Ready to sign off"}</CardDescription>
          {learner.cards && learner.cards.readiness !== "no_card" ? (
            <p className="mt-1 text-xs" data-testid="card-flag">
              AHA {[learner.cards.bls && "BLS", learner.cards.acls && "ACLS"].filter(Boolean).join(" and ")} card:{" "}
              {learner.cards.readiness === "paid_in_time" ? "full fee in on time" : learner.cards.readiness === "paid_late" ? "full fee came less than 3 weeks before the day, so the card may not be ordered in time" : "balance still due, do not order"}. Issue only after they pass the AHA skills test.
            </p>
          ) : null}
        </div>
        <div className="flex items-center gap-2">
          {learner.hasVideo ? <Badge variant="outline">Video saved</Badge> : null}
          <Button size="sm" variant="outline" onClick={() => setOpen((v) => !v)}>{open ? "Close" : "Checklists"}</Button>
        </div>
      </CardHeader>
      {open ? (
        <CardContent className="space-y-3 text-sm">
          {list("BLS", BLS_SKILLS_STATIONS as never, bls, setBls)}
          {learner.track === "bls_only" ? null : list("ACLS", ACLS_SKILLS_STATIONS, acls, setAcls)}
          {canSign && !learner.signedOff ? (
            <>
              <div>
                <Label htmlFor={`video-${learner.userId}`}>Short video (under 25 MB)</Label>
                <Input id={`video-${learner.userId}`} type="file" accept="video/mp4,video/quicktime,video/webm" capture="environment" onChange={(e) => setFile(e.target.files?.[0] ?? null)} />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button onClick={() => void submit()} disabled={save.isPending}>{save.isPending ? "Saving" : "Save checklist"}</Button>
                <Button variant="secondary" onClick={() => sign.mutate({ dayId, learnerId: learner.userId })} disabled={sign.isPending || save.isPending || learner.blocks.length > 0}>{learner.track === "bls_only" ? "Sign off BLS" : "Sign off BLS and ACLS"}</Button>
              </div>
              {[fileError, save.error?.message, sign.error?.message].filter(Boolean).map((m) => <p key={m} className="text-destructive" role="alert">{m}</p>)}
            </>
          ) : null}
        </CardContent>
      ) : null}
    </Card>
  );
}

const thisMonth = () => new Date().toISOString().slice(0, 7);

function Reviews() {
  const utils = trpc.useUtils();
  const [month, setMonth] = useState(thisMonth);
  const q = trpc.codeReady.reviewQueue.useQuery({ month });
  const [dayId, setDayId] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const videos = trpc.codeReady.dayVideos.useQuery({ dayId: dayId ?? 0 }, { enabled: dayId !== null, retry: false });
  const record = trpc.codeReady.recordReview.useMutation({ onSuccess: () => { setDayId(null); setNote(""); void utils.codeReady.reviewQueue.invalidate(); } });
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Monthly review sample</CardTitle>
        <CardDescription>A fifth of the month's days. A failed review stops that instructor signing anyone off until an admin lifts it.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <Input type="month" aria-label="Month" value={month} onChange={(e) => e.target.value && setMonth(e.target.value)} />
        {q.data?.length === 0 ? <p className="text-muted-foreground">Nothing to review for this month.</p> : null}
        {(q.data ?? []).map((r) => (
          <div key={r.dayId} className="flex flex-wrap items-center justify-between gap-2 rounded border p-2">
            <span>{r.teamName}, run by {r.instructorName}</span>
            <span className="flex gap-2">
              {r.outcome ? <Badge variant={r.outcome === "pass" ? "outline" : "destructive"}>{r.outcome === "pass" ? "Passed" : "Failed"}</Badge> : null}
              <Button size="sm" variant="outline" onClick={() => setDayId(r.dayId)}>Review</Button>
            </span>
          </div>
        ))}
        {dayId !== null ? (
          <div className="space-y-2 rounded border p-2">
            <Day dayId={dayId} />
            <ul>{(videos.data ?? []).map((v) => <li key={v.userId}><a className="underline" href={v.url} target="_blank" rel="noreferrer">Watch {v.name}'s video</a></li>)}</ul>
            <Input aria-label="Review note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note (needed if it fails)" />
            <div className="flex gap-2">
              <Button size="sm" onClick={() => record.mutate({ dayId, outcome: "pass", note: note || undefined })} disabled={record.isPending}>Pass</Button>
              <Button size="sm" variant="destructive" onClick={() => record.mutate({ dayId, outcome: "fail", note })} disabled={record.isPending || !note.trim()}>Fail</Button>
            </div>
            {record.error ? <p className="text-destructive" role="alert">{record.error.message}</p> : null}
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
