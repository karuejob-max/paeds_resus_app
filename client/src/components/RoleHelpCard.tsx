import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import type { MyRoleLine } from "@/components/MyRolesStrip";

type Help = { can: string[]; actions: Array<"team" | "readiness" | "learning" | "quality"> };

const HELP: Record<string, Help> = {
  "Departmental Head": { can: ["Appoint your Deputy Departmental Head", "Appoint your department's ERCo and CPD Coordinator, and their deputies", "Build your department's duty rota and UTL / ERT assignments", "Create CPD sessions and choose presenters", "Record equipment audits and quality reports for your department", "Place interns in your department with dates and a supervisor", "Set drill rhythms and run drills for your department", "Set the dates you are away, so your Deputy shows as acting head"], actions: ["team", "readiness", "learning"] },
  "Deputy Departmental Head": { can: ["Work alongside your Departmental Head on the department's team, duty rota, CPD sessions and drills", "Record equipment audits and quality reports for your department", "Show as acting head while the Head is away", "Your authority runs while the Head's appointment is active"], actions: ["team", "readiness", "learning"] },
  "Departmental ERCo": { can: ["Run your department's duty rota and UTL / ERT assignments", "Record crash-cart and equipment audits", "Raise quality reports for your department"], actions: ["readiness", "quality"] },
  "Deputy Departmental ERCo": { can: ["Cover the Departmental ERCo: rota, assignments and equipment audits"], actions: ["readiness"] },
  "Backup Departmental ERCo": { can: ["Cover the Departmental ERCo: rota, assignments and equipment audits"], actions: ["readiness"] },
  "Departmental CPD Coordinator": { can: ["Create CPD sessions for your department and choose presenters", "Verify attendance and follow up learning gaps"], actions: ["learning"] },
  "Deputy Departmental CPD Coordinator": { can: ["Cover the Departmental CPD Coordinator for sessions and attendance"], actions: ["learning"] },
  "Emergency Readiness Chair": { can: ["Oversee readiness for the whole institution: departments, rotas, equipment, drills and evidence", "Review quality reports and the executive snapshot"], actions: ["readiness", "quality"] },
  "CPD Chairperson": { can: ["Oversee CPD for the whole institution: sessions, presenters, attendance and certificates", "Review learning gaps across departments"], actions: ["learning"] },
};

/** Plain "what can I do here" for people who hold a scoped role. */
export function RoleHelpCard({ roles, onOpenTeam, onOpenReadiness, onOpenLearning, onOpenQuality }: { roles?: MyRoleLine[]; onOpenTeam?: () => void; onOpenReadiness: () => void; onOpenLearning: () => void; onOpenQuality?: () => void }) {
  const labels = Array.from(new Set((roles ?? []).filter(role => !role.pending).map(role => role.label))).filter(label => HELP[label]);
  if (!labels.length) return null;
  const can = Array.from(new Set(labels.flatMap(label => HELP[label].can)));
  const actions = new Set(labels.flatMap(label => HELP[label].actions));
  return (
    <Card data-role-help>
      <CardHeader className="pb-2">
        <CardTitle className="text-base">What you can do here</CardTitle>
        <CardDescription>Based on your appointment{labels.length > 1 ? "s" : ""}: {labels.join(", ")}.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <ul className="list-disc space-y-1 pl-5 text-sm">{can.map(line => <li key={line}>{line}</li>)}</ul>
        <div className="flex flex-wrap gap-2">
          {actions.has("team") && onOpenTeam ? <Button size="sm" variant="outline" onClick={onOpenTeam}>My department team</Button> : null}
          {actions.has("readiness") ? <Button size="sm" variant="outline" onClick={onOpenReadiness}>Readiness and duty rota</Button> : null}
          {actions.has("learning") ? <Button size="sm" variant="outline" onClick={onOpenLearning}>Learning and CPD</Button> : null}
          {actions.has("quality") && onOpenQuality ? <Button size="sm" variant="outline" onClick={onOpenQuality}>Quality improvement</Button> : null}
        </div>
      </CardContent>
    </Card>
  );
}
