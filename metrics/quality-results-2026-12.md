# Quality results: MILES on the new setup, December 2026

Did cutting `/autoship`'s cost by about 70% (`token-results-2026-12.md`) also cut
quality? This compares merged MILES PRs from the old setup with PRs from commit `776043b`.

## TL;DR

- **No sign of lost quality.** Three checks agree, but the samples are small, so
  a modest drop could still be hidden.
- **Defects that got through review:** about the same. A blind audit of 6 PRs from each
  setup found no serious defects in either, and 4 moderate ones on the new setup against 6 on the old.
- **Tests:** at least as good. They caught 95% of planted bugs, against 91%.
- **Review rounds:** the raw count hides a change. Old rounds mostly fixed the work.
  New ones mostly dealt with `main` having moved.

## Blind defect audit

Six Opus agents each got one old and one new PR of similar size, without being told
which was which or that there were two setups. They tried to break the code and ran it to confirm.

| | Old setup | New setup |
|---|---|---|
| PRs | #26, #55, #89, #91, #94, #95 | #159, #160, #162, #163, #166, #218 |
| Serious defects | 0 | 0 |
| Moderate defects | 6 | 4 |
| Minor defects | 10 | 15 |
| Correctness, out of 10 | 8.2 | 8.5 |
| Test quality, out of 10 | 8.5 | 8.3 |
| Readability, out of 10 | 9.0 | 9.0 |
| Judged better of the pair | 2 | 3 (1 tie) |

The new PRs have more minor defects. Most need a forced fault or odd timing, and the
new PRs do more with timing and concurrency.

## Do the tests catch bugs?

Up to 40 small bugs were planted in each backend PR's new code, one at a time, and that PR's
own tests were run.

| | Old setup | New setup |
|---|---|---|
| PRs | 17 | 9 |
| Planted bugs caught | 517 of 567 (91%) | 279 of 293 (95%) |
| Lowest PR | 68% (#26) | 83% (#164, 5 of 6) |

- Without #26, whose code mostly runs in a separate process, the old setup scores 93%. Treat the two as equal.
- Left out: `@dataclass` flags, which rarely change behaviour, and #157, which only declares
  tables and has no new counterpart. With both included it is 88% against 91%.
- The new build step tells the builder to plant bugs like these, so it is partly
  practised for this check.

## Why reviews declined

| Issues built on each setup | Old (32) | New (15) |
|---|---|---|
| Declines | 10 | 8 |
| For the work itself: code, tests or content | 7, on 5 issues | 2, on 1 issue (#168) |
| Missing docs the issue asked for | 0 | 1 (#218) |
| `main` had moved: conflicts, or tests that break once merged | 2 | 5, on 3 issues |
| Formatting | 1 | 0 |

- **Sonnet's slips are being caught.** All of #168's bugs were found before merging.
- **Fewer declines for the work itself could mean better builds or softer review.**
  The audit found no extra defects in what got through, which points away from softer review.
- CI on `main` passed after every merge listed (since 2026-12-18), on both setups.

## What was changed because of this

1. **Docs-only conflicts no longer cause rework** (issue 1). The main cause wasn't in the
   issue: orchestrators were telling the merger "do not resolve conflicts yourself", in line
   with a rule in `epic.md`. When allowed to, the Haiku merger resolved them (#158, #172).
   The conflict rework found cost $6.39 in total, $1.86 of it on the 11 finished issues.
2. **Reviewers no longer decline over a docs-only conflict or a branch that is behind.** That
   used up #103's rounds and blocked it with no fault in the code. They still
   decline if merging would break code or tests.
3. **`finish.sh` sorts conflicts itself** into docs-only and other, and runs the checks before
   deleting the plan, so a revision still has it. Tests: `skills/merge/test-finish.sh`.
4. **Manual tests go in `docs/manual-tests/`**, one file per feature.
5. **Execute may write docs the issue asks for.** It was told not to, and then declined for it (#218).
6. **`token-usage.js` dated subagents by their parent's prompt**, so date filters could count runs in
   the wrong period: 503 instead of 445 in the old one. The new setup's totals don't change.

None of these has run in a real project yet. Only `finish.sh` was tested.

## Limits

- One project, one day of new-setup work, and mostly one epic. The issues differ between setups.
- The models also moved from 5.5 to 5.6, so this can't separate the pipeline from the models.
- The auditors are Opus, like the reviewer, so they may share its blind spots. For one pair the
  auditor could tell which PR came first, and #55 was run against later copies of two helper files.
- Only backend code was audited or tested with planted bugs.
- The new PRs are a day old, so there has been little time for bugs to show up in use.
- Planted bugs were a random sample. A few can't change behaviour, on either side.
