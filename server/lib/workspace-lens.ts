import { AsyncLocalStorage } from "node:async_hooks";
import type { NextFunction, Request, Response } from "express";
import { parseWorkspaceLens, WORKSPACE_LENS_HEADER, type WorkspaceKind, type WorkspaceLens } from "../../shared/institution-workspaces";
import type { InstitutionScope } from "./institution-scope";

const store = new AsyncLocalStorage<{ lens: WorkspaceLens | null }>();

export function getWorkspaceLens(): WorkspaceLens | null { return store.getStore()?.lens ?? null; }

/** Reads the workspace the person has chosen from the request header, for the rest of that request. */
export function workspaceLensMiddleware(req: Request, _res: Response, next: NextFunction) {
  const raw = req.headers[WORKSPACE_LENS_HEADER];
  store.run({ lens: parseWorkspaceLens(Array.isArray(raw) ? raw[0] : raw) }, () => next());
}

export function runWithWorkspaceLens<T>(lens: WorkspaceLens | null, fn: () => T): T { return store.run({ lens }, fn); }

export type HeldDepartments = { head: number[]; erco: number[]; cpd_dept: number[] };

const NONE: Omit<InstitutionScope, "kind" | "departmentIds"> = { iersChair: false, cpdChair: false, head: false, erco: false, cpdDepartment: false };

/**
 * Narrows the person's full authority to the workspace they chose. It can only reduce: a role that is not held (and is not a
 * platform-admin preview) leaves the full scope untouched, so a forged header can never grant anything.
 */
export function narrowScopeToLens(full: InstitutionScope, lens: WorkspaceLens, institutionId: number, held: HeldDepartments, platformAdmin: boolean): InstitutionScope {
  if (lens.i !== institutionId) return full;
  if (lens.p && !platformAdmin) return full;
  const preview = lens.p === true;
  const kind: WorkspaceKind = lens.k;
  if (kind === "admin") return full.kind === "admin" || preview ? { ...NONE, kind: "admin", departmentIds: null } : full;
  if (kind === "member") return { ...NONE, kind: "none", departmentIds: [] };
  if (kind === "iers_chair") return preview || full.iersChair ? { ...NONE, kind: "chair", departmentIds: null, iersChair: true } : full;
  if (kind === "cpd_chair") return preview || full.cpdChair ? { ...NONE, kind: "chair", departmentIds: null, cpdChair: true } : full;
  if (kind === "nursing_division") return preview || (full.iersChair && full.cpdChair) ? { ...NONE, kind: "chair", departmentIds: null, iersChair: true, cpdChair: true } : full;
  const ids = preview ? lens.d ?? [] : held[kind];
  if (!preview && !ids.length) return full;
  const flag = kind === "head" ? { head: true } : kind === "erco" ? { erco: true } : { cpdDepartment: true };
  return { ...NONE, ...flag, kind: "department", departmentIds: ids };
}
