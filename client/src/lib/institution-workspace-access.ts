export type InstitutionWorkspaceAccess = {
  hasDepartmentLeadership: boolean;
  hasDepartmentCpd: boolean;
  hasDepartmentErco: boolean;
  hasInstitutionCpd: boolean;
  hasInstitutionIers: boolean;
  hasIersRole: boolean;
  hasCpdRole: boolean;
  canOperateIers: boolean;
};

export function deriveInstitutionWorkspaceAccess(
  isInstitutionAdmin: boolean,
  roleKeys: string[],
): InstitutionWorkspaceAccess {
  const hasDepartmentLeadership = roleKeys.some(key => ["department_head", "deputy_department_head"].includes(key));
  const hasDepartmentCpd = roleKeys.some(key => ["cpd_education_coordinator", "deputy_department_cpd_coordinator"].includes(key));
  const hasDepartmentErco = roleKeys.includes("department_erco");
  const hasInstitutionCpd = roleKeys.some(key => ["cpd_coordinator", "institutional_cpd_coordinator"].includes(key));
  const hasInstitutionIers = roleKeys.some(key => ["iers_chair", "iers_coordinator", "iers_governance", "institutional_erco"].includes(key));
  const hasIersRole = isInstitutionAdmin || hasInstitutionIers || hasDepartmentLeadership || hasDepartmentErco || roleKeys.some(key => key.startsWith("iers_"));
  // Learning is for the whole institution: every role that may run CPD sessions (owner decision 2026-12-07/11),
  // including ERCos and the Emergency Readiness Chair, gets the CPD workspace.
  const hasCpdRole = isInstitutionAdmin || hasInstitutionCpd || hasDepartmentCpd || hasDepartmentLeadership || hasDepartmentErco || hasInstitutionIers || roleKeys.some(key => key.startsWith("cpd_") || key.startsWith("iers_"));
  const canOperateIers = isInstitutionAdmin || hasInstitutionIers || hasDepartmentLeadership || hasDepartmentErco || roleKeys.some(key => ["iers_chair", "iers_coordinator", "iers_governance"].includes(key));

  return {
    hasDepartmentLeadership,
    hasDepartmentCpd,
    hasDepartmentErco,
    hasInstitutionCpd,
    hasInstitutionIers,
    hasIersRole,
    hasCpdRole,
    canOperateIers,
  };
}
