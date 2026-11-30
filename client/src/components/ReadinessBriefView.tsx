import { useState } from "react";
import { Link } from "wouter";
import { AlertTriangle, CheckCircle2, Circle, Printer, Copy, ArrowRight, Download } from "lucide-react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { downloadFile } from "@/lib/download-file";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { BrandedReportHeader } from "@/components/InstitutionBrand";
import type { Brief, BriefStatus } from "@shared/readiness-brief";

const TONE: Record<BriefStatus, { label: string; box: string; dot: string }> = {
  good: { label: "On track", box: "border-green-200 bg-green-50 text-green-900", dot: "bg-green-500" },
  attention: { label: "Needs attention", box: "border-amber-200 bg-amber-50 text-amber-900", dot: "bg-amber-500" },
  urgent: { label: "Act now", box: "border-red-200 bg-red-50 text-red-900", dot: "bg-red-500" },
  unknown: { label: "Not enough information", box: "border-slate-200 bg-slate-50 text-slate-800", dot: "bg-slate-400" },
};
const PRIORITY = { 1: "Do first", 2: "Then", 3: "When you can" } as const;

function briefAsText(title: string, b: Brief) {
  return [title, b.headline, "", "Where things stand:", ...b.areas.map(a => `- ${a.title}: ${a.headline}`), "", "What to do next:", ...b.actions.map((a, i) => `${i + 1}. ${a.title} (${a.owner}) - ${a.why}`)].join("\n");
}

