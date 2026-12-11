import { useState } from "react";
import { Flag } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { trpc } from "@/lib/trpc";

/** "Flag an error" on any ACLS Hub content. Never blocks the learner; goes to the clinical team. */
export function AclsFlagButton({ itemId, label = "Flag an error", className, title = "Flag an error", intro, placeholder }: { itemId: string; label?: string; className?: string; title?: string; intro?: string; placeholder?: string }) {
  const [open, setOpen] = useState(false);
  const [message, setMessage] = useState("");
  const flag = trpc.aclsReview.flagItem.useMutation({
    onSuccess: (r) => { toast.success(`Thank you. Sent to the clinical team${r.ticketId ? ` (reference #${r.ticketId})` : ""}.`); setMessage(""); setOpen(false); },
    onError: (e) => toast.error(e.message),
  });
  return <Dialog open={open} onOpenChange={setOpen}>
    <DialogTrigger asChild><button type="button" className={`inline-flex items-center gap-1 text-xs text-slate-400 underline-offset-2 hover:text-amber-300 hover:underline ${className ?? ""}`}><Flag className="h-3 w-3" />{label}</button></DialogTrigger>
    <DialogContent className="max-w-md mx-4">
      <DialogHeader><DialogTitle>{title}</DialogTitle><DialogDescription>{intro ?? "Even experts miss things, and so do we. Tell us what looks wrong or unsafe. You are helping every learner after you. You can keep practising while the team looks into it."}</DialogDescription></DialogHeader>
      <div className="space-y-2"><Label htmlFor={`flag-${itemId}`}>{intro ? "Your message" : "What looks wrong?"}</Label><Textarea id={`flag-${itemId}`} rows={4} value={message} onChange={(e) => setMessage(e.target.value)} placeholder={placeholder ?? "e.g. this dose differs from my protocol; the rhythm shown does not match the description"} /></div>
      <DialogFooter><Button disabled={message.trim().length < 10 || flag.isPending} onClick={() => flag.mutate({ itemId, message: message.trim(), pageUrl: typeof window !== "undefined" ? window.location.pathname : undefined })}>{flag.isPending ? "Sending…" : "Send"}</Button></DialogFooter>
    </DialogContent>
  </Dialog>;
}
