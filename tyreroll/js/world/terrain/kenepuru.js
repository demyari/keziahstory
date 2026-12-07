// STUB: replaced by the real builder. A plain slope so the game runs meanwhile.
import { startArea, finishArea, site, G } from './areaKit.js';
import { N, CELL, X0 } from './areaKit.js';

export const SITES = [];
export const LOOK = null;

export function buildKenepuru(seed) {
  const A = startArea(seed);
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) A.h[j * N + i] = Math.max(1, 150 + (X0 + j * CELL) * 0.15);
  const sites = SITES.map((d) => site(A.h, d));
  return finishArea(A, { sites, roads: A.roads, waters: [], paddocks: [], classify: () => G.pasture });
}
