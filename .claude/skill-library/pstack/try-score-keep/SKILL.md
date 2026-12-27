---
name: try-score-keep
description: Improve one thing (page copy, video script, ranking rule, prompt) by small experiments, keeping only changes that score better.
disable-model-invocation: true
---
Our own small version of the idea behind karpathy/autoresearch (no code copied; that repo has no licence).

1. Name one thing to improve, one score, and the budget (rounds, minutes, model calls). Write the pass mark first.
2. Save the current version and its score as the baseline.
3. Change one thing. Score it the same way. Keep it only if it beats the baseline by more than the noise; otherwise go back.
4. Log every try, including failures: change, score, kept or dropped.
5. Check the final version on examples never used while tuning. Report that number, not the tuning one.
6. Stop at the budget, or after three tries with no gain. Show the owner before anything public changes.
