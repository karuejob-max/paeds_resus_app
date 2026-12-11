import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  durationHours,
  formatDurationHours,
  nckSessionDetailsSchema,
  sessionTimesSchema,
  suggestNckDetails,
  type NckSessionDetails,
} from "@shared/cpd-nck-form";

/** Draft state for the NCK CPD Secret Code Award Application Form fields. */
export type NckDraft = {
  scheduledStartTime: string;
  scheduledEndTime: string;
  venue: string;
  mainOutcome: string;
  learningObjectives: string[];
  targetParticipants: string;
  expectedParticipants: string;
  teachingStrategy: string;
  deliveryMode: string;
  learnerActivities: string;
  evaluationMethod: string;
};

export type NckDraftKey = keyof NckDraft;

export function emptyNckDraft(): NckDraft {
  return {
    scheduledStartTime: "",
    scheduledEndTime: "",
    venue: "",
    mainOutcome: "",
    learningObjectives: ["", "", ""],
    targetParticipants: "",
    expectedParticipants: "",
    teachingStrategy: "",
    deliveryMode: "",
    learnerActivities: "",
    evaluationMethod: "",
  };
}

type PreviousSession = {
  venue: string | null;
  targetParticipants: string | null;
  expectedParticipants: number | null;
  teachingStrategy: string | null;
  deliveryMode: string | null;
  learnerActivities: string | null;
  evaluationMethod: string | null;
  scheduledStartTime: string | null;
  scheduledEndTime: string | null;
} | null;

/**
 * Suggested values: the last session of the same kind wins, then typical values.
 * Only fields the person has not edited are replaced.
 */
export function applyNckSuggestions(
  draft: NckDraft,
  touched: Set<NckDraftKey>,
  input: {
    departmentScoped: boolean;
    departmentName?: string | null;
    institutionName?: string | null;
    isCaseReview?: boolean;
    previous?: PreviousSession;
  },
): NckDraft {
  const typical = suggestNckDetails(input);
  const prev = input.previous;
  const pick = (key: NckDraftKey, fromPrevious: string | null | undefined, fallback: string) =>
    touched.has(key) ? (draft[key] as string) : fromPrevious?.trim() || fallback;
  return {
    ...draft,
    scheduledStartTime: pick("scheduledStartTime", prev?.scheduledStartTime, typical.scheduledStartTime),
    scheduledEndTime: pick("scheduledEndTime", prev?.scheduledEndTime, typical.scheduledEndTime),
    venue: pick("venue", prev?.venue, typical.venue),
    mainOutcome: touched.has("mainOutcome") ? draft.mainOutcome : typical.mainOutcome || draft.mainOutcome,
    targetParticipants: pick("targetParticipants", prev?.targetParticipants, typical.targetParticipants),
    expectedParticipants: pick(
      "expectedParticipants",
      prev?.expectedParticipants != null ? String(prev.expectedParticipants) : null,
      String(typical.expectedParticipants),
    ),
    teachingStrategy: pick("teachingStrategy", prev?.teachingStrategy, typical.teachingStrategy),
    deliveryMode: pick("deliveryMode", prev?.deliveryMode, typical.deliveryMode),
    learnerActivities: pick("learnerActivities", prev?.learnerActivities, typical.learnerActivities),
    evaluationMethod: pick("evaluationMethod", prev?.evaluationMethod, typical.evaluationMethod),
  };
}

/** Validate a draft; returns the payload or the first message to show. */
export function validateNckDraft(draft: NckDraft):
  | { ok: true; times: { scheduledStartTime: string; scheduledEndTime: string }; details: NckSessionDetails }
  | { ok: false; message: string } {
  const times = sessionTimesSchema.safeParse({
    scheduledStartTime: draft.scheduledStartTime,
    scheduledEndTime: draft.scheduledEndTime,
  });
  if (!times.success) return { ok: false, message: times.error.issues[0]?.message ?? "Check the session times." };
  const details = nckSessionDetailsSchema.safeParse({
    venue: draft.venue,
    mainOutcome: draft.mainOutcome,
    learningObjectives: draft.learningObjectives,
    targetParticipants: draft.targetParticipants,
    expectedParticipants: draft.expectedParticipants.trim() ? Number(draft.expectedParticipants) : NaN,
    teachingStrategy: draft.teachingStrategy,
    deliveryMode: draft.deliveryMode,
    learnerActivities: draft.learnerActivities,
    evaluationMethod: draft.evaluationMethod,
  });
  if (!details.success) {
    const issue = details.error.issues[0];
    const message = issue?.path[0] === "expectedParticipants"
      ? "Enter the expected number of participants."
      : issue?.message ?? "Complete the NCK form fields.";
    return { ok: false, message };
  }
  return { ok: true, times: times.data, details: details.data };
}

const inputClass = "h-10 w-full min-w-0 max-w-full rounded-md border bg-background px-3 text-sm";

function Labelled({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block min-w-0 space-y-1 text-sm">
      <span className="font-medium">{label}</span>
      {children}
      {hint ? <span className="block text-xs text-muted-foreground">{hint}</span> : null}
    </label>
  );
}

