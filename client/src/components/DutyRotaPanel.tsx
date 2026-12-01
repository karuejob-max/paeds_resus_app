import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle, CalendarDays, CheckCircle2, Download, FileSpreadsheet, Moon, Sun, Sunset, Upload, Users } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DEFAULT_SHIFT_CODES, nairobiToday, type ShiftCodeDef } from "@shared/duty-rota";
import ErtRotationPlan from "@/components/ErtRotationPlan";
import { InstitutionReadinessBrief } from "@/components/ReadinessBriefView";
import { ROTA_TEMPLATE_CSV, downloadText, readRotaFile } from "@/lib/duty-rota-file";

const nativeSelect = "h-9 w-full rounded-md border border-input bg-background px-2 text-sm";

/** A confirmation of -1 means "leave this person off the rota for now". */
const LEAVE_OFF = -1;
function splitChoices(conf: Record<number, number>) {
  const entries = Object.entries(conf).map(([row, id]) => [Number(row), id] as const);
  return {
    confirmations: entries.filter(([, id]) => id > 0).map(([rowNumber, staffMemberId]) => ({ rowNumber, staffMemberId })),
    skippedRows: entries.filter(([, id]) => id === LEAVE_OFF).map(([rowNumber]) => rowNumber),
  };
}

function currentMonth() {
  return nairobiToday().slice(0, 7);
}

/* ------------------------------ On duty board ------------------------------ */

