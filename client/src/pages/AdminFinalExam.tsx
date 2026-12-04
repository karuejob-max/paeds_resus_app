import { useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { FOCUS_RING, useDeepLinkFocus } from "@/lib/deep-link";
import { useEvidenceOpener } from "@/lib/open-evidence";
import { trpc } from "@/lib/trpc";
import { FINAL_EXAM_COURSES, FINAL_EXAM_PASS_MARK, type FinalExamCourse } from "@shared/final-exam";

function ExamRow({ row, onDone }: { row: any; onDone: () => void }) {
  const focus = useDeepLinkFocus(true);
  const utils = trpc.useUtils();
  const evidence = useEvidenceOpener();
  const [reason, setReason] = useState("");
  const review = trpc.finalExam.review.useMutation({ onSuccess: () => { toast.success("Saved."); onDone(); }, onError: e => toast.error(e.message) });
  return (
    <Card id={`focus-exam-${row.id}`} className={focus === `exam-${row.id}` ? FOCUS_RING : ""}>
      <CardContent className="space-y-3 p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <p className="font-semibold">{row.userName || "Unnamed learner"} <span className="font-normal text-slate-500">{row.userEmail}</span></p>
            <p className="text-sm text-slate-600">{String(row.programType).toUpperCase()} final exam: {row.score}% ({row.source === "manual" ? "entered by an admin" : "uploaded by learner"})</p>
          </div>
          <Badge variant={row.status === "verified" ? "default" : row.status === "rejected" ? "destructive" : "secondary"}>{row.status}</Badge>
        </div>
        {row.hasCertificate ? (
          <>
            <Button size="sm" variant="outline" disabled={evidence.opening} onClick={() => evidence.open(async () => (await utils.finalExam.downloadUrl.fetch({ id: row.id })).url)}>Open certificate</Button>
            {evidence.error ? <p role="alert" className="text-sm text-red-700">{evidence.error}{evidence.fallbackUrl ? <> <a className="underline" href={evidence.fallbackUrl} target="_blank" rel="noreferrer">Open the file</a></> : null}</p> : null}
          </>
        ) : null}
        {row.status === "submitted" ? (
          <div className="space-y-2">
            <Textarea placeholder="Reason (required to reject)" value={reason} onChange={e => setReason(e.target.value)} />
            <div className="flex gap-2">
              <Button size="sm" disabled={review.isPending} onClick={() => review.mutate({ id: row.id, decision: "verified", reason: "" })}>Verify</Button>
              <Button size="sm" variant="destructive" disabled={review.isPending || !reason.trim()} onClick={() => review.mutate({ id: row.id, decision: "rejected", reason })}>Reject</Button>
            </div>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}

export default function AdminFinalExam() {
  const [course, setCourse] = useState<FinalExamCourse | "all">("all");
  const queue = trpc.finalExam.queue.useQuery({ programType: course === "all" ? undefined : course }, { retry: false });
  const utils = trpc.useUtils();
  const [userId, setUserId] = useState("");
  const [score, setScore] = useState("");
  const [manualCourse, setManualCourse] = useState<FinalExamCourse>("acls");
  const manual = trpc.finalExam.recordManual.useMutation({
    onSuccess: r => { toast.success(r.passed ? "Recorded as passed." : `Recorded. Below the ${FINAL_EXAM_PASS_MARK}% pass mark.`); setUserId(""); setScore(""); void queue.refetch(); void utils.adminStats.getPendingCounts.invalidate(); },
    onError: e => toast.error(e.message),
  });
  const rows = queue.data ?? [];
  const done = () => { void queue.refetch(); void utils.adminStats.getPendingCounts.invalidate(); };
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Final exam results</h1>
        <p className="mt-1 text-sm text-slate-600">The final AHA online exam each learner takes per course after hands-on training. Verify uploaded certificates or enter a score by hand. Pass mark {FINAL_EXAM_PASS_MARK}%.</p>
      </div>
      <Card>
        <CardContent className="grid gap-3 p-4 sm:grid-cols-5 sm:items-end">
          <label className="text-xs font-medium">Learner ID (from User 360)<Input inputMode="numeric" value={userId} onChange={e => setUserId(e.target.value.replace(/\D/g, ""))} className="mt-1" /></label>
          <label className="text-xs font-medium">Course
            <select className="mt-1 h-9 w-full rounded-md border bg-background px-2 text-sm" value={manualCourse} onChange={e => setManualCourse(e.target.value as FinalExamCourse)}>
              {FINAL_EXAM_COURSES.map(c => <option key={c} value={c}>{c.toUpperCase()}</option>)}
            </select>
          </label>
          <label className="text-xs font-medium">Score (%)<Input inputMode="numeric" value={score} onChange={e => setScore(e.target.value.replace(/\D/g, "").slice(0, 3))} className="mt-1" /></label>
          <Button disabled={!userId || score === "" || Number(score) > 100 || manual.isPending} onClick={() => manual.mutate({ userId: Number(userId), programType: manualCourse, score: Number(score) })}>Enter score</Button>
        </CardContent>
      </Card>
      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by course">
        {(["all", ...FINAL_EXAM_COURSES] as const).map(c => <Button key={c} size="sm" variant={course === c ? "default" : "outline"} aria-pressed={course === c} onClick={() => setCourse(c)}>{c === "all" ? "All" : c.toUpperCase()}</Button>)}
      </div>
      {queue.isLoading ? <p className="text-sm text-slate-500">Loading…</p> : rows.length === 0 ? <p className="text-sm text-slate-500">No final exam results yet.</p> : rows.map(row => <ExamRow key={row.id} row={row} onDone={done} />)}
    </div>
  );
}
