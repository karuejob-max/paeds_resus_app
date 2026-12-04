import { useState } from "react";
import { toast } from "sonner";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { AHA_FINAL_EXAM_URL, FINAL_EXAM_PASS_MARK, finalExamPassed, type FinalExamCourse } from "@shared/final-exam";

type Draft = { fileName: string; contentType: "application/pdf" | "image/jpeg" | "image/png"; dataBase64: string };

/** After hands-on training the learner takes the final online exam; this records the score and certificate. */
export function FinalExamCard({ programType }: { programType: FinalExamCourse }) {
  const utils = trpc.useUtils();
  const records = trpc.finalExam.myRecords.useQuery(undefined, { retry: false });
  const [score, setScore] = useState("");
  const [file, setFile] = useState<Draft | null>(null);
  const submit = trpc.finalExam.submit.useMutation({
    onSuccess: async () => { toast.success("Final exam result sent for verification."); setScore(""); setFile(null); await utils.finalExam.myRecords.invalidate(); },
    onError: error => toast.error(error.message || "Could not record the final exam."),
  });
  const eligibility = trpc.finalExam.myEligibility.useQuery(undefined, { retry: false });
  const mine = records.data?.find(r => r.programType === programType);
  const value = Number(score);
  const canSend = score !== "" && Number.isFinite(value) && finalExamPassed(value) && !!file && !submit.isPending;
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (f.size === 0 || f.size > 10 * 1024 * 1024) return toast.error("The file must be between 1 byte and 10 MB.");
    if (!["application/pdf", "image/jpeg", "image/png"].includes(f.type)) return toast.error("Choose a PDF, JPG, or PNG file.");
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" && setFile({ fileName: f.name, contentType: f.type as Draft["contentType"], dataBase64: reader.result });
    reader.readAsDataURL(f);
  };
  if (eligibility.isLoading) return null;
  if (!eligibility.data?.[programType]) {
    return (
      <Card id={`final-exam-${programType}`}>
        <CardHeader><CardTitle className="text-base">{programType.toUpperCase()} final online exam</CardTitle></CardHeader>
        <CardContent className="text-sm text-slate-600">Locked. It opens when you finish Phase 2 (online simulations) for this course. Your instructor can also record your hands-on megacode score, which is enough for your Paeds Resus certificate.</CardContent>
      </Card>
    );
  }
  return (
    <Card id={`final-exam-${programType}`}>
      <CardHeader><CardTitle className="text-base">{programType.toUpperCase()} final online exam</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        <p className="text-slate-600">After your hands-on training, take the final exam on the AHA eLearning site, then record your score and certificate here. Pass mark: {FINAL_EXAM_PASS_MARK}%.</p>
        <a className="inline-flex items-center rounded-md bg-indigo-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-800" href={AHA_FINAL_EXAM_URL} target="_blank" rel="noreferrer">Take the AHA final exam</a>
        {mine?.status === "verified" ? <p className="font-medium text-emerald-700">Verified: {mine.score}%.</p> : null}
        {mine?.status === "submitted" ? <p className="font-medium text-amber-700">Sent: {mine.score}%. Waiting for verification.</p> : null}
        {mine?.status === "rejected" ? <p role="alert" className="text-red-700">Not accepted{mine.rejectionReason ? `: ${mine.rejectionReason}` : "."} Please send it again.</p> : null}
        {mine?.status !== "verified" ? (
          <div className="space-y-2">
            <label className="block text-xs font-medium">Your score (%)<Input inputMode="numeric" value={score} onChange={e => setScore(e.target.value.replace(/\D/g, "").slice(0, 3))} className="mt-1 max-w-[8rem]" /></label>
            {score !== "" && Number.isFinite(value) && !finalExamPassed(value) ? <p className="text-xs text-amber-800">Below {FINAL_EXAM_PASS_MARK}%. Retake the exam, then record the new result.</p> : null}
            <label className="block text-xs font-medium">Exam certificate (PDF, JPG or PNG)<Input type="file" accept="application/pdf,image/jpeg,image/png" onChange={e => pick(e.target.files?.[0])} className="mt-1" /></label>
            <Button size="sm" disabled={!canSend} onClick={() => file && submit.mutate({ programType, score: value, certificate: file })}>{submit.isPending ? "Sending…" : "Send for verification"}</Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
