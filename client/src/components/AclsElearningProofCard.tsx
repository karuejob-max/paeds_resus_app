import { useEffect, useState } from "react";
import { ExternalLink, CheckCircle2, Upload, Loader2, AlertTriangle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";
import { toast } from "sonner";
import { AHA_ELEARNING_URL, AHA_PREWORK_PASS_MARK, ahaPreworkCourseTitle, ahaPreworkSteps, hasPassMark, preworkScorePasses, type AhaPreworkProgram } from "@shared/aha-prework";

type DocumentType = "video_prework" | "precourse_assessment_screenshot";
type Draft = { fileName: string; contentType: "application/pdf" | "image/jpeg" | "image/png"; dataBase64: string };
const emptyFiles: Record<DocumentType, Draft | null> = { video_prework: null, precourse_assessment_screenshot: null };

/** The numbered steps a learner follows on elearning.heart.org. Shared by every pathway (self-pay, NERP, ILSP, IERP). */
export function AhaPreworkSteps({ programType }: { programType: AhaPreworkProgram }) {
  return (
    <div className="space-y-2 rounded-lg border border-indigo-100 bg-white p-3">
      <p className="text-sm font-medium text-slate-900">Your next step: the AHA prework for {programType.toUpperCase()}</p>
      <ol className="list-decimal space-y-1 pl-5 text-xs text-slate-700">
        {ahaPreworkSteps(programType).map(step => <li key={step}>{step}</li>)}
      </ol>
      <a className="inline-flex items-center gap-1 rounded-md bg-indigo-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-indigo-800" href={AHA_ELEARNING_URL} target="_blank" rel="noreferrer">Open elearning.heart.org <ExternalLink className="h-3 w-3" /></a>
    </div>
  );
}

/** Live pass-mark feedback under the score box. */
export function PreworkScoreNote({ programType, score }: { programType: AhaPreworkProgram; score: string }) {
  if (!hasPassMark(programType) || score === "") return null;
  const value = Number(score);
  if (!Number.isFinite(value)) return null;
  return preworkScorePasses(programType, value)
    ? <p className="mt-1 text-xs text-emerald-700">That meets the {AHA_PREWORK_PASS_MARK}% pass mark.</p>
    : <p className="mt-1 flex items-start gap-1 text-xs text-amber-800"><AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />Below {AHA_PREWORK_PASS_MARK}%. Retake the Precourse Self-Assessment on elearning.heart.org and enter the new score. Phase 1 is not complete until you pass.</p>;
}

export function AclsElearningProofCard({ compact = false, programType = "acls" }: { compact?: boolean; programType?: AhaPreworkProgram }) {
  const utils = trpc.useUtils();
  const { data, isLoading } = trpc.courses.getElearningProofStatus.useQuery({ programType }, { retry: false });
  const [files, setFiles] = useState<Record<DocumentType, Draft | null>>(emptyFiles);
  const [score, setScore] = useState("");
  const submit = trpc.courses.submitElearningProofFiles.useMutation({
    onSuccess: async (result) => { toast.success(result.message); setFiles(emptyFiles); setScore(""); await utils.courses.getElearningProofStatus.invalidate({ programType }); },
    onError: (error) => toast.error(error.message || "Could not submit the Life Support evidence."),
  });
  useEffect(() => {
    if (data && typeof window !== "undefined" && window.location.hash === `#aha-prework-${programType}`) document.getElementById(`aha-prework-${programType}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [data, programType]);
  if (isLoading || !data) return null;
  const readyToUpload = data.eligibleToUpload && (!data.alreadySubmitted || data.rejected);
  const handleFile = (documentType: DocumentType, file: File | undefined) => {
    if (!file) return;
    if (file.size === 0 || file.size > 10 * 1024 * 1024) return toast.error("Each file must be between 1 byte and 10 MB.");
    const allowed = ["application/pdf", "image/jpeg", "image/png"] as const;
    if (!(allowed as readonly string[]).includes(file.type)) return toast.error("Choose a PDF, JPG, or PNG file.");
    const reader = new FileReader();
    reader.onload = () => typeof reader.result === "string" && setFiles(current => ({ ...current, [documentType]: { fileName: file.name, contentType: file.type as Draft["contentType"], dataBase64: reader.result } }));
    reader.onerror = () => toast.error("Could not read that file.");
    reader.readAsDataURL(file);
  };
  const labels: Record<DocumentType, string> = {
    precourse_assessment_screenshot: "Your Precourse Self-Assessment score (screenshot or PDF)",
    video_prework: `"${ahaPreworkCourseTitle(programType)}" Completion Certificate`,
  };
  const scoreNumber = Number(score);
  const scoreOk = score !== "" && Number.isFinite(scoreNumber) && scoreNumber >= 0 && scoreNumber <= 100 && preworkScorePasses(programType, scoreNumber);
  const complete = data.alreadySubmitted && !data.rejected;
  const statusLabel: Record<string, string> = {
    not_submitted: "Not submitted",
    saved_not_submitted: "Evidence saved, not submitted",
    submitted_pending_review: "Submitted — pending review",
    verified: "Verified",
    rejected: "Rejected — correction required",
    blocked_bls_prerequisite: "Blocked — BLS cognitive prerequisite",
  };
  const statusTone = data.evidenceState === "verified" || data.evidenceState === "submitted_pending_review" ? "border-emerald-200 bg-emerald-50 text-emerald-800" : data.evidenceState === "rejected" || data.evidenceState === "blocked_bls_prerequisite" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-200 bg-slate-50 text-slate-800";
  return <Card id={`aha-prework-${programType}`} className={`scroll-mt-24 ${compact ? "border-blue-200 bg-blue-50/40" : "border-indigo-200 bg-indigo-50/30"}`}>
    <CardHeader className="pb-3"><CardTitle className="flex items-center gap-2 text-base">{complete ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Upload className="h-5 w-5 text-indigo-700" />}{programType.toUpperCase()} Phase 1: AHA prework</CardTitle></CardHeader>
    <CardContent className="space-y-3 text-sm">
      {!complete ? <AhaPreworkSteps programType={programType} /> : null}
      <p className={`rounded border p-2 text-xs font-semibold ${statusTone}`}>Status: {statusLabel[data.evidenceState] ?? "Evidence status unavailable"}</p>
      <p className="text-xs text-slate-600">{data.guidance}</p>
      {data.precourseAssessmentScore != null ? <p className="rounded border border-emerald-200 bg-emerald-50 p-2 text-xs text-emerald-800">Recorded score: <strong>{data.precourseAssessmentScore}%</strong>{data.hasPrecourseAssessmentScreenshot ? " · evidence on file" : ""}</p> : null}
      {readyToUpload ? (
        <>
          <label className="block max-w-xs text-xs font-medium">Your Precourse Self-Assessment score (%)
            <Input className="mt-1 bg-white" type="number" inputMode="numeric" min="0" max="100" value={score} onChange={event => setScore(event.target.value)} placeholder="e.g. 84" />
            <PreworkScoreNote programType={programType} score={score} />
          </label>
          <div className="grid gap-2 sm:grid-cols-2">{(Object.keys(labels) as DocumentType[]).map(documentType => <label key={documentType} className="cursor-pointer rounded border border-dashed border-indigo-300 bg-white p-3 text-xs hover:bg-indigo-50"><span className="block font-medium">{labels[documentType]}</span><span className="mt-1 block text-slate-500">{files[documentType]?.fileName ?? "Choose PDF, JPG, or PNG"}</span><input className="sr-only" type="file" accept="application/pdf,image/jpeg,image/png" onChange={event => handleFile(documentType, event.target.files?.[0])} /></label>)}</div>
          <Button size="sm" disabled={!scoreOk || !files.video_prework || !files.precourse_assessment_screenshot || submit.isPending} onClick={() => { const documents = (Object.entries(files) as [DocumentType, Draft | null][]).map(([documentType, file]) => file ? { documentType, ...file } : null).filter((file): file is { documentType: DocumentType } & Draft => Boolean(file)); if (documents.length === 2) submit.mutate({ programType, precourseAssessmentScore: scoreNumber, documents }); }}>{submit.isPending ? <><Loader2 className="mr-2 h-4 w-4 animate-spin" />Submitting privately…</> : "Submit score and certificate"}</Button>
        </>
      ) : null}
      {complete ? <div className="space-y-1 rounded border border-emerald-200 bg-emerald-50 p-3 text-xs text-emerald-800"><p className="font-semibold">Submitted successfully. Your score and certificate are on file.</p><p>Your ACLS simulations are open while review is pending. Keep your original files; we will contact you if anything needs correction.</p>{data.submittedAt ? <p>Submitted: {new Date(data.submittedAt).toLocaleString()}</p> : null}</div> : null}
    </CardContent>
  </Card>;
}
