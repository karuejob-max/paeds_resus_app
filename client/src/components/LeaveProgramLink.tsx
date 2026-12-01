import { useState } from "react";
import { toast } from "sonner";
import { trpc } from "@/lib/trpc";
import { Button } from "@/components/ui/button";

/** "I am not continuing this programme": stops the reminders for someone who got their certification another way. Records are kept. */
export function LeaveProgramLink({ program }: { program: "nerp" | "ierp" }) {
  const [asking, setAsking] = useState(false);
  const utils = trpc.useUtils();
  const done = async () => {
    toast.success("Done. You will no longer be reminded about this programme. Your records are kept.");
    await Promise.all([utils.nerp.getJourneyStatus.invalidate(), utils.ierp.getSummary.invalidate(), utils.ierp.getMyEnrollment.invalidate(), utils.nerp.getMyEnrollment.invalidate()]);
  };
  const onError = (e: { message: string }) => toast.error(e.message);
  const nerp = trpc.nerp.leaveProgram.useMutation({ onSuccess: done, onError });
  const ierp = trpc.ierp.withdrawFromProgram.useMutation({ onSuccess: done, onError });
  const pending = nerp.isPending || ierp.isPending;
  const name = program === "nerp" ? "NERP" : "IERP";
  if (!asking) return <button type="button" className="text-xs text-muted-foreground underline" onClick={() => setAsking(true)}>I am not continuing with {name} (for example, I got my certification another way)</button>;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border bg-muted/40 p-2 text-xs">
      <span>Leave {name}? Your certificates and records stay; the reminders stop.</span>
      <Button type="button" size="sm" variant="destructive" disabled={pending} onClick={() => (program === "nerp" ? nerp.mutate() : ierp.mutate())}>Yes, leave {name}</Button>
      <Button type="button" size="sm" variant="outline" disabled={pending} onClick={() => setAsking(false)}>Keep it</Button>
    </div>
  );
}
