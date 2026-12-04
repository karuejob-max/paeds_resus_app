import { ADULT_ACLS_SCENARIOS, type AdultAclsCommand, type AdultAclsScenarioId } from "./adult-acls-simulation-world";
import { ACLS_DRILL_ROLES, ACLS_ROLE_INFO, type AclsDrillRole } from "./acls-role-drills";
import { TEAM_LEADER_INFO, TEAM_LEADER_ROLE, leaderQuestions, leaderStepsFor } from "./acls-team-leader";
import { ROLE_CALLS, ACLS_ROLE_RUN_PASS_RATIO, ACLS_ROLE_RUN_MIN_QUESTIONS, buildLeaderPath, resolveCallKey, roleRunQuestions } from "./acls-role-runs";

/**
 * Real-team simulation. People join one room, each takes a different role, and the case moves on only when
 * everyone whose role is called has answered. The leader's script is the engine's guided path. Roles nobody holds
 * stand by (simulated). The room keeps only a step counter: the patient is replayed from the script.
 */
export const TEAM_ROOM_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const TEAM_ROOM_MIN_PLAYERS = 2;

/** The six drill roles plus the human team leader. */
export const TEAM_ROOM_ROLES = [TEAM_LEADER_ROLE, ...ACLS_DRILL_ROLES] as const;
export type TeamRoomRole = (typeof TEAM_ROOM_ROLES)[number];
export const teamRoleInfo = (r: TeamRoomRole) => (r === TEAM_LEADER_ROLE ? TEAM_LEADER_INFO : ACLS_ROLE_INFO[r]);
/** The question a member answers at a step: the leader chooses the order, everyone else answers their own role call. */
export function teamQuestionsFor(role: TeamRoomRole, scenarioId: AdultAclsScenarioId, seed: number) {
  return role === TEAM_LEADER_ROLE ? leaderQuestions(scenarioId, seed) : roleRunQuestions(role, scenarioId, seed);
}

export type TeamPlanStep = { index: number; command: AdultAclsCommand; leaderLine: string; roles: TeamRoomRole[] };

const PLAN_CACHE = new Map<string, TeamPlanStep[]>();
export function teamRoomPlan(scenarioId: AdultAclsScenarioId): TeamPlanStep[] {
  const hit = PLAN_CACHE.get(scenarioId); if (hit) return hit;
  const plan = buildPlan(scenarioId); PLAN_CACHE.set(scenarioId, plan); return plan;
}
function buildPlan(scenarioId: AdultAclsScenarioId): TeamPlanStep[] {
  const leaderSteps = leaderStepsFor(scenarioId);
  return buildLeaderPath(scenarioId).map((s) => ({
    index: s.index, command: s.command, leaderLine: s.leaderLine,
    roles: [
      ...(leaderSteps.has(s.index) ? [TEAM_LEADER_ROLE] : []),
      ...ACLS_DRILL_ROLES.filter((r) => { const call = ROLE_CALLS[r][resolveCallKey(r, s.command)]; return !!call && (!call.only || call.only.includes(scenarioId)); }),
    ] as TeamRoomRole[],
  }));
}

export function teamRoomScenarios(): AdultAclsScenarioId[] {
  return ADULT_ACLS_SCENARIOS.map((x) => x.id as AdultAclsScenarioId).filter((id) => teamRoomPlan(id).length > 2 && teamRoomPlan(id).some((s) => s.roles.length > 0));
}

/** Roles whose human holder must answer at this step. */
export const requiredAt = (plan: readonly TeamPlanStep[], step: number, heldRoles: readonly string[]) => (plan[step]?.roles ?? []).filter((r) => heldRoles.includes(r));

/** First step at or after `from` where a human is needed; steps nobody holds are simulated and skipped. Returns plan.length when the case is over. */
export function nextWorkStep(plan: readonly TeamPlanStep[], from: number, heldRoles: readonly string[]): number {
  let i = from;
  while (i < plan.length && requiredAt(plan, i, heldRoles).length === 0) i++;
  return i;
}

export type TeamAnswer = { userId: number; step: number; correct: boolean };
export type TeamMember = { userId: number; role: TeamRoomRole };

export function teamMemberScores(scenarioId: AdultAclsScenarioId, seed: number, members: readonly TeamMember[], answers: readonly TeamAnswer[]) {
  return members.map((m) => {
    const total = teamQuestionsFor(m.role, scenarioId, seed).length;
    const correct = answers.filter((a) => a.userId === m.userId && a.correct).length;
    return { userId: m.userId, role: m.role, correct, total, passed: total >= ACLS_ROLE_RUN_MIN_QUESTIONS && correct / total >= ACLS_ROLE_RUN_PASS_RATIO };
  });
}
