import { useState } from "react";
import { Link } from "wouter";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { trpc } from "@/lib/trpc";

/** Shown to a learner right after they say they did BLS elsewhere. */
export const BLS_DONE_ELSEWHERE_MESSAGE = "Your AHA card proves you passed. Code Ready proves you're ready.";

/**
 * "Done BLS elsewhere" for a learner with an unpaid or unfinished BLS enrolment. We never ask for a card or code.
 * Month and year are optional, and the marketing box starts unticked: it is the learner's opt-in, not ours.
 * Shows nothing when there is no BLS enrolment that can be closed.
 */
export function BlsDoneElsewhereCard() {
  const utils = trpc.useUtils();
  const offer = trpc.enrollment.getBlsDoneElsewhere.useQuery(undefined, { retry: false });
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState("");
  const [marketing, setMarketing] = useState(false);
  const [done, setDone] = useState(false);

  const mark = trpc.enrollment.markBlsDoneElsewhere.useMutation({
    onSuccess: async () => {
      setDone(true);
      await Promise.all([
        utils.enrollment.getBlsDoneElsewhere.invalidate(),
        utils.enrollment.getByUserId.invalidate(),
        utils.trainingJourney.getMine.invalidate(),
        utils.payments.getMyUnifiedPaymentLedger.invalidate(),
      ]);
    },
    onError: (error) => toast.error(error.message || "Could not save that. Please try again."),
  });

  if (done) {
    return (
      <Card id="bls-done-elsewhere" className="scroll-mt-24 md:col-span-3 border-teal-200 bg-teal-50/60" role="status">
        <CardContent className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="text-base font-semibold text-teal-950">{BLS_DONE_ELSEWHERE_MESSAGE}</p>
            <p className="mt-1 text-sm text-teal-900">Your BLS enrolment is closed. To become Code Ready you start with a BLS refresher, then ACLS.</p>
          </div>
          <Button asChild size="sm" className="shrink-0">
            <Link href="/code-ready">See Code Ready</Link>
          </Button>
        </CardContent>
      </Card>
    );
  }

  const closable = offer.data?.closable;
  if (!closable) return null;

  return (
    <Card id="bls-done-elsewhere" className="scroll-mt-24 md:col-span-3 border-slate-200">
      <CardHeader className="pb-2">
        <CardTitle className="text-base">Already did BLS somewhere else?</CardTitle>
        <CardDescription>
          Tell us and we will close this enrolment and stop the reminders. You do not need to send your card or code.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {!open ? (
          <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
            I did BLS elsewhere
          </Button>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              mark.mutate({ enrollmentId: closable.id, month: month || undefined, marketingOptIn: marketing });
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="bls-elsewhere-month">When did you do it? (optional)</Label>
              <Input id="bls-elsewhere-month" type="month" value={month} max={new Date().toISOString().slice(0, 7)} onChange={(event) => setMonth(event.target.value)} className="max-w-[12rem]" />
              <p className="text-xs text-muted-foreground">Month and year only. A BLS card lasts 2 years, so we can remind you about 3 months before yours runs out.</p>
            </div>
            <div className="flex items-start gap-2">
              <Checkbox id="bls-elsewhere-marketing" checked={marketing} onCheckedChange={(value) => setMarketing(value === true)} className="mt-0.5" />
              <div>
                <Label htmlFor="bls-elsewhere-marketing" className="font-medium">Send me Code Ready news</Label>
                <p className="text-xs text-muted-foreground">Optional. We only email you about Code Ready if you tick this, and you can stop at any time.</p>
              </div>
            </div>
            {closable.amountPaid > 0 ? (
              <p className="text-xs text-muted-foreground">Anything you have already paid stays on your record.</p>
            ) : null}
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={mark.isPending}>
                {mark.isPending ? "Saving…" : "Close this enrolment"}
              </Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)} disabled={mark.isPending}>
                Not now
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
