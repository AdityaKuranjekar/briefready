---
name: careful
description: Use automatically before deleting files, force-pushing, resetting git, touching production or data, or sharing anything outside the team.
---

# Guard risky actions

1. Before acting, inspect the exact operation and target. Check deletes (`rm`, `Remove-Item`), force-pushes including lease variants, Git commands that discard work, destructive data changes, production deploys or deletes, and external publication. Review every segment of chained commands and the effects of scripts, redirects, and tool calls. Pause if you cannot tell what will run.
2. When the user requests a freeze, use the folder they named or ask once for it. Resolve it to an absolute path and state the boundary. Before every write, move, delete, or generator run, resolve all affected paths, including destinations and symlink or junction targets. Compare by directory components. Reads may cross the boundary. Pause if any write could escape. Keep the freeze until the user explicitly changes or lifts it. Apply this check across tools and shells.
3. Verify the target with a read-only check. Preview exact filesystem paths, remote and branch, production account and environment, or affected data and row count. On Windows, use one shell and literal paths for file operations. Preserve uncommitted work. Prefer a dry run, a narrow target, a reversible change, or disposable test data. Stop for disk wipes or recursive deletes of a root, home, or system folder.
4. Explain what would change, who could be affected, and what can actually be restored. Verify the backup or rollback path where one exists. Get explicit approval for the exact risky action unless the user already gave it. Ask again if the target or impact changes. Keep required permission checks in place. Keep competition material private unless the user has authorized sharing.
5. Run only the approved action. Use the global `verification-before-completion` skill to check the result. After a partial failure, inspect actual state before retrying and stop if recovery would exceed scope.

## Done when

- [ ] Target, impact, and recovery limits are clear.
- [ ] Risky actions have explicit approval and all writes respect any freeze.
- [ ] The outcome is verified or the specific blocker is reported.
