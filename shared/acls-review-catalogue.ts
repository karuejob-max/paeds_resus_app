import { ADULT_ACLS_CASE_DEFINITIONS } from "./adult-acls-case-definitions";
import { ADULT_ACLS_SCENARIOS, ADULT_ACLS_SCENARIO_VERSION, createAdultAclsSimulation, reduceAdultAclsSimulation, type AdultAclsScenarioId } from "./adult-acls-simulation-world";
import { ACLS_DRILL_BANK, ACLS_DRILL_PASS_CORRECT, ACLS_DRILL_QUESTIONS_PER_RUN, ACLS_DRILL_ROLES, ACLS_ROLE_INFO } from "./acls-role-drills";
import { ACLS_ROLE_RUN_PASS_RATIO, ROLE_CALLS, buildLeaderPath, roleCallItemId, resolveCallKey } from "./acls-role-runs";
import { ACLS_GUIDELINE_BASIS } from "./acls-guideline-basis";
import { PASS_SCORE } from "./acls-hub-progress";

export type ReviewKind = "standard" | "scenario" | "role_call" | "drill";
export type ReviewItem = { id: string; kind: ReviewKind; group: string; title: string; summary: string; lines: string[]; source: string; hash: string };

/** Small stable hash so an approval is tied to the exact wording the reviewer saw. */
export function contentHash(value: unknown): string {
  const text = JSON.stringify(value); let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(16).padStart(8, "0");
}
const mk = (item: Omit<ReviewItem, "hash">): ReviewItem => ({ ...item, hash: contentHash({ t: item.title, s: item.summary, l: item.lines }) });

const CALL_SOURCES: Record<string, string> = {
  start_cpr: "AHA 2025 Part 7 (adult BLS: CPR quality) and Part 9 (ALS)", defibrillate: "AHA 2025 Part 9: defibrillation", give_epinephrine: "AHA 2025 Part 9: vasopressors (1 mg every 3 to 5 min)",
  give_antiarrhythmic: "AHA 2025 Part 9: non-vasopressor medications (amiodarone 300 then 150 mg; lidocaine alternative)", reassess: "AHA 2025 Part 9: cardiac arrest algorithm (2-minute rhythm checks)",
  give_oxygen: "AHA 2025 Part 9 and ILCOR 2025: oxygen", assist_ventilation: "AHA 2025 Part 9: airway and ventilation", treat_reversible_cause: "AHA 2025 Part 9: reversible causes (H's and T's)",
  pace: "AHA 2025 Part 9: bradycardia, transcutaneous pacing", prepare_synchronized_cardioversion: "AHA 2025 Part 9: tachycardia, synchronised cardioversion", synchronized_cardioversion: "AHA 2025 Part 9: tachycardia, synchronised cardioversion",
  give_adenosine: "AHA 2025 Part 9: SVT, adenosine 6 then 12 mg", give_atropine: "AHA 2025 Part 9: bradycardia, atropine", "assess:rhythm": "AHA 2025 Part 9: rhythm recognition",
};

