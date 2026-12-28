export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A mouse or trackpad, with motion allowed: the only case where the page answers the pointer. */
export const pointing = () => !still() && matchMedia("(hover: hover) and (pointer: fine)").matches;
