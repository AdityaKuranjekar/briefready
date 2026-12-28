/** Our own survey, one message to five freelancers, December 2026. Lowest and highest of each answer. */
export const prices = [[7000, 7000], [8000, 8000], [10000, 15000], [15000, 15000], [100000, 100000]] as const;
export const TOP = 100_000;

export const inr = (value: number) => "₹" + value.toLocaleString("en-IN");

const counted = (count: number) => count === 5 ? "All five" : ["None", "One", "Two", "Three", "Four"][count] + " of the five";

/** Only how many said less and more. A range that holds the price counts as neither. */
export function standing(value: number): string {
  const less = prices.filter(([, high]) => high < value).length;
  const more = prices.filter(([low]) => low > value).length;
  return counted(less) + " said less. " + counted(more) + " said more.";
}