/** Everything a clinician needs to review, in one list with stable ids. */
export function buildReviewCatalogue(): ReviewItem[] {
  const items: ReviewItem[] = [];

  items.push(mk({ id: "standard:pass-marks", kind: "standard", group: "Standards", title: "Pass marks and gates", source: "Owner decision; no formal standard-setting yet",
    summary: "The numbers that decide whether a learner is cleared.",
    lines: [`Scenario pass: score ${PASS_SCORE} or more, no critical error, Standard mode.`, `Role drill: ${ACLS_DRILL_PASS_CORRECT} of ${ACLS_DRILL_QUESTIONS_PER_RUN} correct.`, `Live role run: ${Math.round(ACLS_ROLE_RUN_PASS_RATIO * 100)}% of the calls for that role.`, "Phase 2: every one of the 13 scenarios cleared and all six team roles cleared.", "Safe end state in scenarios: SpO2 at least 90 and systolic BP at least 90 (2025 AHA post-arrest targets are SpO2 90 to 98, carbon dioxide 35 to 45 mmHg and MAP at least 65)."] }));
  items.push(mk({ id: "standard:guideline-basis", kind: "standard", group: "Standards", title: "Guideline basis and known simplifications", source: ACLS_GUIDELINE_BASIS.source,
    summary: "What the hub teaches from, and where it is deliberately simpler.", lines: [...ACLS_GUIDELINE_BASIS.knownSimplifications] }));

  for (const d of ADULT_ACLS_CASE_DEFINITIONS) {
    const sc = ADULT_ACLS_SCENARIOS.find((x) => x.id === d.id)!;
    const lines = [`Family: ${d.family}`, ...d.guidelines.map((g) => `Basis: ${g}`), `Required actions: ${d.requiredEvents.map((r) => r.type + (r.code ? ` [${r.code}]` : "")).join(", ") || "see flags"}`,
      ...(d.requiresRhythmAssessment ? ["Rhythm must be assessed before treatment."] : []), ...(d.requiresPostRoscCare ? ["Post-ROSC care required (oxygen, ventilation, perfusion support, reassessment)."] : []),
      ...(d.poorChoices ?? []).map((p) => `Poor choice (score capped below pass): ${p.reason}`), ...(d.mustNotPassPaths ?? []).map((p) => `Must not pass: ${p.label}`)];
    items.push(mk({ id: `scenario:${d.id}`, kind: "scenario", group: "Scenarios", title: sc.title, source: `Engine ${ADULT_ACLS_SCENARIO_VERSION}; ${d.guidelines[0] ?? "AHA 2025"}`, summary: sc.subtitle, lines }));
  }

  // Live role-run calls: one item per role and order, with the monitor the learner sees when it is asked.
  const firstSeen = new Map<string, { scenario: string; state: string; leader: string }>();
  const scenariosFor = new Map<string, Set<string>>();
  for (const sc of ADULT_ACLS_SCENARIOS) {
    let st = createAdultAclsSimulation(sc.id as AdultAclsScenarioId, "team_leader", "guided");
    for (const step of buildLeaderPath(sc.id as AdultAclsScenarioId)) {
      for (const role of ACLS_DRILL_ROLES) {
        const key = resolveCallKey(role, step.command);
        const call = ROLE_CALLS[role][key]; if (!call || (call.only && !call.only.includes(sc.id))) continue;
        const id = roleCallItemId(role, key);
        if (!scenariosFor.has(id)) scenariosFor.set(id, new Set()); scenariosFor.get(id)!.add(sc.title);
        if (!firstSeen.has(id)) firstSeen.set(id, { scenario: sc.title, state: `${st.patient.rhythm.replace(/_/g, " ")}, HR ${st.patient.heartRate}, BP ${st.patient.systolicBp}/${st.patient.diastolicBp}, SpO2 ${st.patient.spo2}%, phase ${st.patient.phase}`, leader: step.leaderLine });
      }
      st = reduceAdultAclsSimulation(st, step.command);
    }
  }
  for (const role of ACLS_DRILL_ROLES) for (const [key, call] of Object.entries(ROLE_CALLS[role])) {
    const id = roleCallItemId(role, key); const seen = firstSeen.get(id);
    items.push(mk({ id, kind: "role_call", group: `Live role runs: ${ACLS_ROLE_INFO[role].title}`, title: `${ACLS_ROLE_INFO[role].title}: ${key}`, source: CALL_SOURCES[key] ?? (key.startsWith("treat_reversible_cause:") ? "AHA 2025 Part 10: special circumstances" : "AHA 2025 Part 9"),
      summary: call.prompt, lines: [seen ? `First shown in: ${seen.scenario}. ${seen.leader} Monitor then: ${seen.state}.` : "Not currently reachable in any case.", `Shown in: ${[...(scenariosFor.get(id) ?? [])].join("; ") || "none"}`, ...call.options.map((o, i) => `${i === call.correct ? "CORRECT" : "wrong  "}: ${o}`), `Why: ${call.why}`] }));
  }

  for (const q of ACLS_DRILL_BANK) items.push(mk({ id: `drill:${q.id}`, kind: "drill", group: `Quick drills: ${ACLS_ROLE_INFO[q.role].title}`, title: q.id, source: "AHA 2025 Part 7 / Part 9", summary: q.situation, lines: [...q.options.map((o, i) => `${i === q.correct ? "CORRECT" : "wrong  "}: ${o}`), `Why: ${q.why}`] }));
  return items;
}

export type ReviewState = { status: "approved" | "changes_requested" | "pending"; note?: string | null; reviewedAt?: string | null; reviewerName?: string | null; changedSinceReview?: boolean };

export function renderReviewPackMarkdown(items: readonly ReviewItem[], states: Record<string, ReviewState> = {}, flagCounts: Record<string, number> = {}): string {
  const by = new Map<string, ReviewItem[]>(); for (const it of items) { if (!by.has(it.group)) by.set(it.group, []); by.get(it.group)!.push(it); }
  let md = `# ACLS Simulation Hub: clinical review pack\n\nBasis: ${ACLS_GUIDELINE_BASIS.source}.\nEngine ${ADULT_ACLS_SCENARIO_VERSION}. ${items.length} items. Generated from the live content, so it matches exactly what learners see.\n\nHow to review: tick one box per item. In the app, /admin/acls-review does the same and records your decision and note against the exact wording. Learners can flag errors on every item; those flags appear beside the item.\n\n`;
  for (const [group, list] of by) {
    md += `## ${group}\n\n`;
    for (const it of list) {
      const st = states[it.id]; const flags = flagCounts[it.id] ?? 0;
      md += `### ${it.title}  \`${it.id}\`\n\n${it.summary}\n\n${it.lines.map((l) => `- ${l}`).join("\n")}\n\nSource: ${it.source}\n\n`;
      md += `Status: ${st ? st.status.replace("_", " ") + (st.changedSinceReview ? " (CHANGED since review)" : "") : "pending"}${flags ? `; ${flags} open learner flag${flags === 1 ? "" : "s"}` : ""}\n\n[ ] approved   [ ] changes requested: ______________________\n\n`;
    }
  }
  return md;
}
