# Metrics

What the pipeline costs, and whether making it cheaper hurt quality. All of it was
measured on one project: [MILES](https://github.com/Archerenno/MILES), a local-first
personal system manager by the same author.

| File | What it covers |
|---|---|
| `baseline-2026-12.md` | Cost of each stage before the token work |
| `token-floor-results.md` | Which cheaper setups were tested, kept and rejected |
| `token-results-2026-12.md` | Cost per issue in real use, before and after |
| `quality-results-2026-12.md` | Defects, tests and review rounds, before and after |
| `token-usage.js` | The script that measures it (needs Node) |

Issue and PR numbers such as #97 are from MILES. Commit ids such as `776043b` are from
this project's private history before its public release, so they won't resolve here.

To measure your own project: `node metrics/token-usage.js <transcript-dir>`, where the
folder is your project's one under `~/.claude/projects/`.