function OnDutyBoard({ institutionId }: { institutionId: number }) {
  const [date, setDate] = useState(nairobiToday());
  const query = trpc.dutyRota.onDuty.useQuery({ institutionId, date });
  const [open, setOpen] = useState<number | null>(null);
  const utils = trpc.useUtils();
  const [changing, setChanging] = useState<number | null>(null);
  const [toStaff, setToStaff] = useState("");
  const [reason, setReason] = useState("");
  const [locum, setLocum] = useState(false);
  const staff = trpc.dutyRota.staff.useQuery({ institutionId }, { enabled: changing != null });
  const reassign = trpc.dutyRota.reassignDuty.useMutation({
    onSuccess: () => { toast.success("Shift changed. Both people were told."); setChanging(null); setToStaff(""); setReason(""); setLocum(false); void utils.dutyRota.onDuty.invalidate(); },
    onError: e => toast.error(e.message),
  });
  const setRequirement = trpc.dutyRota.setLifeSupportRequirement.useMutation({ onSuccess: () => void utils.dutyRota.onDuty.invalidate(), onError: e => toast.error(e.message) });

  const exportCsv = () => {
    if (!query.data) return;
    const lines = ["Department,Name,Shift,Shift name,Start,End,Current life support,Confirmed on shift,Rota version"];
    for (const d of query.data.departments) {
      for (const p of d.people) lines.push([d.departmentName, p.name, p.code, p.label, p.startTime ?? "", p.endTime ?? "", p.courses.join(" "), p.confirmed ? "yes" : "no", d.rotaVersion ?? ""].map(v => `"${String(v).replace(/"/g, '""')}"`).join(","));
    }
    downloadText(`on-duty-${date}.csv`, lines.join("\n"));
  };

  const isToday = date === nairobiToday();
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <Label htmlFor="duty-date" className="text-xs">Date</Label>
          <Input id="duty-date" type="date" value={date} onChange={e => e.target.value && setDate(e.target.value)} className="w-44" />
        </div>
        <Button type="button" variant="outline" size="sm" onClick={exportCsv} disabled={!query.data?.departments.length}><Download className="mr-2 h-4 w-4" />Download this day</Button>
      </div>
      <p className="text-xs text-muted-foreground">Shows who the published rota scheduled. "Confirmed" means the person tapped "I am on shift" themselves; neither is proof of who was physically present.</p>
      {query.isLoading ? <p className="text-sm text-muted-foreground">Loading…</p> : null}
      {query.error ? <p className="text-sm text-destructive">{query.error.message}</p> : null}
      {query.data ? (
        <>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Stat icon={<Users className="h-4 w-4" />} label={isToday ? "On duty today" : "Scheduled"} value={query.data.totals.total} />
            <Stat icon={<Sun className="h-4 w-4" />} label="Morning" value={query.data.totals.morning} />
            <Stat icon={<Sunset className="h-4 w-4" />} label="Evening" value={query.data.totals.evening} />
            <Stat icon={<Moon className="h-4 w-4" />} label="Night" value={query.data.totals.night} />
          </div>
          <div className="space-y-2">
            {query.data.departments.map(d => {
              const gap = !d.hasRota ? "No rota uploaded for this month" : d.counts.total === 0 ? "Nobody scheduled" : [d.counts.morning === 0 && "no morning cover", d.counts.evening === 0 && "no evening cover", d.counts.night === 0 && "no night cover"].filter(Boolean).join(", ");
              return (
                <Card key={d.departmentId} className={!d.hasRota || d.counts.total === 0 ? "border-amber-300 bg-amber-50/50" : ""}>
                  <CardContent className="p-3">
                    <button type="button" className="flex w-full flex-col gap-2 text-left sm:flex-row sm:items-center sm:justify-between sm:gap-3" onClick={() => setOpen(open === d.departmentId ? null : d.departmentId)} aria-expanded={open === d.departmentId}>
                      <div className="min-w-0 sm:flex-1">
                        <p className="break-words font-medium">{d.departmentName}</p>
                        {gap ? <p className="mt-0.5 flex items-center gap-1 text-xs text-amber-800"><AlertTriangle className="h-3 w-3" />{gap}</p> : <p className="mt-0.5 text-xs text-muted-foreground">Rota version {d.rotaVersion}</p>}
                        {d.lifeSupportGaps.map(g => <p key={g} className="mt-0.5 flex items-center gap-1 text-xs text-amber-800"><AlertTriangle className="h-3 w-3" />{g}</p>)}
                      </div>
                      <div className="flex flex-wrap gap-1.5 text-xs sm:shrink-0 sm:justify-end">
                        {d.counts.total > 0 ? <Badge variant="outline" title="People who tapped I am on shift">{d.confirmedCount}/{d.counts.total} confirmed</Badge> : null}<Badge variant="outline">M {d.counts.morning}</Badge><Badge variant="outline">E {d.counts.evening}</Badge><Badge variant="outline">N {d.counts.night}</Badge>
                        {d.counts.onLeave ? <Badge variant="secondary">{d.counts.onLeave} on leave</Badge> : null}
                      </div>
                    </button>
                    {open === d.departmentId ? (
                      <div className="mt-3 flex flex-wrap items-center gap-2 border-t pt-3 text-xs">
                        <Label htmlFor={`req-${d.departmentId}`} className="text-xs font-normal text-muted-foreground">Life support needed on every shift</Label>
                        <select id={`req-${d.departmentId}`} className="h-8 rounded-md border border-input bg-background px-2 text-xs" value={d.requirement} onChange={e => setRequirement.mutate({ institutionId, departmentId: d.departmentId, requirement: e.target.value as "acls" | "bls" | "none" })}>
                          <option value="acls">ACLS</option><option value="bls">BLS</option><option value="none">None</option>
                        </select>
                      </div>
                    ) : null}
                    {open === d.departmentId ? (
                      <ul className="mt-3 grid grid-cols-1 gap-2 border-t pt-3 text-sm lg:grid-cols-2">
                        {d.people.length === 0 ? <li className="text-muted-foreground">No one scheduled.</li> : d.people.map((p, i) => (
                          <li key={`${p.entryId}`} className="space-y-1 rounded-md border bg-card/50 p-2 sm:border-0 sm:bg-transparent sm:p-0">
                            <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between sm:gap-2">
                              <span className="min-w-0 break-words">{p.name}{p.kind === "work" && query.data.changes.some(c => c.toStaffMemberId === p.staffMemberId && c.shiftCode === p.code && c.isLocum) ? <span className="ml-1.5 rounded bg-violet-100 px-1.5 text-xs font-medium text-violet-800">Locum</span> : null}{p.kind === "work" ? (p.confirmed ? <span className="ml-1.5 inline-block text-xs font-medium text-emerald-700">✓ confirmed on shift</span> : null) : null}{p.courses.length ? <span className="ml-1.5 text-xs text-teal-700">{p.courses.join(" · ")}</span> : p.kind === "work" ? <span className="ml-1.5 text-xs text-amber-700">no current life support on record</span> : null}</span>
                              <span className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground sm:shrink-0 sm:justify-end">{p.label}{p.startTime ? ` ${p.startTime}–${p.endTime}` : ""}{p.kind === "work" ? <button type="button" className="text-primary underline" onClick={() => { setChanging(changing === p.entryId ? null : p.entryId); setToStaff(""); setReason(""); setLocum(false); }}>Change</button> : null}</span>
                            </div>
                            {changing === p.entryId ? (
                              <div className="grid gap-2 rounded-md border bg-muted/30 p-2 sm:grid-cols-[1fr_1fr_auto]">
                                <p className="text-xs text-muted-foreground sm:col-span-3">Anyone can take this shift, including someone on leave or on a day off. They then work it as a locum and their leave stays on record.</p>
                                <select aria-label="Who takes this shift" className="h-8 rounded-md border border-input bg-background px-2 text-xs" value={toStaff} onChange={e => setToStaff(e.target.value)}>
                                  <option value="">Who takes this shift…</option>
                                  {(staff.data ?? []).filter(s => s.staffMemberId !== p.staffMemberId).map(s => <option key={s.staffMemberId} value={s.staffMemberId}>{s.name}</option>)}
                                </select>
                                <Input aria-label="Reason" className="h-8 text-xs" placeholder="Reason (sick leave, swap, locum…)" value={reason} onChange={e => setReason(e.target.value)} />
                                <Button type="button" size="sm" disabled={!toStaff || reason.trim().length < 3 || reassign.isPending} onClick={() => reassign.mutate({ institutionId, entryId: p.entryId, toStaffMemberId: Number(toStaff), reason: reason.trim(), locum })}>Save</Button>
                                <label className="flex items-center gap-2 text-xs sm:col-span-3"><input type="checkbox" checked={locum} onChange={e => setLocum(e.target.checked)} /> Mark as a locum shift (extra shift for someone already working or off)</label>
                              </div>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                  </CardContent>
                </Card>
              );
            })}
          </div>
          {query.data.changes.length > 0 ? (
            <div className="rounded-lg border p-3">
              <p className="text-sm font-medium">Changes made after publishing</p>
              <ul className="mt-2 space-y-1 text-xs text-muted-foreground">
                {query.data.changes.map(c => <li key={c.id}>{c.shiftCode}: {c.fromName} → {c.toName}{c.isLocum ? " (locum)" : ""}. {c.reason}</li>)}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </div>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: number }) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">{icon}{label}</p>
      <p className="mt-1 text-2xl font-semibold">{value}</p>
    </div>
  );
}

/* ------------------------------ Shift list editor -------------------------- */

function LegendEditor({ institutionId, legend, onSaved }: { institutionId: number; legend: ShiftCodeDef[]; onSaved: () => void }) {
  const [rows, setRows] = useState<ShiftCodeDef[]>(legend);
  const save = trpc.dutyRota.saveShiftCodes.useMutation({
    onSuccess: () => { toast.success("Shift list saved"); onSaved(); },
    onError: e => toast.error(e.message),
  });
  const update = (i: number, patch: Partial<ShiftCodeDef>) => setRows(rows.map((r, idx) => (idx === i ? { ...r, ...patch } : r)));
  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">Tell the platform what each letter in your rotas means. This is saved for the whole institution, so you set it once.</p>
      <div className="space-y-2">
        {rows.map((r, i) => (
          <div key={i} className="grid grid-cols-2 gap-2 rounded-md border p-2 sm:grid-cols-[5rem_1fr_7rem_6rem_6rem_auto] sm:items-center">
            <Input aria-label="Code" value={r.code} maxLength={8} onChange={e => update(i, { code: e.target.value.toUpperCase() })} />
            <Input aria-label="Name" value={r.label} onChange={e => update(i, { label: e.target.value })} />
            <select aria-label="Type" className={nativeSelect} value={r.kind} onChange={e => update(i, { kind: e.target.value as ShiftCodeDef["kind"] })}>
              <option value="work">Working shift on this unit</option><option value="off">Off the unit (day off, hospital cover)</option><option value="leave">Leave</option>
            </select>
            {r.kind === "work" ? (
              <>
                <Input aria-label="Starts" type="time" value={r.startTime ?? ""} onChange={e => update(i, { startTime: e.target.value })} />
                <Input aria-label="Ends" type="time" value={r.endTime ?? ""} onChange={e => update(i, { endTime: e.target.value, endDayOffset: r.startTime && e.target.value <= r.startTime ? 1 : 0 })} />
              </>
            ) : <span className="col-span-2 text-xs text-muted-foreground sm:col-span-2" />}
            <Button type="button" variant="ghost" size="sm" onClick={() => setRows(rows.filter((_, idx) => idx !== i))}>Remove</Button>
          </div>
        ))}
      </div>
      <div className="flex gap-2">
        <Button type="button" variant="outline" size="sm" onClick={() => setRows([...rows, { code: "", label: "", kind: "work", startTime: "07:00", endTime: "17:00", endDayOffset: 0 }])}>Add a shift</Button>
        <Button type="button" size="sm" disabled={save.isPending} onClick={() => save.mutate({ institutionId, codes: rows.map(r => ({ ...r, startTime: r.kind === "work" ? r.startTime : undefined, endTime: r.kind === "work" ? r.endTime : undefined })) })}>Save shift list</Button>
      </div>
    </div>
  );
}

/* ------------------------------ Upload wizard ------------------------------ */

function UploadWizard({ institutionId, departments, legend, onLegendChanged, onPublished }: { institutionId: number; departments: Array<{ id: number; name: string }>; legend: ShiftCodeDef[]; onLegendChanged: () => void; onPublished: () => void }) {
  const [departmentId, setDepartmentId] = useState<number | "">(departments.length === 1 ? departments[0].id : "");
  const [month, setMonth] = useState(currentMonth());
  const [grid, setGrid] = useState<string[][] | null>(null);
  const [filename, setFilename] = useState<string>("");
  const [confirmations, setConfirmations] = useState<Record<number, number>>({});
  const staff = trpc.dutyRota.staff.useQuery({ institutionId });
  const utils = trpc.useUtils();

  const preview = trpc.dutyRota.preview.useMutation({ onError: e => toast.error(e.message) });
  const publish = trpc.dutyRota.publish.useMutation({
    onSuccess: r => { toast.success(`Rota published (version ${r.version}). ${r.people} people, ${r.shifts} shifts.`); try { localStorage.removeItem(draftKey); } catch { /* ignore */ } setGrid(null); setConfirmations({}); setRestored(false); preview.reset(); void utils.dutyRota.invalidate(); onPublished(); },
    onError: e => toast.error(e.message),
  });
  const saveCodes = trpc.dutyRota.saveShiftCodes.useMutation({ onError: e => toast.error(e.message) });

  const payload = (g: string[][], conf: Record<number, number>) => ({
    institutionId,
    departmentId: Number(departmentId),
    month,
    grid: g,
    filename,
    ...splitChoices(conf),
  });
  const run = (g = grid, conf = confirmations) => { if (g && departmentId) preview.mutate(payload(g, conf)); };

  const onFile = async (file: File | undefined) => {
    if (!file) return;
    if (!departmentId) { toast.error("Choose the department first."); return; }
    try {
      const rows = await readRotaFile(file);
      setGrid(rows);
      setFilename(file.name);
      setConfirmations({});
      preview.mutate({ institutionId, departmentId: Number(departmentId), month, grid: rows, filename: file.name, confirmations: [] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Could not read that file.");
    }
  };

  // Half-finished uploads are kept on this device (not on the server) until the rota is published or discarded.
  const draftKey = `rota-draft:${institutionId}`;
  const [restored, setRestored] = useState(false);
  useEffect(() => {
    try {
      const raw = localStorage.getItem(draftKey);
      if (raw) {
        const d = JSON.parse(raw) as { departmentId: number | ""; month: string; grid: string[][]; filename: string; confirmations: Record<number, number> };
        if (Array.isArray(d.grid) && d.departmentId) {
          setDepartmentId(d.departmentId); setMonth(d.month); setGrid(d.grid); setFilename(d.filename ?? ""); setConfirmations(d.confirmations ?? {}); setRestored(true);
          preview.mutate({ institutionId, departmentId: Number(d.departmentId), month: d.month, grid: d.grid, filename: d.filename ?? "", ...splitChoices(d.confirmations ?? {}) });
        }
      }
    } catch { /* storage unavailable: the upload simply is not remembered */ }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [draftKey]);
  useEffect(() => {
    try {
      if (grid && departmentId) localStorage.setItem(draftKey, JSON.stringify({ departmentId, month, grid, filename, confirmations }));
    } catch { /* ignore */ }
  }, [draftKey, grid, departmentId, month, filename, confirmations]);
  const discardDraft = () => { try { localStorage.removeItem(draftKey); } catch { /* ignore */ } setGrid(null); setConfirmations({}); setRestored(false); preview.reset(); };

  const data = preview.data;
  const unknownCodes = useMemo(() => (data?.issues ?? []).filter(i => i.code === "unknown_shift_code" && i.shiftCode), [data]);
  const needsPeople = (data?.rows ?? []).filter(r => r.status !== "exact" && r.status !== "alias");
  const [newCode, setNewCode] = useState<Record<string, ShiftCodeDef>>({});

  const addCode = async (code: string) => {
    const def = newCode[code] ?? { code, label: "", kind: "work" as const, startTime: "07:00", endTime: "17:00", endDayOffset: 0 as const };
    if (!def.label.trim()) { toast.error("Give the shift a name."); return; }
    await saveCodes.mutateAsync({ institutionId, codes: [...legend, def].map(c => ({ ...c, startTime: c.kind === "work" ? c.startTime : undefined, endTime: c.kind === "work" ? c.endTime : undefined })) });
    onLegendChanged();
    await utils.dutyRota.access.invalidate();
    run();
  };

  return (
    <div className="space-y-5">
      <div className="grid gap-3 sm:grid-cols-3">
        <div>
          <Label htmlFor="rota-dept" className="text-xs">1. Department</Label>
          <select id="rota-dept" className={nativeSelect} value={departmentId} onChange={e => setDepartmentId(e.target.value ? Number(e.target.value) : "")}>
            <option value="">Choose…</option>
            {departments.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </div>
        <div>
          <Label htmlFor="rota-month" className="text-xs">2. Month</Label>
          <Input id="rota-month" type="month" value={month} onChange={e => e.target.value && setMonth(e.target.value)} />
        </div>
        <div>
          <Label htmlFor="rota-file" className="text-xs">3. Your rota (Excel, .xls or CSV)</Label>
          <Input id="rota-file" type="file" accept=".xlsx,.xls,.xlsm,.xlsb,.ods,.csv,text/csv" onChange={e => void onFile(e.target.files?.[0])} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground">
        Use the rota you already keep: names down the side, dates across the top, a shift letter in each box. Google Sheets: File → Download → Excel or CSV.{" "}
        <button type="button" className="underline" onClick={() => downloadText("rota-template.csv", ROTA_TEMPLATE_CSV)}>Download an example</button>
      </p>

      {grid ? (
        <p className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
          {restored ? "We kept your unfinished upload on this device, so you can continue where you stopped." : "Your upload is kept on this device until you publish, so you can leave and come back."}
          <button type="button" className="underline" onClick={discardDraft}>Discard and start again</button>
        </p>
      ) : null}
      {preview.isPending ? <p className="text-sm text-muted-foreground">Checking your rota…</p> : null}

      {data ? (
        <div className="space-y-4">
          <div className="grid grid-cols-3 gap-2">
            <Stat icon={<Users className="h-4 w-4" />} label="People found" value={data.counts.people} />
            <Stat icon={<CheckCircle2 className="h-4 w-4" />} label="Matched to staff" value={data.counts.matched} />
            <Stat icon={<CalendarDays className="h-4 w-4" />} label="Working shifts" value={data.counts.workShifts} />
          </div>

          {data.issues.filter(i => !["unknown_shift_code", "unmatched_name", "ambiguous_name"].includes(i.code)).map((i, n) => (
            <p key={n} className={`flex items-start gap-2 text-sm ${i.severity === "error" ? "text-destructive" : "text-amber-800"}`}><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />{i.message}</p>
          ))}

          {unknownCodes.length > 0 ? (
            <Card className="border-amber-300">
              <CardHeader className="pb-2"><CardTitle className="text-base">Some shift letters are new</CardTitle><CardDescription>Say what each one means once and the platform will remember it.</CardDescription></CardHeader>
              <CardContent className="space-y-2">
                {unknownCodes.map(i => {
                  const code = i.shiftCode!;
                  const def = newCode[code] ?? { code, label: "", kind: "work" as const, startTime: "07:00", endTime: "17:00", endDayOffset: 0 as const };
                  const set = (patch: Partial<ShiftCodeDef>) => setNewCode({ ...newCode, [code]: { ...def, ...patch } });
                  return (
                    <div key={code} className="grid grid-cols-2 items-center gap-2 sm:grid-cols-[4rem_1fr_8rem_6rem_6rem_auto]">
                      <span className="font-mono text-sm font-semibold">{code}</span>
                      <Input aria-label={`Name for ${code}`} placeholder="e.g. Long day" value={def.label} onChange={e => set({ label: e.target.value })} />
                      <select aria-label="Type" className={nativeSelect} value={def.kind} onChange={e => set({ kind: e.target.value as ShiftCodeDef["kind"] })}><option value="work">Working shift on this unit</option><option value="off">Off the unit (day off, hospital cover)</option><option value="leave">Leave</option></select>
                      {def.kind === "work" ? (<><Input type="time" aria-label="Starts" value={def.startTime} onChange={e => set({ startTime: e.target.value })} /><Input type="time" aria-label="Ends" value={def.endTime} onChange={e => set({ endTime: e.target.value, endDayOffset: def.startTime && e.target.value <= def.startTime ? 1 : 0 })} /></>) : <><span /><span /></>}
                      <Button type="button" size="sm" onClick={() => void addCode(code)} disabled={saveCodes.isPending}>Add</Button>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          ) : null}

          {needsPeople.length > 0 ? (
            <Card className="border-amber-300">
              <CardHeader className="pb-2"><CardTitle className="text-base">Confirm {needsPeople.length} {needsPeople.length === 1 ? "name" : "names"}</CardTitle><CardDescription>We could not be sure who these are. You only confirm each name once; the platform remembers it for next month.</CardDescription></CardHeader>
              <CardContent className="space-y-2">
                {needsPeople.map(r => (
                  <div key={r.rowNumber} className="grid items-center gap-2 sm:grid-cols-[1fr_1fr]">
                    <p className="text-sm"><span className="font-medium">{r.rawName}</span> <span className="text-xs text-muted-foreground">(row {r.rowNumber})</span></p>
                    <select aria-label={`Who is ${r.rawName}`} className={nativeSelect} value={confirmations[r.rowNumber] ?? ""} onChange={e => { const next = { ...confirmations, [r.rowNumber]: Number(e.target.value) }; setConfirmations(next); run(grid, next); }}>
                      <option value="">{r.candidates.length ? "Choose the right person…" : "Not found — choose from staff…"}</option>
                      <option value={LEAVE_OFF}>Leave off this rota for now</option>
                      {r.candidates.length ? <optgroup label="Likely">{r.candidates.map(c => <option key={c.staffMemberId} value={c.staffMemberId}>{c.name}</option>)}</optgroup> : null}
                      <optgroup label="All staff">{(staff.data ?? []).map(s => <option key={s.staffMemberId} value={s.staffMemberId}>{s.name}</option>)}</optgroup>
                    </select>
                  </div>
                ))}
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <Button type="button" variant="outline" size="sm" onClick={() => { const next = { ...confirmations }; for (const r of needsPeople) if (!next[r.rowNumber]) next[r.rowNumber] = LEAVE_OFF; setConfirmations(next); run(grid, next); }}>Leave off everyone not yet chosen</Button>
                  <span className="text-xs text-muted-foreground">You can still publish. People left off will not appear on duty or get shift notices; add them to your staff and upload again to include them.</span>
                </div>
              </CardContent>
            </Card>
          ) : null}

          <div className="overflow-x-auto rounded-md border">
            <table className="w-full text-xs">
              <thead className="bg-muted/50"><tr><th className="p-2 text-left">Day</th>{data.perDay.map(d => <th key={d.date} className="p-1 text-center font-normal">{Number(d.date.slice(8))}</th>)}</tr></thead>
              <tbody>
                <tr><td className="p-2 font-medium">On duty</td>{data.perDay.map(d => <td key={d.date} className={`p-1 text-center ${d.total === 0 ? "bg-amber-100 text-amber-900" : ""}`}>{d.total}</td>)}</tr>
                <tr><td className="p-2 text-muted-foreground">Night</td>{data.perDay.map(d => <td key={d.date} className={`p-1 text-center ${d.night === 0 ? "bg-amber-100 text-amber-900" : ""}`}>{d.night}</td>)}</tr>
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted-foreground">Amber days have nobody scheduled. Check them before you publish.</p>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="button" disabled={!data.readyToPublish || publish.isPending} onClick={() => grid && publish.mutate(payload(grid, confirmations))}>
              <Upload className="mr-2 h-4 w-4" />{(data.counts.leftOff ?? 0) > 0 ? `Publish without ${data.counts.leftOff} ${data.counts.leftOff === 1 ? "person" : "people"}` : "Publish rota"}
            </Button>
            {!data.readyToPublish ? <span className="text-xs text-muted-foreground">Fix the items above to publish.</span> : <span className="text-xs text-muted-foreground">Staff will be told their shifts are ready.</span>}
          </div>
        </div>
      ) : null}
    </div>
  );
}

/* --------------------------------- Panel ---------------------------------- */

export default function DutyRotaPanel({ institutionId, initialTab = "on_duty" }: { institutionId: number; initialTab?: "on_duty" | "upload" | "shifts" }) {
  const access = trpc.dutyRota.access.useQuery({ institutionId });
  const utils = trpc.useUtils();
  if (access.isLoading) return <p className="text-sm text-muted-foreground">Loading…</p>;
  if (!access.data?.canManage) {
    return <p className="text-sm text-muted-foreground">Duty rotas are managed by your department heads, ERCos and institution administrators. Staff see their own shifts under My duties.</p>;
  }
  const legend = access.data.legend.length ? access.data.legend : DEFAULT_SHIFT_CODES;
  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-lg"><FileSpreadsheet className="h-5 w-5 text-primary" />Duty rota</CardTitle>
        <CardDescription>Upload the rota your department already keeps. See who is on duty each day, spot gaps, and keep a record you can look back on.</CardDescription>
      </CardHeader>
      <CardContent>
        <Tabs defaultValue={(["brief", "on_duty", "ert", "upload", "shifts"] as const).find(t => t === (typeof window !== "undefined" ? new URLSearchParams(window.location.search).get("rotaTab") : null)) ?? initialTab}>
          <TabsList className="mb-4 flex h-auto w-full flex-wrap justify-start gap-1">
            <TabsTrigger value="brief" className="h-9 flex-none">Readiness brief</TabsTrigger>
            <TabsTrigger value="on_duty" className="h-9 flex-none">On duty</TabsTrigger>
            <TabsTrigger value="ert" className="h-9 flex-none">Team leaders &amp; ERT</TabsTrigger>
            <TabsTrigger value="upload" className="h-9 flex-none">Upload rota</TabsTrigger>
            <TabsTrigger value="shifts" className="h-9 flex-none">Shift list</TabsTrigger>
          </TabsList>
          <TabsContent value="brief"><InstitutionReadinessBrief institutionId={institutionId} /></TabsContent>
          <TabsContent value="on_duty"><OnDutyBoard institutionId={institutionId} /></TabsContent>
          <TabsContent value="ert"><ErtRotationPlan institutionId={institutionId} /></TabsContent>
          <TabsContent value="upload">
            <UploadWizard institutionId={institutionId} departments={access.data.departments} legend={legend} onLegendChanged={() => void utils.dutyRota.access.invalidate()} onPublished={() => void utils.dutyRota.onDuty.invalidate()} />
          </TabsContent>
          <TabsContent value="shifts"><LegendEditor key={legend.length + legend.map(l => l.code).join()} institutionId={institutionId} legend={legend} onSaved={() => void utils.dutyRota.access.invalidate()} /></TabsContent>
        </Tabs>
      </CardContent>
    </Card>
  );
}

/** Home-page summary for managers: how many are on duty now and which departments have no rota. Hidden for everyone else. */
export function OnDutyTodayCard({ institutionId }: { institutionId: number }) {
  const query = trpc.dutyRota.onDuty.useQuery({ institutionId }, { retry: false, staleTime: 60_000 });
  if (query.isLoading || query.error || !query.data || query.data.departments.length === 0) return null;
  const { totals, departments } = query.data;
  const missing = departments.filter(d => !d.hasRota);
  const thin = departments.filter(d => d.hasRota && d.counts.total === 0);
  const hasGaps = departments.some(d => d.lifeSupportGaps.length > 0);
  const link = `/institution?section=iers&iersTab=workforce&institutionId=${institutionId}#team-setup-rota`;
  return (
    <Card className={missing.length || thin.length || hasGaps ? "border-amber-300" : "border-teal-200"}>
      <CardContent className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">On duty today</p>
          <p className="mt-1 text-2xl font-semibold">{totals.total} <span className="text-sm font-normal text-muted-foreground">scheduled · {totals.morning} morning · {totals.evening} evening · {totals.night} night</span></p>
          {missing.length ? <p className="mt-1 flex items-center gap-1 text-xs text-amber-800"><AlertTriangle className="h-3 w-3" />No rota this month: {missing.slice(0, 3).map(d => d.departmentName).join(", ")}{missing.length > 3 ? ` and ${missing.length - 3} more` : ""}</p> : null}
          {departments.flatMap(d => d.lifeSupportGaps.map(g => `${d.departmentName}: ${g}`)).slice(0, 3).map(g => <p key={g} className="mt-1 flex items-center gap-1 text-xs text-amber-800"><AlertTriangle className="h-3 w-3" />{g}</p>)}
          {thin.length ? <p className="mt-1 flex items-center gap-1 text-xs text-amber-800"><AlertTriangle className="h-3 w-3" />Nobody scheduled today: {thin.slice(0, 3).map(d => d.departmentName).join(", ")}</p> : null}
        </div>
        <a href={link} className="text-sm font-medium text-primary underline">Open duty rota</a>
      </CardContent>
    </Card>
  );
}
