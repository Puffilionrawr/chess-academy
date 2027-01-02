/**
 * Lightweight static metadata mirroring `src/data/curriculum.ts` so `App.tsx` and
 * `ReviewHistoryView.tsx` never pull the 162 KB curriculum dataset into the initial bundle.
 * Verified strictly by `scripts/verify-curriculum.ts`.
 */
export const TOTAL_ACADEMY_LESSONS = 33;
export const TOTAL_ACADEMY_DRILLS = 66;
