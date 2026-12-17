import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { trpc } from "@/lib/trpc";

const NAME = { nerp: "NERP", ierp: "IERP" } as const;

/**
 * NERP and IERP are closed to new sign-ups. Their old addresses still work: a learner already in the
 * programme sees their page as before, and everyone else is pointed to Code Ready.
 */
export function ClosedUnlessEnrolled({ programme, children }: { programme: keyof typeof NAME; children: React.ReactNode }) {
  const q = trpc.codeReady.oldProgrammes.useQuery(undefined, { retry: false });
  if (q.isLoading) return <div className="flex min-h-[40vh] items-center justify-center"><Loader2 className="h-6 w-6 animate-spin" aria-label="Loading" /></div>;
  if (q.data?.open || q.data?.[programme]) return <>{children}</>;
  return <ProgrammeMoved programme={programme} />;
}

export function ProgrammeMoved({ programme }: { programme: keyof typeof NAME }) {
  return (
    <div className="mx-auto max-w-2xl p-4">
      <Card>
        <CardHeader>
          <CardTitle>{NAME[programme]} is now Code Ready</CardTitle>
          <CardDescription>{NAME[programme]} is closed to new sign-ups.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3 text-sm">
          <p>Code Ready gets your ward team trained in BLS and ACLS, starting with KES 1,000.</p>
          <Button asChild><a href="/code-ready">See Code Ready</a></Button>
          <p>Already in {NAME[programme]}? <a className="underline" href={programme === "nerp" ? "/login?next=%2Fprograms%2Fnerp-acls" : "/login?next=%2Fprograms%2Fierp"}>Sign in</a> and your learning is where you left it.</p>
        </CardContent>
      </Card>
    </div>
  );
}