export default function NckSessionDetailsFields({
  value,
  onChange,
  idPrefix = "nck",
}: {
  value: NckDraft;
  onChange: (key: NckDraftKey, next: NckDraft) => void;
  idPrefix?: string;
}) {
  const set = <K extends NckDraftKey>(key: K, next: NckDraft[K]) => onChange(key, { ...value, [key]: next });
  const hours = durationHours(value.scheduledStartTime, value.scheduledEndTime);
  const objectives = value.learningObjectives;

  return (
    <div className="space-y-4 rounded-lg border border-emerald-200 bg-emerald-50/30 p-4 dark:border-emerald-900 dark:bg-emerald-950/10">
      <div>
        <p className="font-medium">NCK CPD code form</p>
        <p className="text-xs text-muted-foreground">
          Everything the Nursing Council of Kenya asks for on the CPD Secret Code Award Application Form. The form is
          generated from these answers, so they must be complete before the code can be requested.
        </p>
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-3">
        <Labelled label="Starts">
          <input
            id={`${idPrefix}-start`}
            className={inputClass}
            type="time"
            value={value.scheduledStartTime}
            onChange={event => set("scheduledStartTime", event.target.value)}
          />
        </Labelled>
        <Labelled label="Ends">
          <input
            id={`${idPrefix}-end`}
            className={inputClass}
            type="time"
            value={value.scheduledEndTime}
            onChange={event => set("scheduledEndTime", event.target.value)}
          />
        </Labelled>
        <Labelled label="Duration">
          <div className="flex h-10 items-center rounded-md border bg-muted/40 px-3 text-sm text-muted-foreground">
            {hours ? formatDurationHours(hours) : "Set start and end"}
          </div>
        </Labelled>
      </div>
      <Labelled label="Venue" hint="e.g. the hall for facility-wide CNEs, or the ward for departmental sessions.">
        <input id={`${idPrefix}-venue`} className={inputClass} value={value.venue} onChange={event => set("venue", event.target.value)} />
      </Labelled>
      <Labelled label="Description of CPD / main outcome">
        <textarea
          id={`${idPrefix}-outcome`}
          className="min-h-[64px] w-full rounded-md border bg-background px-3 py-2 text-sm"
          value={value.mainOutcome}
          onChange={event => set("mainOutcome", event.target.value)}
          placeholder="Learners will be able to…"
        />
      </Labelled>
      <div className="space-y-2">
        <p className="text-sm font-medium">Learning objectives (at least 3)</p>
        {objectives.map((objective, index) => (
          <div key={index} className="flex items-center gap-2">
            <span className="w-5 shrink-0 text-right text-xs text-muted-foreground">{index + 1}.</span>
            <input
              id={`${idPrefix}-objective-${index}`}
              className={inputClass}
              value={objective}
              onChange={event =>
                set("learningObjectives", objectives.map((item, i) => (i === index ? event.target.value : item)))
              }
              placeholder={index === 0 ? "e.g. Recognise the early signs of…" : ""}
            />
            {objectives.length > 3 ? (
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={`Remove objective ${index + 1}`}
                onClick={() => set("learningObjectives", objectives.filter((_, i) => i !== index))}
              >
                <Trash2 className="h-4 w-4" />
              </Button>
            ) : null}
          </div>
        ))}
        {objectives.length < 8 ? (
          <Button type="button" variant="outline" size="sm" onClick={() => set("learningObjectives", [...objectives, ""])}>
            <Plus className="mr-1 h-4 w-4" />
            Add objective
          </Button>
        ) : null}
      </div>
      <div className="grid min-w-0 gap-3 sm:grid-cols-2">
        <Labelled label="Target participants">
          <input
            id={`${idPrefix}-target`}
            className={inputClass}
            value={value.targetParticipants}
            onChange={event => set("targetParticipants", event.target.value)}
          />
        </Labelled>
        <Labelled label="Expected number of participants">
          <input
            id={`${idPrefix}-expected`}
            className={inputClass}
            type="number"
            min="1"
            value={value.expectedParticipants}
            onChange={event => set("expectedParticipants", event.target.value)}
          />
        </Labelled>
        <Labelled label="Teaching strategy">
          <input
            id={`${idPrefix}-strategy`}
            className={inputClass}
            value={value.teachingStrategy}
            onChange={event => set("teachingStrategy", event.target.value)}
          />
        </Labelled>
        <Labelled label="Delivery mode">
          <input
            id={`${idPrefix}-mode`}
            className={inputClass}
            value={value.deliveryMode}
            onChange={event => set("deliveryMode", event.target.value)}
          />
        </Labelled>
        <Labelled label="Learner activities">
          <input
            id={`${idPrefix}-activities`}
            className={inputClass}
            value={value.learnerActivities}
            onChange={event => set("learnerActivities", event.target.value)}
          />
        </Labelled>
        <Labelled label="Method of evaluation">
          <input
            id={`${idPrefix}-evaluation`}
            className={inputClass}
            value={value.evaluationMethod}
            onChange={event => set("evaluationMethod", event.target.value)}
          />
        </Labelled>
      </div>
    </div>
  );
}
