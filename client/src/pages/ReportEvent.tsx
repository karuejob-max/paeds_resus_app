import { useState } from "react";
import { Link, useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { eventReportPath } from "@shared/event-report-route";

/** One front door for safe reporting: ask the patient's age, then open Care Signal (under 18) or Code Signal (18 and over). */
export default function ReportEvent() {
  const [, setLocation] = useLocation();
  const [age, setAge] = useState("");
  const target = eventReportPath(age === "" ? null : Number(age));
  return (
    <div className="min-h-screen bg-slate-50 pb-20">
      <div className="mx-auto max-w-xl space-y-5 px-4 py-8">
        <div>
          <p className="text-sm font-semibold uppercase tracking-wide text-primary">Safe reporting</p>
          <h1 className="text-2xl font-bold sm:text-3xl">Report an event or near miss</h1>
          <p className="mt-1 text-muted-foreground">Reports are for learning, not blame. We start with the patient&apos;s age so you reach the right form.</p>
        </div>
        <Card>
          <CardHeader className="pb-3">
            <CardTitle className="text-lg">How old was the patient?</CardTitle>
            <CardDescription>Do not enter names or any patient identifiers.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="space-y-1.5">
              <Label htmlFor="patient-age">Age in years (use 0 for a baby under one year)</Label>
              <Input id="patient-age" inputMode="numeric" type="number" min={0} max={120} value={age} onChange={e => setAge(e.target.value)} placeholder="e.g. 4 or 52" />
            </div>
            <Button className="w-full sm:w-auto" disabled={!target} onClick={() => target && setLocation(target)}>
              {target === "/care-signal" ? "Continue to Care Signal" : target === "/code-signal" ? "Continue to Code Signal" : "Continue"}
            </Button>
            <div className="grid gap-2 pt-2 sm:grid-cols-2">
              <Link href="/care-signal" className="rounded-md border bg-background p-3 text-sm hover:shadow-md"><span className="font-semibold">Care Signal</span><br /><span className="text-muted-foreground">Patient under 18 years</span></Link>
              <Link href="/code-signal" className="rounded-md border bg-background p-3 text-sm hover:shadow-md"><span className="font-semibold">Code Signal</span><br /><span className="text-muted-foreground">Patient 18 years or over</span></Link>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