export function BriefBody({ title, brief, pdfUrl, extra, header }: { title: string; brief: Brief; pdfUrl?: string; extra?: React.ReactNode; header?: React.ReactNode }) {
  const tone = TONE[brief.overall];
  return (
    <div className="space-y-4">
      {header}
      <div className={`rounded-lg border p-3 text-sm font-medium ${tone.box}`} role="status">
        <span className="mr-2 inline-flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide"><span className={`h-2 w-2 rounded-full ${tone.dot}`} aria-hidden />{tone.label}</span>
        {brief.headline}
      </div>
      {brief.actions.length > 0 && (
        <section aria-label="What to do next" className="space-y-2">
          <h3 className="text-sm font-semibold">What to do next</h3>
          <ol className="space-y-2">
            {brief.actions.map(a => (
              <li key={a.id} className="rounded-md border bg-white p-3 text-sm">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <p className="min-w-0 flex-1 break-words font-medium">{a.title}</p>
                  <span className="text-xs text-muted-foreground">{PRIORITY[a.priority]}</span>
                </div>
                <p className="mt-0.5 text-xs text-muted-foreground">{a.why}</p>
                <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span><strong>Who:</strong> {a.owner}</span>
                  <Link href={a.href} className="inline-flex items-center gap-1 font-medium text-primary hover:underline">Open <ArrowRight className="h-3 w-3" aria-hidden /></Link>
                </div>
              </li>
            ))}
          </ol>
        </section>
      )}
      <section aria-label="Where things stand" className="space-y-1.5">
        <h3 className="text-sm font-semibold">Where things stand</h3>
        <ul className="divide-y rounded-md border bg-white">
          {brief.areas.map(a => (
            <li key={a.key} className="flex items-start gap-2 p-2.5 text-sm">
              <span className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${TONE[a.status].dot}`} aria-label={TONE[a.status].label} />
              <div className="min-w-0">
                <p className="break-words"><span className="font-medium">{a.title}:</span> {a.headline}</p>
                {a.detail ? <p className="text-xs text-muted-foreground">{a.detail}</p> : null}
              </div>
            </li>
          ))}
        </ul>
      </section>
      {brief.good.length > 0 && (
        <section aria-label="What is going well" className="space-y-1.5">
          <h3 className="flex items-center gap-1.5 text-sm font-semibold"><CheckCircle2 className="h-4 w-4 text-green-600" aria-hidden />What is going well</h3>
          <ul className="space-y-1 text-sm">{brief.good.map(g => <li key={g} className="flex gap-2"><Circle className="mt-1.5 h-2 w-2 shrink-0 fill-green-500 text-green-500" aria-hidden />{g}</li>)}</ul>
        </section>
      )}
      {brief.changes && brief.changes.length > 0 && (
        <section aria-label="What changed" className="space-y-1.5">
          <h3 className="text-sm font-semibold">What has changed</h3>
          <ul className="space-y-1 text-sm">{brief.changes.map(c => <li key={c} className="flex gap-2"><Circle className="mt-1.5 h-2 w-2 shrink-0 fill-slate-400 text-slate-400" aria-hidden />{c}</li>)}</ul>
        </section>
      )}
      <details className="rounded-md border p-2 text-xs text-muted-foreground">
        <summary className="cursor-pointer font-medium">How we counted{brief.asOf ? ` (as of ${new Date(brief.asOf).toLocaleString("en-GB", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" })} EAT)` : ""}</summary>
        <ul className="mt-1.5 list-disc space-y-1 pl-4">{brief.definitions.map(d => <li key={d}>{d}</li>)}</ul>
      </details>
      <div className="flex flex-wrap gap-2 print:hidden">
        <Button type="button" size="sm" variant="outline" onClick={() => window.print()}><Printer className="mr-1 h-4 w-4" />Print</Button>
        <Button type="button" size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(briefAsText(title, brief)).then(() => toast.success("Summary copied. Paste it into WhatsApp or email.")); }}><Copy className="mr-1 h-4 w-4" />Copy summary</Button>
        {pdfUrl ? <Button type="button" size="sm" variant="outline" onClick={() => void downloadFile(pdfUrl, "Readiness-brief.pdf")}><Download className="mr-1 h-4 w-4" />Download PDF</Button> : null}
        {extra}
      </div>
    </div>
  );
}

/** The signed-in person's own brief. */
export function MyReadinessBrief() {
  const q = trpc.readinessBrief.myBrief.useQuery(undefined, { staleTime: 60_000, retry: 1 });
  if (q.isLoading) return <Card><CardContent className="p-4 text-sm text-muted-foreground">Working out your readiness…</CardContent></Card>;
  if (q.error || !q.data) return null;
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">Your readiness</CardTitle><CardDescription>Where you stand and the one or two things to do next.</CardDescription></CardHeader>
      <CardContent><BriefBody title="My readiness" brief={q.data} pdfUrl="/api/readiness/my-brief.pdf" /></CardContent>
    </Card>
  );
}

/** Institution brief; admins and institution ERCos can pick a department, department leads see only their own. */
export function InstitutionReadinessBrief({ institutionId }: { institutionId: number }) {
  const [departmentId, setDepartmentId] = useState<number | undefined>();
  const q = trpc.readinessBrief.institutionBrief.useQuery({ institutionId, departmentId }, { staleTime: 60_000, retry: 1 });
  if (q.isLoading) return <Card><CardContent className="p-4 text-sm text-muted-foreground">Gathering the readiness picture…</CardContent></Card>;
  if (q.error) return <Card><CardContent className="flex items-center gap-2 p-4 text-sm text-amber-800"><AlertTriangle className="h-4 w-4" aria-hidden />{q.error.message}</CardContent></Card>;
  if (!q.data) return null;
  const { brief, departments, institutionName } = q.data;
  const kindTitle = brief.focus === "emergency" ? "Emergency readiness brief" : brief.focus === "learning" ? "Learning and CPD brief" : "Readiness brief";
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">{kindTitle}{institutionName ? ` · ${institutionName}` : ""}</CardTitle>
        <CardDescription>Everything we know, in plain words: where you stand, what is going well and what to do next. Based only on records on the platform.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        {departments.length > 1 && (
          <div className="flex flex-wrap items-center gap-2 text-sm print:hidden">
            <label htmlFor="brief-dept" className="text-xs text-muted-foreground">Show</label>
            <select id="brief-dept" className="h-9 min-w-0 flex-1 rounded-md border border-input bg-background px-2 text-sm sm:max-w-sm" value={departmentId ?? ""} onChange={e => setDepartmentId(e.target.value ? Number(e.target.value) : undefined)}>
              <option value="">All departments I can see</option>
              {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
          </div>
        )}
        <BriefBody title={`Readiness brief${institutionName ? ` - ${institutionName}` : ""}`} brief={brief} header={<BrandedReportHeader institutionId={institutionId} institutionName={institutionName || "Your institution"} title={kindTitle} subtitle={`${q.data.roleLabel ?? "Your"} view${departmentId ? ` · ${departments.find(d => d.id === departmentId)?.name ?? ""}` : ""}`} />} pdfUrl={`/api/institution/${institutionId}/readiness-brief.pdf${departmentId ? `?departmentId=${departmentId}` : ""}`} extra={<Button type="button" size="sm" variant="outline" onClick={() => void downloadFile(`/api/institution/${institutionId}/follow-up-list.csv${departmentId ? `?departmentId=${departmentId}` : ""}`, "Follow-up-list.csv")}><Download className="mr-1 h-4 w-4" />Follow-up list (CSV)</Button>} />
        {departments.length > 1 && !departmentId && (
          <section aria-label="Departments" className="space-y-1.5">
            <h3 className="text-sm font-semibold">Department by department</h3>
            <div className="overflow-x-auto rounded-md border bg-white">
              <table className="w-full min-w-[560px] text-left text-xs">
                <thead className="bg-muted/40 text-muted-foreground"><tr><th className="p-2">Department</th><th className="p-2">Nurses</th><th className="p-2">Licence verified</th>{brief.focus !== "learning" ? <th className="p-2">Rota (14 days)</th> : null}{brief.focus !== "learning" ? <th className="p-2">UTL declined/waiting</th> : null}</tr></thead>
                <tbody>
                  {departments.map(d => (
                    <tr key={d.id} className="border-t">
                      <td className="p-2"><span className={`mr-1.5 inline-block h-2 w-2 rounded-full ${TONE[d.status as BriefStatus].dot}`} aria-label={TONE[d.status as BriefStatus].label} />{d.name}</td>
                      <td className="p-2">{d.nurses}</td>
                      <td className="p-2">{d.nurses ? `${d.nursesLicenceVerified}/${d.nurses}` : "—"}</td>
                      {brief.focus !== "learning" ? <td className="p-2">{d.nurses ? `${d.rotaDaysCovered}/14 days` : "—"}</td> : null}
                      {brief.focus !== "learning" ? <td className="p-2">{d.utlDeclined}/{d.utlPending}</td> : null}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>
        )}
      </CardContent>
    </Card>
  );
}
