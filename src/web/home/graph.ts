/** "I'm not sure. I'll ask them." The phrase stays open. */
export const UNSURE = -1;

/** For each of the three phrases: the chosen reading, UNSURE, or null before it is answered. */
export type Picks = readonly (number | null)[];

/** One open phrase of the client's message: what the freelancer is asked, three ways to read it,
 *  and the question for the client when they are not sure. */
export interface Phrase { text: string; ask: string; readings: readonly string[]; client: string }

/** The three readings that make up one of the 27 branches. */
export const pathOf = (branch: number) => [Math.floor(branch / 9), Math.floor(branch / 3) % 3, branch % 3] as const;

export const branchFits = (branch: number, picks: Picks) =>
  pathOf(branch).every((reading, phrase) => picks[phrase] == null || picks[phrase] === UNSURE || picks[phrase] === reading);

/** Everything the page says about a set of answers. The count is the branches still fitting, never typed in. */
export function jobsFor(phrases: readonly Phrase[], picks: Picks) {
  const branches = [...Array(27).keys()].filter((branch) => branchFits(branch, picks));
  return {
    count: branches.length,
    branches,
    questions: phrases.flatMap(({ client }, phrase) => picks[phrase] === UNSURE ? [{ phrase, text: client }] : []),
    done: phrases.every((_, phrase) => picks[phrase] != null),
  };
}
