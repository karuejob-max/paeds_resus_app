import { useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { trpc } from "@/lib/trpc";

/** Closed enrolment label for admin screens. */
export function DoneElsewhereBadge({ month }: { month?: string | null }) {
  return (
    <span className="inline-flex items-center rounded-md border border-teal-300 bg-teal-50 px-2 py-0.5 text-xs font-medium text-teal-900">
      BLS done elsewhere{month ? ` · ${month}` : ""}
    </span>
  );
}

/**
 * Admin action for a learner who says on WhatsApp that they did BLS elsewhere. Month and year are optional.
 * There is no marketing option here: only the learner can opt in to marketing.
 */
export function AdminBlsDoneElsewhereButton({ enrollmentId, onDone }: { enrollmentId: number; onDone?: () => void }) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState("");
  const mark = trpc.enrollment.adminMarkBlsDoneElsewhere.useMutation({
    onSuccess: () => {
      toast.success("Enrolment closed as BLS done elsewhere.");
      setOpen(false);
      onDone?.();
    },
    onError: (error) => toast.error(error.message || "Could not close this enrolment."),
  });

  if (!open) {
    return (
      <Button type="button" size="sm" variant="outline" onClick={() => setOpen(true)}>
        Mark BLS done elsewhere
      </Button>
    );
  }
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2 rounded-md border border-slate-200 p-2"
      onSubmit={(event) => {
        event.preventDefault();
        mark.mutate({ enrollmentId, month: month || undefined });
      }}
    >
      <label className="text-xs text-slate-600">
        Month done (optional)
        <Input type="month" value={month} max={new Date().toISOString().slice(0, 7)} onChange={(event) => setMonth(event.target.value)} className="mt-1 h-8 w-40" />
      </label>
      <Button type="submit" size="sm" disabled={mark.isPending}>{mark.isPending ? "Saving…" : "Close enrolment"}</Button>
      <Button type="button" size="sm" variant="ghost" onClick={() => setOpen(false)} disabled={mark.isPending}>Cancel</Button>
      <p className="basis-full text-xs text-slate-500">Closes the enrolment, stops its reminders and unpaid counts. The learner is not added to any marketing list.</p>
    </form>
  );
}
