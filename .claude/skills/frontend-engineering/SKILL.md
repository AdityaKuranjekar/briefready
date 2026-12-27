---
name: frontend-engineering
description: Use automatically when building or fixing UI code: components, state, forms, loading and error states, replacing mock data.
---

# Keep the action and its evidence in sync

## Procedure

1. Trace the current screen from route to query, adapter, component, action and response. Preserve working behavior while replacing one seam. Follow the repository’s framework and styling choices.
2. Sketch a state table for first load, empty, ready, pending, confirmed, rejected and unknown outcome. Map backend enums to labels and affordances at the view boundary. Keep durable IDs and revision data intact.
3. Use a purpose-built control for consequential edits. Validate generated descriptors before rendering. Show only the reviewed values at confirmation. Recheck stale state on submit and preserve a recoverable draft.
4. Cover keyboard navigation, accessible labels, status feedback and focus after error. Test a narrow viewport, long content and a refresh during the slow path. Measure a slow interaction before adding memoization or virtualization.
5. Verify a direct route and a realistic sequence. Simulate a lost response after a successful write and reconcile against the server before enabling repeat submission.

## Checklist

- [ ] Identity and data readiness distinguished
- [ ] Pending and unknown states visually distinct
- [ ] No stale success after changing selection
- [ ] Verified with representative input and a failed request

## Quality bar

A user can tell what was submitted, whether it took effect and what they can safely do next. Capture one visible state and its corresponding persisted result.

## Anti-patterns

Avoid copying a server object into several competing stores, treating a timeout as a rejected action, and hiding uncertainty behind optimistic success.

## Project examples

- DealDesk uses structured controls to clarify a contract decision in place.
- Wanted exercises reviewed-field submission and missing receipts in browser tests.
