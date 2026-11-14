// "Redo setup, keep answers": turn a finished onboarding into a pre-filled restart that skips the movement check.
import type { OnboardingState } from "./data";
import type { Answers } from "./onboarding";
import type { TrialResult } from "./science/types";

/** Bring movement-check results saved by older versions up to the current trial definitions. */
export function migrateTrials(trials: TrialResult[]): TrialResult[] {
  return trials.map((t) => {
    if (t.id === "push") {
      // before: knee push-up was standard (3211), full push-up (0662) was "harder"; now full is standard
      if (t.exerciseId === "0662") return { ...t, variant: "base" };
      if (t.exerciseId === "3211") return { ...t, variant: "easier" };
    }
    return t; // the old band/towel row keeps its result; the results screen notes it was a different row
  });
}

export function prepareRedo(state: OnboardingState): OnboardingState {
  const answers: Answers = {};
  for (const [id, a] of Object.entries(state.answers ?? {})) {
    if (a.skipped) continue;
    // "prior": shown as her answer from last time; clearing `interpreted` lets Maya read her old notes again
    answers[id] = { ...a, prior: true, inferred: false, interpreted: undefined };
  }
  return {
    ...state, answers, trials: migrateTrials(state.trials ?? []),
    stage: "questions", qid: undefined, summary: undefined, chosenSplit: undefined,
    followupCount: {}, redo: true,
  };
}
