---
name: design-review
description: Use automatically when planning or changing UI, screens, layout, colors or tokens, or when asked if a screen looks good or is ready to record.
---

# Design Review

Run a product-designer pass on a UI plan or a built interface. Covers visual tokens and screen-level review.

## Procedure

1. **Check the scope and tokens.** Confirm the plan or branch touches user-facing UI; if not, stop. Read existing CSS variables, theme files, or `DESIGN.md` first. Calibrate every finding against those tokens. Define semantic roles for surface, ink, border, action, and status before adding new components.
2. **Audit hierarchy and subtraction.** On each screen, name what the user should see first, second, and third. Give the current decision highest emphasis, keep its evidence within reach, and make the next action obvious. Cut any label, card, or decoration that does not help the user act. Keep primary controls and first data rows above the fold.
3. **Check product feel and cut AI slop.** Follow `docs/design-direction.md`: the look comes from this product and its users, never a template. Flag and remove AI-slop tells: generic 3-column card grids, oversized marketing hero sections on operational screens, default purple gradients, decorative badges, and placeholder copy. Use tabular numbers for prices, times, and metrics.
4. **Verify all UI states and accessibility.** Check every interactive view for empty, loading, pending, error, denied, completed, zero-result, and long-text states. Pair status color with text or shape, never hue alone. Confirm visible keyboard focus, logical reading order, and a reduced-motion fallback for meaningful transitions.
5. **Check mobile width and demo crop.** Inspect the built UI at a narrow mobile width (375px) and at the desktop recording crop for the prototype video. Verify intentional mobile layout (not just squished desktop), at least 44px touch targets, and no hover-only controls.
6. **Hand off deep browser checks.** For live visual inspection, layout bugs, and adversarial UI stress-testing, invoke the global `ui-review` and `break-ui` skills instead of repeating their workflows here.

## Done when

- [ ] Every screen has a clear visual hierarchy and one obvious primary action
- [ ] Tokens and semantic roles are consistent and belong to this product, not to a template
- [ ] No AI-slop layouts, decorative clutter, or placeholder text remain
- [ ] Empty, loading, error, and long-text states are handled without layout breaks
- [ ] Status is clear without color, keyboard focus is visible, and touch targets are at least 44px
- [ ] Mobile width and the demo video recording crop have been checked
- [ ] Global `ui-review` and `break-ui` have been run on the built UI when applicable
