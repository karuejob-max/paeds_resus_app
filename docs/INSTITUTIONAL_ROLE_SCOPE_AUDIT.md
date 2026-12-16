# Institutional Role Scope Audit

**Date:** 2026-10-11  
**Scope:** Departmental Head, ERCo, Deputy ERCo, additional-cover legacy records, UTL staffing, and institutional navigation.

## Executive finding

The platform already had the correct high-level permission concept for Departmental Heads, but the user journey exposed two weaknesses:

1. ERCo governance used three overlapping labels/fields: ERCo, Assistant ERCo, and Deputy ERCo.
2. Individual role actions could send a user to a broad institutional workspace instead of the exact task they had selected.

The clinical safety rule remains correct: **accepting ERCo or Deputy ERCo is gated by a current verified regulatory licence**. Appointment creation is an institutional governance action and is not blocked by the appointer's licence.

## Official role model

| Role | Scope | Primary responsibility | Licence gate |
|---|---|---|---|
| Institutional Admin | Whole institution | All institutional administration and role management | No |
| Institutional Emergency Readiness Chair / IERS governance role | Institution-wide readiness governance according to assigned product role | Readiness governance and oversight | No for appointment administration |
| Departmental Head | Appointed department only | Appoint or replace that department's ERCo and Deputy ERCo; manage department-scoped CPD responsibilities where authorized | No for appointment; own clinical duties still follow clinical policy |
| ERCo | Appointed department only | Manage department UTL staffing and readiness governance | Current verified regulatory licence required before accepting |
| Deputy ERCo | Appointed department only | Same department-scoped governance cover as ERCo when accepted | Current verified regulatory licence required before accepting |
| Additional ERCo cover (legacy) | Existing records only | Backward-compatible acceptance of old backup records | Existing clinical gate remains |

New governance appointments no longer create the legacy Assistant ERCo/backup role. Existing backup records remain readable and actionable so no accepted duty silently disappears.

## Implemented controls

- Departmental Head recognition is evaluated explicitly against the requested department before broader product-role resolution.
- A Departmental Head cannot use a different department's appointment to obtain authority for another department.
- The governance form now presents only ERCo and Deputy ERCo for new appointments.
- Role acceptance guidance links directly to **My Records → Professional Credentials**.
- Active Departmental Heads are sent directly to ERCo appointment configuration for their institution and department workflow.
- Active ERCos are sent directly to department UTL staffing.
- The workspace's existing query-scoped access remains in place for departments, candidates, assignments, and assignment events.

## Known intentional boundaries

- Departmental Heads do not manage UTL staffing directly; accepted ERCos do.
- A Deputy ERCo is not automatically an ERCo and must accept their own appointment.
- Licence submission and licence verification remain separate. An uploaded or self-declared licence is not enough to activate a clinical emergency-responsibility role.
- Institutional Admin remains the broad administrative authority. Other institutional roles must use their assigned product and department scope.

## Validation completed

- `pnpm exec vitest run server/lib/institution-role-authority.test.ts` — passed.
- `pnpm exec tsc --noEmit` — passed.
- `git diff --check` — passed.

## Required production smoke test

Use a test Departmental Head in a non-production test institution and verify:

1. Departmental Head opens **Appoint department ERCo** and lands on ERCo governance.
2. Only that head's department is returned in the department selector.
3. The head can appoint an active linked nurse as ERCo or Deputy ERCo.
4. The selected provider receives the correct acceptance role.
5. Acceptance without a current verified licence fails with the actionable credential message.
6. Acceptance with a verified current licence succeeds.
7. The accepted ERCo can open **Manage department UTL staffing** and sees only their department.
8. The accepted ERCo cannot access another department's roster by changing URL parameters.
9. An ordinary staff member cannot appoint ERCo, manage UTL staffing, or see institution-wide administration.
10. An Institutional Admin retains institution-wide access.

This smoke test is required before claiming the role system is globally ready; the code-level scope and terminology changes alone are not evidence of production authorization correctness.

## Update 2026-12-16: leavers, Deputy Departmental Head, and a smaller head workspace

**Gap found.** A Departmental Head or Deputy Head could move a person to another department but could not record that someone had resigned or left the hospital. Real removal was administrator-only. The shared exit code also left Head, Deputy Head, CPD Coordinator (and deputy), Deputy ERCo and future ERTL seats standing, and a person who left on their own stayed on the department list.

**Rules now in force.**

| Action | Who | Effect |
|---|---|---|
| Moved department | Head or Deputy of the old or new department; administrator; Chair | Roster row moves. Appointments and duties in the old department end. |
| Resigned / left hospital | Head or Deputy of the person's department; administrator; Chair | Institution access, product roles, every appointment and all future duties end. History is kept. Administrators are notified and can invite the person back. |

A Head or Deputy cannot record Left for someone a department leader moved into the ward in the last 30 days (an administrator can; this closes the "move them in, then mark them Left" route found in the live check). A Head or Deputy also cannot record their own departure, a person outside their department, an institution administrator, or (as a Deputy) the Departmental Head. A Deputy Head's authority still depends on the Head's appointment being live.

**Shared exit.** `endMembershipAccess` calls `endDepartmentSeatsForUser`, so provider-initiated leave, administrator unlink, legacy-review removal, member removal, roster retirement and the Head's "Left" action end the same set of seats.

**Workspace.** A Head or Deputy Head opens on one page: Needs you, My people, My team. Readiness, Learning, Reports and Accountability are under a collapsed "More" in the menu.

**Open decision.** The Head's "Left" takes effect immediately with administrators notified. If the owner prefers administrator approval, add a request record and an administrator queue.

**Decision 2026-12-16 (owner):** heads know when someone has resigned or left, and administrators can bring them back, so "Resigned / left hospital" stays immediate, with administrators notified. The head must tick "I confirm that {name} has resigned or left the hospital" before the button enables, and the server refuses the request without that confirmation (`confirmedLeftHospital`, stored in the action log). Buttons renamed from "Moved"/"Left" to "Moved department" and "Resigned / left hospital".
