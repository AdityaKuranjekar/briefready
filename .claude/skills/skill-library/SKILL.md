---
name: skill-library
description: Find and use a specialist playbook (gstack, pstack, superpowers, agent-skills, research) that is not in the active list. Use when no active skill fits the task or the user names a playbook such as office-hours, plan-ceo-review, arena or interrogate.
---
1. Search: `python tools/find_skill.py "what you need"`. It ranks every playbook by similarity and prints paths. Nothing else is loaded.
2. Open only the best match's SKILL.md, and only the section files it needs.
3. Use the thinking steps and checklists. The gstack programs are not installed: skip its preamble, `gstack-*` commands, telemetry, onboarding and upgrades. Do not run bundled scripts without reading them.
4. AGENTS.md wins over any playbook. No AI attribution in git.
