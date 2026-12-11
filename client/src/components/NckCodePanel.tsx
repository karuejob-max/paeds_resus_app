import { useEffect, useState } from "react";
import { toast } from "sonner";
import { CheckCircle2, Download, FileText, Loader2, Pencil, Send } from "lucide-react";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import NckSessionDetailsFields, { emptyNckDraft, validateNckDraft, type NckDraft } from "@/components/NckSessionDetailsFields";
import { formatNckDate } from "@shared/cpd-nck-form";

const STATUS_LABEL: Record<string, { label: string; tone: string }> = {
  needs_details: { label: "NCK form incomplete", tone: "border-amber-300 bg-amber-50 text-amber-900" },
  ready_to_request: { label: "Ready to request from NCK", tone: "border-blue-300 bg-blue-50 text-blue-900" },
  awaiting_code: { label: "Requested — waiting for NCK", tone: "border-violet-300 bg-violet-50 text-violet-900" },
  code_recorded: { label: "NCK code recorded", tone: "border-emerald-300 bg-emerald-50 text-emerald-900" },
};

function downloadBase64(fileName: string, mimeType: string, base64: string) {
  const bytes = Uint8Array.from(atob(base64), char => char.charCodeAt(0));
  const url = URL.createObjectURL(new Blob([bytes], { type: mimeType }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * One session's NCK code workflow: complete the form, download it, mark it sent,
 * then record the code and claim-by date NCK returns (which notifies verified attendees).
 */
export default function NckCodePanel({ institutionId, eventId }: { institutionId: number; eventId: number }) {
  const utils = trpc.useUtils();
  const { data, isLoading, error } = trpc.institutionLearning.getNckDetails.useQuery(
    { institutionId, eventId },
    { retry: false },
  );
  const [editOpen, setEditOpen] = useState(false);
  const [draft, setDraft] = useState<NckDraft>(emptyNckDraft);
  const [eventDateAt, setEventDateAt] = useState("");
  const [code, setCode] = useState("");
  const [claimByDate, setClaimByDate] = useState("");

  useEffect(() => {
    if (!data) return;
    setCode(data.cpdCode ?? "");
    setClaimByDate(data.nckClaimByDate ?? "");
  }, [data]);

  const refresh = async () => {
    await Promise.all([
      utils.institutionLearning.getNckDetails.invalidate({ institutionId, eventId }),
      utils.institutionLearning.listNckQueue.invalidate({ institutionId }),
      utils.cpd.listEvents.invalidate({ institutionId }),
    ]);
  };

  const updateDetails = trpc.institutionLearning.updateNckDetails.useMutation({
    onSuccess: async () => {
      toast.success("NCK form details saved");
      setEditOpen(false);
      await refresh();
    },
    onError: err => toast.error(err.message),
  });
  const downloadForm = trpc.institutionLearning.downloadNckForm.useMutation({
    onSuccess: result => downloadBase64(result.fileName, result.mimeType, result.base64),
    onError: err => toast.error(err.message),
  });
  const markRequested = trpc.institutionLearning.markNckRequested.useMutation({
    onSuccess: async () => {
      toast.success("Marked as sent to NCK");
      await refresh();
    },
    onError: err => toast.error(err.message),
  });
  const recordCode = trpc.institutionLearning.recordNckCode.useMutation({
    onSuccess: async result => {
      if (result.claimWindowClosed) {
        toast.warning("Code saved, but NCK's claim-by date has passed, so attendees were not notified.");
      } else {
        toast.success(
          `Code saved. ${result.notified} verified attendee${result.notified === 1 ? "" : "s"} notified.` +
            (result.awaitingVerification > 0
              ? ` ${result.awaitingVerification} still need attendance verified; they are notified when verified.`
              : ""),
        );
      }
      await refresh();
    },
    onError: err => toast.error(err.message),
  });

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading NCK details…
      </div>
    );
  }
  if (error || !data) {
    return <p className="text-sm text-muted-foreground">NCK code tools are available to CPD coordinators for this session.</p>;
  }

  const status = STATUS_LABEL[data.status] ?? STATUS_LABEL.needs_details;
  const openEditor = () => {
    const form = data.form;
    setEventDateAt(form.eventDateAt ?? "");
    setDraft({
      scheduledStartTime: form.scheduledStartTime ?? "",
      scheduledEndTime: form.scheduledEndTime ?? "",
      venue: form.venue ?? "",
      mainOutcome: form.mainOutcome ?? "",
      learningObjectives: form.learningObjectives.length >= 3
        ? form.learningObjectives
        : [...form.learningObjectives, "", "", ""].slice(0, 3),
      targetParticipants: form.targetParticipants ?? "",
      expectedParticipants: form.expectedParticipants != null ? String(form.expectedParticipants) : "",
      teachingStrategy: form.teachingStrategy ?? "",
      deliveryMode: form.deliveryMode ?? "",
      learnerActivities: form.learnerActivities ?? "",
      evaluationMethod: form.evaluationMethod ?? "",
    });
    setEditOpen(true);
  };
  const saveDetails = () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(eventDateAt)) {
      toast.error("Choose the session date.");
      return;
    }
    const result = validateNckDraft(draft);
    if (!result.ok) {
      toast.error(result.message);
      return;
    }
    updateDetails.mutate({ institutionId, eventId, eventDateAt, ...result.times, nckDetails: result.details });
  };

  return (
    <div className="w-full space-y-3 rounded-lg border border-emerald-200 bg-emerald-50/20 p-4 dark:border-emerald-900">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <FileText className="h-4 w-4 text-emerald-700" />
          <p className="text-sm font-medium">NCK CPD secret code</p>
        </div>
        <Badge variant="outline" className={status.tone}>
          {status.label}
        </Badge>
      </div>

      {!data.form.coordinatorName ? (
        <p className="rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-950">
          Set the CPD Coordinator name under Certificate settings above; the NCK form needs it.
        </p>
      ) : null}
      {data.missing.length > 0 ? (
        <p className="text-xs text-amber-900">Missing for the NCK form: {data.missing.join(", ")}.</p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" onClick={openEditor}>
          <Pencil className="mr-1 h-3.5 w-3.5" />
          {data.missing.length > 0 ? "Complete NCK details" : "Edit NCK details"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={data.missing.length > 0 || downloadForm.isPending}
          onClick={() => downloadForm.mutate({ institutionId, eventId })}
        >
          {downloadForm.isPending ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Download className="mr-1 h-3.5 w-3.5" />}
          Download NCK form
        </Button>
        {!data.nckRequestedAt ? (
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={data.missing.length > 0 || markRequested.isPending}
            onClick={() => markRequested.mutate({ institutionId, eventIds: [eventId] })}
          >
            <Send className="mr-1 h-3.5 w-3.5" />
            Mark as sent to NCK
          </Button>
        ) : (
          <span className="self-center text-xs text-muted-foreground">
            Sent to NCK {new Date(data.nckRequestedAt).toLocaleDateString()}
          </span>
        )}
      </div>

      <div className="grid gap-2 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
        <label className="space-y-1 text-sm">
          <span className="font-medium">Code from NCK</span>
          <input
            className="h-10 w-full rounded-md border bg-background px-3 font-mono text-sm"
            value={code}
            onChange={event => setCode(event.target.value)}
            placeholder="e.g. syEj"
            autoComplete="off"
          />
        </label>
        <label className="space-y-1 text-sm">
          <span className="font-medium">Claim by (from NCK)</span>
          <input
            className="h-10 w-full rounded-md border bg-background px-3 text-sm"
            type="date"
            value={claimByDate}
            onChange={event => setClaimByDate(event.target.value)}
          />
        </label>
        <Button
          type="button"
          disabled={!code.trim() || !claimByDate || recordCode.isPending}
          onClick={() => recordCode.mutate({ institutionId, eventId, code: code.trim(), claimByDate })}
        >
          {recordCode.isPending ? <Loader2 className="mr-1 h-4 w-4 animate-spin" /> : <CheckCircle2 className="mr-1 h-4 w-4" />}
          Save and notify
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        Only attendees whose attendance is verified see the code and get a notice, with NCK's claim-by date
        {data.nckClaimByDate ? ` (${formatNckDate(data.nckClaimByDate)})` : ""}. People verified later are notified then.
      </p>

      <Dialog open={editOpen} onOpenChange={setEditOpen}>
        <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
          <DialogHeader>
            <DialogTitle>NCK form details</DialogTitle>
            <DialogDescription>These answers fill the NCK CPD Secret Code Award Application Form for this session.</DialogDescription>
          </DialogHeader>
          <label className="block space-y-1 text-sm">
            <span className="font-medium">Session date</span>
            <input
              className="h-10 w-full rounded-md border bg-background px-3 text-sm"
              type="date"
              value={eventDateAt}
              onChange={event => setEventDateAt(event.target.value)}
            />
          </label>
          <NckSessionDetailsFields idPrefix={`edit-nck-${eventId}`} value={draft} onChange={(_, next) => setDraft(next)} />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" onClick={() => setEditOpen(false)}>
              Cancel
            </Button>
            <Button type="button" onClick={saveDetails} disabled={updateDetails.isPending}>
              {updateDetails.isPending ? "Saving…" : "Save NCK details"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
