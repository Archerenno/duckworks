# Token results: MILES on the new setup, December 2026

What `/autoship` cost per issue in real use after MILES switched to commit
`776043b`, compared with the old setup.

## TL;DR

- **Claim: about 70% cheaper per finished issue**, from $7.98 to $2.37 on
  average (median $7.50 to $2.23).
- **It isn't from skipping review rounds:** builds and revisions per issue are about the
  same. Reviews per issue fell from 2.70 to 2.37.
- **Early data:** 11 finished issues over about a day, in one project. Counting 4 unfinished
  issues at their cost so far, the saving is 67%.
- **Next target:** review and summarize are now most of the cost.
- **Quality:** no sign of a loss. See `quality-results-2026-12.md`.
- **Fixed since:** merge conflicts with `main` caused repeat work.

## Cost per issue

| | Old setup | New setup |
|---|---|---|
| Finished issues | 27 | 11 |
| Average cost | $7.98 | $2.37 |
| Median cost | $7.50 | $2.23 |
| Range | $2.82-17.74 | $1.49-3.85 |
| Average lines added per PR | 644 | 647 |

Resampling the issues gives a 95% range of 63-76% for the average saving. That covers
chance variation between issues, not the limits listed below.

| Average per issue | Old | New | Saving |
|---|---|---|---|
| Plan and build | $3.79 | $0.62 | 84% |
| Review (both kinds) | $1.24 | $0.88 | 29% |
| Summarize | $1.40 | $0.70 | 50% |
| Verify | $0.63 | $0.16 | 75% |
| Merge | $0.92 | $0.02 | 98% |

The orchestrator isn't included, because one session covers several issues. It fell too,
from $4.65 per session in `baseline-2026-12.md` to $0.12 (7 sessions).

## Review rounds and blocked issues

| Average runs per issue | Old | New |
|---|---|---|
| Execute (build and revisions) | 1.70 | 1.82 |
| Review | 1.59 | 1.55 |
| Thorough review | 1.11 | 0.82 |

- Thorough review only runs on some PRs, so part of its drop may be the mix of issues.
- **Blocked:** 2 of the 15 issues started on the new setup were blocked at the time of writing.
  #168 used up its 3 review rounds with three real bugs still in the build. #103 waits for a
  check only the owner can do. There is no matching blocked rate for the old setup.

## What to change in Duckworks

1. **Stop docs-only merge conflicts causing repeat work.** #103, #160, #161, #166 and
   #234 each needed a conflict fix or `main` merged in, then another review. PRs #246-#249, started on the old setup, did
   too. Every PR adds to the same places in the same docs. The owner decided on 2026-12-23 that
   docs-only conflicts never block a build, and that manual tests go in one file per feature.
   **Done in the skills on 2026-12-23**, not yet run in a project.
2. **Look at review and summarize for the next saving.**
3. **Watch Sonnet's builds.** #168 is the kind of slip `token-floor-results.md` warned about.
   Review caught it, but it used every round.

`token-usage.js` had no prices for Opus 5.6 and Sonnet 5.6 and counted them as $0. They are
now added, at the same prices as the 5.5 models.

## How it was measured

- **Old:** issues planned, built and merged before 2026-12-18T21:20:00Z, with no later runs.
- **New:** issues first built after 2026-12-21T23:15:00Z and merged: #158, #159, #160, #161, #162, #163, #166, #172, #218, #234, #164.
- **Unfinished:** #103, #167, #168, #230. Their costs will still rise.
- **Left out:** issues that ran on both setups or on the version in between, epic scoping and
  breakdown, and planning or chat sessions.
- **Matching:** each subagent run was matched to an issue by the issue or PR number in its
  description or prompt.
- **Cost:** API list prices, read on 2026-12-23. On a subscription, read it as relative
  weight, not a bill.
- **Snapshot:** 2026-12-23, about 01:12 UTC.

## Limits

- One project, and mostly one epic (the calendar backend) on the new setup.
- The models also moved from 5.5 to 5.6, so the saving isn't only from pipeline changes.
- #159, #160 and #161 include builds that were stopped and restarted.
- Haiku is priced at its rate for prompts up to 100k tokens. Longer prompts cost more, so
  merge and orchestrator may be slightly understated.
- Only cost and rounds are compared here. `quality-results-2026-12.md` covers quality.
- A recount on 2026-12-23 gave the same new-setup costs. For the old setup it matched 32 issues instead
  of 27, averaging $7.44, which makes the saving 68%.
