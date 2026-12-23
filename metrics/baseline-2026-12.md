# Token baseline: MILES, December 2026

How much each pipeline stage cost **before** the token-efficiency changes
(commit `fb06056`), for comparing against later runs.

- **Data:** MILES transcripts that started between 5 December 2026 and 2026-12-18T21:20:00Z.
- **Cost:** API list prices on 19 December 2026. On a subscription, read it as relative weight, not a bill.
- Transcripts: 460, Total: $527.83

| Stage | Runs | Share | Avg per run | Total | Median starting tokens |
|---|---|---|---|---|---|
| plan_feat | 69 | 24.9% | $1.90 | $131.30 | 35,392 |
| other sessions | 43 | 15.3% | $1.88 | $80.64 | 49,534 |
| autoship orchestrator | 15 | 13.2% | $4.65 | $69.79 | 49,790 |
| execute | 73 | 12.4% | $0.90 | $65.69 | 45,004 |
| summarize | 56 | 10.5% | $0.99 | $55.68 | 45,055 |
| merge | 41 | 6.3% | $0.81 | $33.36 | 36,253 |
| reviewer | 68 | 5.2% | $0.40 | $27.35 | 10,692 |
| verify | 46 | 4.7% | $0.54 | $24.64 | 44,910 |
| reviewer (thorough) | 38 | 4.2% | $0.58 | $22.11 | 10,755 |
| breakdown | 7 | 2.7% | $2.04 | $14.26 | 34,765 |
| other subagents | 4 | 0.6% | $0.75 | $3.00 | 34,335 |

`plan_feat` covers planning, size triage and both epic scoping passes.
"Other sessions" are planning and chat outside `/autoship`.

## What changed afterwards

- Each stage got its own agent type with only the tools it needs. In a
  throwaway project these started with 7,351–8,494 tokens, against 37,193 for
  a general-purpose agent. Expect a few thousand more in a real project,
  because its `CLAUDE.md` loads too.
- Fable now only defines and breaks down epics. Opus does all other planning.
- Verify and Merge moved from Opus to Sonnet.
- Plans and summaries link to existing documents instead of repeating them.

The rough expectation was 20% lower cost overall. That's an estimate, not a
measurement.

## Comparing later

Wait for 5–10 issues on the new setup, because single issues vary too much.
Then run this with the date MILES switched over:

```
node metrics/token-usage.js <transcript-dir> --since <date>
```

`<transcript-dir>` is the project's folder under `~/.claude/projects/`.
Compare the average per run for each stage. Also check that review rounds and
blocked issues haven't gone up, since extra rounds can cancel out a saving.
Update the prices at the top of the script if they or the models have changed.
