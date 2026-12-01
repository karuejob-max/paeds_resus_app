/** Where to fix each kind of problem an institution screen points out. */
const base = (id: number) => `/institution?institutionId=${id}&section=iers&iersTab=workforce`;
export const fixLinks = {
  wardList: (id: number) => `${base(id)}&workforceTab=departments#team-setup-departments`,
  wardHead: (id: number) => `${base(id)}&workforceTab=erco#team-setup-erco`,
  uploadRota: (id: number) => `${base(id)}&rotaTab=upload#team-setup-rota`,
  members: (id: number) => `/my-shift?tab=team`,
  licenceReview: (id: number) => `/institution/credential-review?institutionId=${id}`,
  utlAssignments: (id: number) => `${base(id)}#team-setup-roster`,
};
