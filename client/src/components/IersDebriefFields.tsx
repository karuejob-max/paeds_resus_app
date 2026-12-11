import { Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";

export type DebriefPriority = "critical" | "high" | "medium" | "low";

export type DebriefDraft = {
  wentWell: string;
  /** ownerUserId undefined means the person closing the debrief. */
  fixes: Array<{ title: string; priority: DebriefPriority; ownerUserId?: number }>;
};

export type DebriefOwnerOption = { userId: number; name: string };

export const EMPTY_DEBRIEF: DebriefDraft = { wentWell: "", fixes: [] };

const PRIORITIES: Array<[DebriefPriority, string]> = [
  ["critical", "Critical (7 days)"],
  ["high", "High (14 days)"],
  ["medium", "Medium (30 days)"],
  ["low", "Low (30 days)"],
];

/** Converts the form into the server's structured debrief shape, dropping blank lines. */
export function toStructuredDebrief(draft: DebriefDraft) {
  return {
    wentWell: draft.wentWell
      .split("\n")
      .map(line => line.trim())
      .filter(line => line.length >= 2)
      .slice(0, 10),
    improvements: draft.fixes
      .map(fix => ({
        title: fix.title.trim(),
        priority: fix.priority,
        ...(fix.ownerUserId ? { ownerUserId: fix.ownerUserId } : {}),
      }))
      .filter(fix => fix.title.length >= 3)
      .slice(0, 10),
  };
}

/**
 * What went well and what to fix. Each fix becomes an action item owned by
 * the team member picked for it (the person closing the debrief by default),
 * due by its priority (IERMS 3.3: 30 days).
 */
export function IersDebriefFields({
  idPrefix,
  value,
  onChange,
  owners = [],
  currentUserId,
}: {
  idPrefix: string;
  value: DebriefDraft;
  onChange: (next: DebriefDraft) => void;
  /** Active members a fix can be assigned to. */
  owners?: DebriefOwnerOption[];
  currentUserId?: number;
}) {
  const otherOwners = owners.filter(owner => owner.userId !== currentUserId);
  const setFix = (index: number, patch: Partial<DebriefDraft["fixes"][number]>) =>
    onChange({
      ...value,
      fixes: value.fixes.map((fix, i) => (i === index ? { ...fix, ...patch } : fix)),
    });

  return (
    <div className="space-y-3 rounded-md border bg-slate-50/60 p-3">
      <div className="space-y-1">
        <Label htmlFor={`${idPrefix}-went-well`}>What went well (one per line)</Label>
        <Textarea
          id={`${idPrefix}-went-well`}
          rows={2}
          value={value.wentWell}
          onChange={event => onChange({ ...value, wentWell: event.target.value })}
          placeholder="e.g. Compressions started within a minute"
        />
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">What to fix</p>
        <p className="text-xs text-muted-foreground">
          Each item becomes an action item for the person you pick (you, if nobody is picked), with a due date set by its priority. They are notified. A response slower than the target, or with no recorded arrival, adds an action automatically.
        </p>
        {value.fixes.map((fix, index) => (
          <div key={index} className="flex flex-wrap items-center gap-2" data-testid="debrief-fix-row">
            <Input
              aria-label={`Fix ${index + 1}`}
              className="min-w-0 flex-1"
              value={fix.title}
              onChange={event => setFix(index, { title: event.target.value })}
              placeholder="e.g. Restock infant bag-valve-mask on Ward B cart"
            />
            <select
              aria-label={`Priority for fix ${index + 1}`}
              className="h-10 rounded-md border border-input bg-background px-2 text-sm"
              value={fix.priority}
              onChange={event => setFix(index, { priority: event.target.value as DebriefPriority })}
            >
              {PRIORITIES.map(([priority, text]) => (
                <option key={priority} value={priority}>
                  {text}
                </option>
              ))}
            </select>
            {otherOwners.length > 0 && (
              <select
                aria-label={`Owner for fix ${index + 1}`}
                className="h-10 max-w-[12rem] rounded-md border border-input bg-background px-2 text-sm"
                value={fix.ownerUserId ? String(fix.ownerUserId) : ""}
                onChange={event =>
                  setFix(index, { ownerUserId: event.target.value ? Number(event.target.value) : undefined })
                }
              >
                <option value="">Me</option>
                {otherOwners.map(owner => (
                  <option key={owner.userId} value={owner.userId}>
                    {owner.name}
                  </option>
                ))}
              </select>
            )}
            <Button
              type="button"
              size="icon"
              variant="ghost"
              aria-label={`Remove fix ${index + 1}`}
              onClick={() => onChange({ ...value, fixes: value.fixes.filter((_, i) => i !== index) })}
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        ))}
        {value.fixes.length < 10 && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => onChange({ ...value, fixes: [...value.fixes, { title: "", priority: "medium" }] })}
          >
            <Plus className="mr-1 h-4 w-4" />
            Add something to fix
          </Button>
        )}
      </div>
    </div>
  );
}
