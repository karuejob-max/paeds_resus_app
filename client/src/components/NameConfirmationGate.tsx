import { useEffect, useState } from "react";
import { useLocation } from "wouter";
import { toast } from "sonner";
import { useAuth } from "@/_core/hooks/useAuth";
import { trpc } from "@/lib/trpc";
import { checkFullName } from "@shared/person-name";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";

/** Pages where a person is signing in or reading legal text: never interrupt them there. */
const QUIET_PATHS = /^\/(login|register|terms|privacy|forgot|reset|logout)/;

/**
 * Asks every signed-in person to confirm the spelling of their full name once, before they carry on.
 * Certificates, rotas and licence checks all rely on the same spelling.
 */
export default function NameConfirmationGate() {
  const { isAuthenticated } = useAuth();
  const [path] = useLocation();
  const utils = trpc.useUtils();
  const status = trpc.personName.status.useQuery(undefined, { enabled: isAuthenticated, retry: false, staleTime: 1000 * 60 * 10 });
  const [name, setName] = useState("");
  const [onlyTwo, setOnlyTwo] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (status.data && !status.data.confirmed) setName(status.data.name); }, [status.data]);
  const confirm = trpc.personName.confirm.useMutation({
    onSuccess: async () => { toast.success("Thank you. Your name is confirmed."); await utils.personName.status.invalidate(); await utils.auth.me.invalidate(); },
    onError: e => setError(e.data?.code === "BAD_REQUEST" || e.data?.code === "PRECONDITION_FAILED" ? e.message : "We could not save that just now. Please try again."),
  });

  const open = isAuthenticated && status.data?.confirmed === false && !QUIET_PATHS.test(path);
  const check = checkFullName(name, { onlyTwoNames: onlyTwo });

  return (
    <Dialog open={open} onOpenChange={() => undefined}>
      <DialogContent className="max-w-md [&>button]:hidden" onInteractOutside={e => e.preventDefault()} onEscapeKeyDown={e => e.preventDefault()}>
        <DialogHeader>
          <DialogTitle>Please confirm your full name</DialogTitle>
          <DialogDescription>
            Your certificates, duty rotas and licence checks are matched to you by name, so it must be spelled the same everywhere. Enter your first, middle and surname as they appear on your ID. This takes a few seconds and you only do it once.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={e => { e.preventDefault(); setError(""); if (!check.ok) { setError(check.message); return; } confirm.mutate({ name: check.name, onlyTwoNames: onlyTwo }); }}>
          <div className="space-y-1.5">
            <Label htmlFor="confirm-full-name">Full name</Label>
            <Input id="confirm-full-name" autoComplete="name" value={name} placeholder="e.g. Jane Wanjiru Muthoni" onChange={e => setName(e.target.value)} />
          </div>
          <label className="flex items-center gap-2 text-sm text-muted-foreground">
            <input type="checkbox" checked={onlyTwo} onChange={e => setOnlyTwo(e.target.checked)} />
            I only have two names
          </label>
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
          <Button type="submit" className="w-full" disabled={confirm.isPending}>{confirm.isPending ? "Saving…" : "Confirm my name"}</Button>
        </form>
      </DialogContent>
    </Dialog>
  );
}
