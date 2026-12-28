import { useEffect, useRef, useState } from "react";
import { CheckCircle2, ExternalLink, Loader2, XCircle } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { trpc } from "@/lib/trpc";

export default function CodeReadyCommunityVerifyEmail() {
  const verifyEmail = trpc.community.verifyEmail.useMutation();
  const started = useRef(false);
  const [state, setState] = useState<"loading" | "success" | "error">("loading");
  const [joinUrl, setJoinUrl] = useState<string | null>(null);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    const token = new URLSearchParams(window.location.search).get("token");
    if (!token) {
      setState("error");
      return;
    }
    verifyEmail.mutate(
      { token },
      {
        onSuccess: result => {
          setJoinUrl(result.joinUrl);
          setState("success");
        },
        onError: () => setState("error"),
      },
    );
  }, [verifyEmail]);

  return (
    <main className="min-h-[70vh] bg-slate-50/70 px-4 py-16 dark:bg-slate-950/30">
      <Card className="mx-auto max-w-xl">
        <CardHeader>
          <CardTitle>Email verification</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          {state === "loading" ? (
            <div className="flex items-center gap-3 text-muted-foreground" role="status">
              <Loader2 className="h-5 w-5 animate-spin" />
              Verifying your email…
            </div>
          ) : state === "success" ? (
            <div className="space-y-4">
              <div className="rounded-xl bg-emerald-50 p-4 text-emerald-900 dark:bg-emerald-950/30 dark:text-emerald-100">
                <CheckCircle2 className="mb-2 h-6 w-6" />
                <p className="font-medium">Email verified successfully.</p>
                <p className="mt-1 text-sm">
                  Your registration is confirmed. Use the session link below and keep the email we send you for your records.
                </p>
                {joinUrl ? (
                  <Button asChild className="w-full">
                    <a href={joinUrl} target="_blank" rel="noreferrer">
                      Join the session <ExternalLink className="ml-2 h-4 w-4" />
                    </a>
                  </Button>
                ) : (
                  <p className="text-sm">Your session link will be sent when the session mapping is ready.</p>
                )}
              </div>
              <Button asChild className="w-full">
                <a href="/code-ready-community">
                  Return to Code Ready Community <ExternalLink className="ml-2 h-4 w-4" />
                </a>
              </Button>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl bg-red-50 p-4 text-red-900 dark:bg-red-950/30 dark:text-red-100">
                <XCircle className="mb-2 h-6 w-6" />
                <p className="font-medium">This verification link could not be completed.</p>
                <p className="mt-1 text-sm">
                  It may be missing, expired, or already used. Please contact Paeds Resus if you need a new link.
                </p>
              </div>
              <Button asChild variant="outline" className="w-full">
                <a href="/code-ready-community">Return to Code Ready Community</a>
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
