export const DEFAULT_DAILY_GOAL = 8;
export const MIN_DAILY_GOAL = 1;
export const MAX_DAILY_GOAL = 50;

export const clampGoal = (goal: number) =>
	Math.min(MAX_DAILY_GOAL, Math.max(MIN_DAILY_GOAL, Math.round(goal)));

/** Avance hacia la meta entre 0 y 1. */
export const goalProgress = (done: number, goal: number) =>
	goal <= 0 ? 0 : Math.min(1, Math.max(0, done / goal));
