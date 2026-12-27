---
name: release
description: Use automatically when asked to merge, deploy, go live, publish the demo or get a URL: tests, PR, squash merge, deploy, smoke test. No AI attribution.
---

# Release

Goal: get the change live and prove the live URL works. Run pr-review first if it has not been done, and `careful` before any merge that deploys, rollback or change in who can see the app (keep it private).

1. Check the branch is clean and up to date: `git status`, then merge or rebase main in. Resolve conflicts carefully and re-read the result.
2. Run tests, lint and a production build. Use `verification-before-completion`: read the real output, do not assume. Stop on any failure.
3. Write clear commit messages in plain words about what changed and why. NEVER add `Co-Authored-By`, "Generated with", or any AI or tool attribution to commits, PR titles or PR bodies. If a template or tool adds one, delete it before committing.
4. Push the branch and open the PR with `gh pr create`. Body: what changed, why, how it was tested, screenshots for UI changes, known gaps. Check the body for attribution lines first.
5. Wait for checks to pass. Fix failures, do not skip them.
6. Squash merge into main (`gh pr merge --squash --delete-branch`) only when the user has asked for the merge. Never force push main.
7. Deploy. If the host deploys on merge (for example Vercel), watch the deployment finish. Otherwise run the deploy command. Confirm env vars are set on the host, and that no secrets are in the repo.
8. Smoke test the live URL, not localhost: page loads, core journey works, a external API or model call succeeds or falls back cleanly, no console errors, phone width looks right.
9. If the smoke test fails, roll back to the last good deploy first, then debug.
10. Update `README.md` (create it at the repo root if missing): live URL, how to run, demo notes. Ship it through its own small PR.

## Done when
- [ ] Tests, lint and build passed with output seen
- [ ] PR body and commits contain no AI attribution
- [ ] Squash merged to main
- [ ] Live URL deployed and smoke tested
- [ ] README and docs updated with the live URL
