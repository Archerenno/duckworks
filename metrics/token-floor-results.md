# Token floor: results, December 2026

How far `/autoship`'s cost was cut, what was tested, and how close it is to a
lower limit. Costs are API list prices. Tests were offline replays of real MILES
issues, with blind grading by Opus. Most figures come from one to four runs, so
treat small differences as noise.

## TL;DR

- **Result:** #110 fell from $3.04 to $0.69 and #155 from $1.86 to $0.91. Three
  other issues cost $1.03-1.56. Verify was skipped in all of these.
- **Not a proven minimum:** it is the cheapest setup tested that kept quality.
- **What changed:** one agent plans and builds (35-39% cheaper than two). Sonnet
  builds, Haiku merges and orchestrates, and Opus low effort summarizes and
  breaks down epics.
- **Main risk:** Sonnet slips more often than Opus. Bugs in #95 and #97 got
  through the old review. The new reviewer wording declined those builds in every
  test. A caught slip adds roughly $0.45 to an issue.
- **Not tested:** the whole pipeline with the new reviewer wording, and Verify.

**To try it:**

1. Follow "Using it in a project" at the end of this file.
2. Start with one small, low-risk issue and read the diff before it merges.
3. After 5-10 issues, compare cost and review rounds with
   `metrics/baseline-2026-12.md`.
4. If review rounds climb, switch `executor` to Opus low effort.

Worth reading in full: "Builder", "Not tested" and "Using it in a project".

## Is there a proven floor?

**No.** A proof would need every possible setup to be tested. Two narrower
things can be shown:

1. **For a fixed choice of stages and models there is a floor:** each stage's
   output plus reading its context once. Full runs landed 2-17% above it.
2. **Changing the stages or models moves that floor.** #110 was about 7% above
   its floor at $1.23, then a model change took it to $0.69.

So the current setup is the cheapest one tested that kept quality, not a minimum.

### Why a minimum wasn't proven

Testing can show that a cheaper setup exists. It can't show that none does.

- **There are too many setups to test.** Stages, models, effort levels and prompt
  wording can all vary, and they affect each other. Only some combinations were
  tried.
- **The per-setup floor isn't a true minimum.** It takes each stage's output and
  context as given. A prompt that needs less of either would lower it.
- **The minimum depends on what counts as good enough.** Quality was judged by
  blind grading, test mutations and review, not by a fixed pass mark. The #95 and
  #97 bugs got through review, so a cheap run can look fine and not be.
- **The samples are small.** With one to four runs per setup, small cost
  differences and uncommon bugs can't be told from chance.
- **It would not stay true.** Costs vary by issue, and prices and models change.

More runs could give a firmer claim, such as "cheapest of these setups, on these
issues, at this pass mark". That would still not be a proven minimum.

## Full pipeline runs, Verify skipped

| Issue | Before this round | Now | Above its floor | Result |
|---|---|---|---|---|
| #110 | $3.04 | $0.69 | 5% | merged |
| #155 | $1.86 (not merged) | $0.91 | 8% | merged |
| #95 | not run | $1.03 | 2% | merged, with a bug (see "Builder") |
| #97 (unseen) | not run | $1.21 | 8% | merged, with a bug (see "Builder") |
| #157 (unseen) | not run | $1.56 | 17% | merged |

In MILES' history #97 cost $4.58 and #157 $4.42. Those include Verify ($0.32 and
$0.35) but not planning or the orchestrator.

These runs predate the reviewer change below. It would have sent #95 and #97
back for a fix, which adds roughly $0.45 to each.

## What was adopted

- **One agent plans and builds:** 35-39% cheaper than two, about equal quality.
- **Sonnet builds**, with a step that proves its tests catch bugs. See below.
- **A data-size check in review.** See below.
- **Summarize on Opus low effort:** about 14% cheaper; ranked 1st, 1st and 2nd.
- **Merge and orchestrator on Haiku:** 1-2 cents per merge; passed 8 of 8 gates.
- **Epic breakdown on Opus low effort** instead of Fable:

| Epic | Fable original | Opus low | Blind ranking |
|---|---|---|---|
| #4 | $1.37, 2 serious defects | $0.88, 0 | Opus low first of 3 |
| #5 | $2.72, 4 serious defects | $1.73, 0 | Opus low first of 3 |
| #2 | $1.23, 1 serious defect | $0.65, 0 | Opus low first of 2 |

A full epic run with the new breakdown agent worked: it made 8 tasks with valid
dependencies and ran them in order, for $1.13. The breakdown was real. Scoping,
building, review, summary and merge were scripted stand-ins.

## Builder: Sonnet or Opus low effort?

| | Sonnet | Opus low |
|---|---|---|
| Average build, #91, #95, #110, #155 | $0.30 | $0.61 |
| Average repeat build, #97 | $0.49 (3 runs) | $1.13 (2 runs) |
| Blind pairs, #97 | won 1 | won 1 |

Neither pair had a serious defect, and every build caught 6 of 6 mutations.

**Sonnet slips more often.** Finished builds with a bug that reached the end:

| Bug | Sonnet | Opus |
|---|---|---|
| #97: cascading key without an index, so deleting 5,000 messages took 38 s | 1 of 4 | 0 of 2 |
| #95: "What's" split into "what" and "s", so the wrong section was picked | 1 of 4 | 0 of 4 |

The Opus #95 builds include default effort. The numbers are too small to prove
a difference, but both bugs got through the old review. MILES' own code has
neither.

**So review has to catch them.** The reviewer now also checks whether the change
holds up at realistic data size:

| Flawed build | Old wording declined | New wording declined |
|---|---|---|
| #97, first review | 1 of 3 | 3 of 3 |
| #97, thorough review | 2 of 3 | 3 of 3 |
| #95, first review | missed in its original run | 4 of 4 |
| #95, thorough review | not tested | 2 of 2 |

The #95 bug isn't about data size, so that result can't be credited to the new
wording. Three good builds (#97, #110, #157) were all approved, so there were no
false declines. Reviews cost no more than before.

A caught slip costs one fix and one more review, roughly $0.45. At about 1 build
in 4 that is $0.11 per issue, against $0.31-0.64 saved, so Sonnet stays. If
review rounds climb in real use, switch `executor` to Opus low effort.

## Rejected

- **Sonnet for Review or Summarize:** missed a real flaw twice, and wrote a
  false "safe to share" statement.
- **Opus low effort for Review:** missed the flaw in 1 of 3, saved about $0.05.
- **Opus default effort for breakdown:** dearer than low and ranked below it.

## Not tested

- The whole pipeline with the new reviewer wording, including the fix round.
- Verify, which needs Chrome.
- Cheaper epic scoping and definition (Opus and Fable). They run once per epic.

## Using it in a project

1. Follow "Install" in the main `README.md`.
2. Add `- Check: <lint and test command>` to `.claude/workflow.md`.
3. Start with `claude --agent orchestrator "/autoship N"`.

After 5-10 issues, compare with `metrics/baseline-2026-12.md`. Watch the number
of review rounds as well as the cost.
