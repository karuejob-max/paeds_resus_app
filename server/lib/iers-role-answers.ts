/** Per activation: people paged from the shift team, and how many of them had not accepted any role. */
export function summarizeRoleAnswers(rows: Array<{ activationEventId: number; providerUserId: number; assignmentStatus: string }>) {
  const byActivation = new Map<number, Map<number, boolean>>();
  for (const row of rows) {
    const people = byActivation.get(row.activationEventId) ?? new Map<number, boolean>();
    people.set(row.providerUserId, (people.get(row.providerUserId) ?? false) || row.assignmentStatus === "accepted");
    byActivation.set(row.activationEventId, people);
  }
  return new Map([...byActivation].map(([id, people]) => [id, { paged: people.size, notYetAccepted: [...people.values()].filter(accepted => !accepted).length }]));
}
