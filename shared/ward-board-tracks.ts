import { ADULT_ACLS_SCENARIOS, ADULT_ACLS_WORLD_VERSION } from "./adult-acls-simulation-world";
import { BLS_SCENARIOS, BLS_WORLD_VERSION } from "./bls-simulation-world";
import type { BoardTrack } from "./ward-board";

/**
 * The Life Support simulations the ward board covers, in the order Code Ready teaches them (BLS first). To add PALS or
 * NRP, add one entry here; the board, the page and the tests need no other change.
 */
export const boardTracks: readonly BoardTrack[] = [
  {
    trackId: "bls_world",
    programme: "BLS",
    label: "BLS situations",
    currentVersion: BLS_WORLD_VERSION,
    playPath: (id) => `/bls-practice?situation=${encodeURIComponent(id)}`,
    scenarios: BLS_SCENARIOS.map((s) => ({ id: s.id, title: s.title })),
  },
  {
    trackId: "adult_acls_world",
    programme: "ACLS",
    label: "ACLS cases",
    currentVersion: ADULT_ACLS_WORLD_VERSION,
    playPath: () => "/simulation-hub",
    scenarios: ADULT_ACLS_SCENARIOS.map((s) => ({ id: s.id, title: s.title })),
  },
];
