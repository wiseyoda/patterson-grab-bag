import type { DrawProblem } from "./assignment";

/**
 * Explains, in the organizer's terms, why names cannot be drawn and what would fix it.
 * `nameOf` maps a participant id to their name.
 */
export function describeDrawProblem(
  problem: DrawProblem,
  nameOf: (participantId: string) => string,
): string {
  switch (problem.kind) {
    case "too-few-participants": {
      const missing = problem.minimum - problem.actual;
      return missing === 1
        ? "Add one more person: a draw needs at least three so nobody can work out who has them."
        : `Add ${missing} more people: a draw needs at least three so nobody can work out who has them.`;
    }
    case "nothing-to-draw":
      return "Everyone has already opened their match, so there is nothing left to redraw.";
    case "no-valid-recipient":
      return `${nameOf(problem.participant)} is kept apart from everyone they could give to. Remove one of their exclusions.`;
    case "no-valid-giver":
      return `Nobody who still needs a match is allowed to give to ${nameOf(problem.participant)}. Remove one of their exclusions.`;
    case "no-valid-arrangement":
      return "These exclusions can't all be satisfied at once. Remove one and try again.";
  }
}
