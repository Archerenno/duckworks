# Duckworks 🦆

An unattended development pipeline for [Claude Code](https://code.claude.com/docs). Give it a
GitHub issue and separate agents plan it, build it, review it, test it and rate how risky it is.
Low-risk work merges itself. High-risk work stops and waits for you.

```
claude --agent orchestrator "/autoship 12"
```

```mermaid
flowchart TD
    I[GitHub issue] --> B[Plan and build]
    B -->|too large for one PR| E[Epic: split into task issues]
    E -->|one task at a time, or in waves| B
    B --> R[Review]
    R -->|declined, up to 3 rounds| B
    R -->|approved| S[Summarize and rate]
    S --> V[Verify in the running app]
    V -->|a check fails| B
    V --> C{Criticality}
    C -->|low| M[Merge and close]
    C -->|med| T[Thorough review]
    T -->|approved| M
    T -->|declined| B
    C -->|high or critical| H[Stop: a human reviews]
    H -->|"/finish-cleanup"| M
```

**Does it work?** On the one project measured, the current setup cost about $2.37 per finished
issue at API list prices, down from $7.98, with no sign of lower quality. That is early data: 11
issues against 27, and the models changed over the same period. See [`metrics/`](metrics/README.md).

## A base to adapt, not a plug-in

Duckworks is a starting point. It keeps every stage switched on and assumes little about your
project, so expect to copy it in and then change it. The skills and agents are plain Markdown
prompts, so adapting it mostly means editing or deleting text. Common changes:

| To change | Edit |
|---|---|
| Testing requirements | `skills/execute/SKILL.md` (automated tests), `skills/summarize/SKILL.md` (manual testing table), `skills/plan_feat/SKILL.md` and `agents/reviewer.md` (what counts as done) |
| Browser testing | Turn it off with `- Verify: off` (see [Verify](#automated-manual-testing-verify-pr)) |
| Issue tracker | The Tracker table in `skills/autoship/SKILL.md` |
| Languages and tools | `allowed-tools` in `skills/execute/SKILL.md`, which lists npm, pytest and python |
| What counts as risky | The rubric in `skills/summarize/SKILL.md` |
| Models | [Stage agents and models](#stage-agents-and-models) |

If you remove a requirement, remove it from the reviewer too, or it will keep declining PRs for it.

## ⚠️ Before you run it

This merges code without asking you, so know what you're switching on.

- **Issue text becomes instructions.** The agents act on what an issue says, with a shell and your
  `gh` login. Never run it on an issue you haven't read. On a public repo, anyone can write or
  comment on one.
- **Low and med changes merge without a human.** The rating comes from a model and can be wrong. Protect
  your main branch, and start with small issues you can check yourself.
- **Verify drives your real Chrome**, with your real sign-ins. Restrict the extension to your
  local dev hosts, or pass `--skip-verify`.
- **The merge guard is a safety net, not a sandbox.** It stops agents merging at the wrong stage by
  accident. It only checks Claude Code's Bash tool, so not PowerShell, and it won't stop an agent
  that is determined to get round it.
- **It costs real money or usage.** One issue starts several agents, and an epic starts many.

## Requirements

- [Claude Code](https://code.claude.com/docs) 2.1.295 or later. Older versions ignore the setting that
  blocks commands when the merge guard fails to run.
- `git`, `bash` and `jq`. On Windows, use Git Bash. Developed on Windows; the merge guard is written
  to run on Mac and Linux too, but hasn't been tested there.
- [`gh`](https://cli.github.com), signed in, with your project on GitHub.
- Optional: the Claude in Chrome extension, for browser tests.

## Install

From the root of your project:

```bash
git clone https://github.com/Archerenno/duckworks ../duckworks
mkdir -p .claude
cp -r ../duckworks/agents ../duckworks/skills ../duckworks/hooks .claude/
cp -n ../duckworks/settings.json .claude/settings.json   # keeps yours if you have one
echo ".claude/state/" >> .gitignore
```

1. **If you already had a `.claude/settings.json`**, copy the `hooks` block from Duckworks' one into it.
   Without it the merge guard is off, and cloud sessions can get stuck on questions.
2. Create `.claude/workflow.md` with your settings:
   ```markdown
   - Team: solo
   - Check: npm run lint && npm test
   ```
3. Commit `.claude/` and push it. Each issue is built in its own git worktree, which only has committed files.
4. Restart Claude Code, then check the hooks: `bash .claude/hooks/test-guard-merge.sh` and
   `bash .claude/hooks/test-cloud-no-questions.sh`.

## Your first run

1. Open a small issue. Its body needs a line saying `Depends on: none`.
2. Run `claude --agent orchestrator "/autoship 12 --skip-verify"` with your issue number.
3. Read the PR and the report, even if it has already merged.

Permission prompts pause the run until you answer them.

You can also run parts by hand: `/execute` to revise a PR, `/summarize`, `/verify <PR#>`,
`/finish-cleanup` to merge a reviewed PR, and `/bug-report` to find a bug's cause without fixing it.

## One-command pipeline: `/autoship <issue-number>`

`/autoship 12` runs the whole flow with nobody watching: it fetches GitHub issue #12, has one agent plan and build it, loops review→revise up to 3 times, writes the summary with a **low / med / high / critical** rating, runs the summary's manual testing table against the locally running app (see below), and then:
- **low**: runs finish-cleanup, merges, and closes the issue (label `status:done`).
- **med**: the same, after an extra thorough reviewer pass (callers, edge cases, test strength).
- **high**: stops before merging and labels the issue `status:review`. A developer, who can be the author, reads the summary, challenges anything that looks odd, and records their approval as a PR comment starting `Formal review: approved`.
- **critical** (team projects only): stops before merging and marks the PR ready for review. It needs a GitHub approval from a second developer who isn't the author.
- Any stage that blocks: stops and labels the issue `status:blocked`, with a comment saying why.

Either way it sends a push notification and prints `CRITICALITY: ...` at the end. Finish-cleanup refuses to merge high or critical PRs without their review. Its script (`skills/merge/finish.sh`) checks this, and also refuses if code changed after the PR was rated. The pipeline then reviews, summarizes and rates it again, and the new rating decides. Fixing a merge conflict in code only needs a new review, unless the reviewer finds that it changed how the software works or is built.

Every PR opens as a draft. Only **critical** PRs come out of draft for review. The rest stay in draft until finish-cleanup takes them out just before it merges.

**How the rating is decided.** Each change is scored on two axes, and the rating is the higher of the two:
- **Technical risk**: how badly users get hurt if the code is subtly wrong, and above all whether reverting the PR would put things right. Critical means a nameable harm (data exposed or lost, money moved wrongly, production down) that survives a rollback. High means reverting wouldn't undo the damage to real data, privacy, things outside the app (messages, other accounts, files it doesn't own) or money.
- **Design decisions**: how much the change alters the *concept* of the product for users, whether or not the issue asked for it. High means a really big change to how a core part works, so that reading the high reviews is enough to understand how the product achieves its outcomes. Those summaries include a short "How it works now" section. Med means a conceptual change to a non-core part, or a contained one to a core part that users notice but don't have to rethink. Low means no conceptual change (cosmetic, copy, bug fixes, invisible work). The test is whether a regular user would have to think about the product differently afterwards. Design decisions never reach critical on their own, because a follow-up PR can undo them.

Planner assumptions, CI changes and unchecked criteria don't make a change high on their own. Assumptions that change behaviour or stored data are listed under "Decisions made for you" in the final report.

The summary's first section shows both scores, so you can see why something stopped. When it's on the fence between two levels it takes the lower one, so the stops stay meaningful. The full rubric is in `skills/summarize/SKILL.md`.

**Solo or team.** The first `/autoship` in a project asks once whether it's a solo or team project, and records the answer in `.claude/workflow.md` (`- Team: solo | team`). Critical exists only for team projects, because it needs a second developer. In a solo project, anything meeting a critical criterion is rated high, with the irreversible risks explained in the summary's criticality section.

Run it from:
- **Laptop:** `claude --agent orchestrator "/autoship 12"` in the project repo. The `orchestrator` agent runs the pipeline on Haiku with a small context. Plain `claude "/autoship 12"` still works, but the orchestration then runs on your session's own model and context, which costs much more.
- **Cloud:** builds on Anthropic's machines instead of your laptop. See [Running in the cloud](#running-in-the-cloud).
- **Phone:** connect via Remote Control to a session on your laptop and send `/autoship 12`, or start a cloud session on the repo in the Claude app and send `/autoship-cloud 12`. Plain `/autoship` doesn't work in a cloud session.

It needs only `gh`, authenticated against the repo. It creates the `status:*` and `epic` labels it uses on first run.

### `/autoship` or `/autoship-parallel`?

They're the same pipeline, and both take **one** issue number. The only difference is what happens when
that issue is too large for one PR and gets split into an epic of smaller tasks:

| | `/autoship 12` | `/autoship-parallel 12` |
|---|---|---|
| Issue fits in one PR | Runs the pipeline | Exactly the same |
| Issue becomes an epic | One task at a time, each finished (or paused for you) before the next starts | Up to 3 independent tasks at once |
| What overlaps | Nothing | Build, review and summary. Verify and merge still go one task at a time |
| Trade-off | Simplest to follow, fewest merge conflicts | Can finish sooner, but uses your limits faster and conflicts are more likely |

Tasks that depend on each other never overlap in either mode. **Start with `/autoship`**, and use
`/autoship-parallel` for a large feature with plenty of independent tasks. You can also switch when
resuming an epic.

`/autoship-parallel` doesn't take a list of issues. To run separate issues at the same time, see
[Running several at once](#running-several-at-once).

### Automated manual testing: `/verify <PR#>`

Each summary's manual testing table tags every row with a `Mode`: `browser`, `cli` or `human`. A Verify agent then works through the table as a black-box tester. It reads only the table, never the code. It starts the app from the feature worktree, runs `browser` rows in a new tab of your Chrome through the **Claude in Chrome** extension (recording a GIF of each), runs `cli` rows with the shell, and writes ✅ / ❌ / 👤 plus what it saw into the table's `Verified` column.

- **❌** goes back to Execute as a revision, which counts as a review round. If Execute thinks the expected output itself is wrong, it escalates; nobody edits an expectation to make a row pass.
- A passing row counts as covering its acceptance criterion. If a row is the *only* check of a criterion (no automated test) and it isn't ✅ (skipped, couldn't run, or a `human` row), the thorough reviewer checks that criterion from the code, and if it can't, the issue is marked blocked for you to check. On a high or critical change, the summary says what is unchecked and why it matters instead. Other 👤 rows are just listed in the report.

**Skipping it:** `/autoship 12 --skip-verify` (or `/autoship-parallel … --skip-verify`) skips Verify for that run. To turn it off for a whole project, add `- Verify: off` to the project's `## Local verification setup` section. Skipping only costs you something for criteria that no automated test covers; the thorough reviewer then has to check those from the code.

Setup per project: add a `## Local verification setup` section to the top of `docs/TESTING_AND_EVALUATION.md` (start command, readiness check, base URL, allowed hosts, test accounts, and optionally real services it may use within a limit, and kinds of check to leave out). The format is in `skills/verify/SKILL.md`. That file holds only the setup and a pointer: the manual tests live in `docs/manual-tests/`, one unnumbered file per feature, so open PRs don't conflict over them. For unattended runs, keep Chrome open with the extension connected, and restrict its site permissions to your local dev hosts, since it runs with your real sign-ins.

### Large features → epics

The executor first sorts each issue by size, before it plans anything. A **large** feature isn't planned as one PR:
1. An Opus agent maps the codebase integration points, then a Fable agent defines the finished feature at both outcome and technical level, together producing `plan/epics/<slug>/scope.md`.
2. A fresh Opus agent that sees only that document splits it into atomic tasks, each with an id, title, description, dependencies and start prompt (`tasks.md`, see `skills/breakdown/SKILL.md`).
3. `/autoship` turns the original issue into the epic (label `epic`, plus a task checklist in its body) and creates one issue per task, labelled `epic:<slug>`, with dependencies recorded in the body and the parent's milestone.
4. The scope and tasks merge to the base branch in a docs-only PR. Each task then runs through the normal single-issue pipeline, and a task only starts once all its dependencies have merged. A HIGH or CRITICAL task pauses only the tasks that depend on it.
5. When every task has merged, a close-out PR folds the scope into `docs/`, deletes `plan/epics/<slug>/`, and closes the epic.

Tasks run one at a time with `/autoship`, or in waves of up to 3 with `/autoship-parallel` ([comparison](#autoship-or-autoship-parallel)).

To **resume** an epic, run either command with the epic's issue number, e.g. after a HIGH or CRITICAL task has been reviewed and merged with `/finish-cleanup`.

### Stage agents and models

Each stage runs as its own agent type from `agents/`, limited to the tools it needs. That keeps MCP tools and skill listings the stage never uses out of its context. If an agent type is missing, `/autoship` falls back to a general-purpose agent and says so.

| Stage | Agent | Model |
|---|---|---|
| Orchestration | `orchestrator` (the session itself) | Haiku |
| Size triage, plan and build, revisions | `executor` | Sonnet |
| Review, thorough review | `reviewer` | Opus |
| Summarize | `summarizer` | Opus, low effort |
| Verify | `verifier` | Sonnet |
| Merge | `merger` | Haiku (Sonnet for an epic close-out) |
| Epic codebase scoping | `planner` | Opus |
| Epic definition | `planner` | Fable (Opus if unavailable) |
| Epic breakdown | `breakdown` | Opus, low effort |

To change a stage's model, edit both its file in `agents/` and the stage table in `skills/autoship/SKILL.md`.

### Dependencies

Every issue needs a machine-read `Depends on:` line in its body, e.g. `Depends on: #3, #5` or `Depends on: none`. `/autoship` checks it before doing anything else. If the line is missing, or a dependency isn't closed as completed, the run stops without changing anything and reports what it's waiting on. An issue that was split into an epic stays open until every task has merged, so its dependents wait for the whole epic.

### Running several at once

Each issue gets its own branch and worktree, and the merge guard keeps a stage marker per session (`.claude/state/current-stage-<session id>`), so you can work on separate issues at the same time by starting one `/autoship` session for each, in its own terminal. Pass `--skip-verify` to all but one of them: Verify uses your one Chrome browser and the app's local port, so two at once would collide. The guard needs `jq`.

### Running in the cloud

If your laptop's memory is the limit, build in [Claude Code cloud sessions](https://code.claude.com/docs/en/claude-code-on-the-web).
Each issue gets its own machine (about 4 CPUs and 16 GB). It uses your plan's normal limits.

| Where | What runs |
|---|---|
| Cloud: `/autoship-cloud 12` | Plan, build, review, summary and rating, up to a finished draft PR |
| Laptop: a short-lived local agent | Verify, then the merge (or, for a high one, your review), one PR at a time |

**Set up once per project**

1. Commit `.claude/` to the branch you start from. A cloud session only sees committed files, so
   this doesn't work if `.claude/` is in your `.gitignore`.
2. Connect GitHub: install the Claude GitHub App on the repo, or run `/web-setup` in Claude Code.
3. If the project needs more than its package manager to run its tests, add a setup script to the
   [cloud environment](https://code.claude.com/docs/en/cloud-environments). Don't put secrets in its variables.

**Run it from a Claude chat**, in the project:

```
/autoship-run 12 14 15
```

- It starts a cloud session for each issue, 3 at a time in total (`--max` changes this). Tasks of an issue that gets
  split share the same limit. To change it during a run, tell the chat, e.g. "go up to 6" or "start no more for now".
  Lowering it lets sessions that are already building finish.
- `--max steady` or `--max speed` picks the number for you from your plan's usage, checked every 5 minutes:

  | | Aim | Good for |
  |---|---|---|
  | `steady` | Spread the week's allowance up to its reset, at most about a day ahead | Everyday use |
  | `speed` | Fill each 5-hour window, and stop at 90% of the week. Can use up the week in a few days | A deadline, or just before the weekly reset |

  Both stay under the 5-hour limit (aiming for about 92%), build 10 at once at most, and count everything else on
  your account. They need enough issues queued to have something to build.
- When one is built, a local agent tests the PR with [Verify](#automated-manual-testing-verify-pr), then merges it, or
  hands it to you if it is high or critical. They run one at a time, so keep Chrome open with the extension connected.
  Without it, a PR with browser rows waits, and isn't merged untested. Connect Chrome and tell the chat to try it again. `--skip-verify` skips the testing.
- Claude tells you in the chat when an issue needs you. Ask questions there, approve a PR, or say what to change.
- A change starts a **new** cloud session on the same branch and PR. It reads the plan, summary and code from the
  branch, so it works for PRs built on the laptop or blocked during the merge too. It starts at once, even if every
  slot is taken. After every change it is reviewed, summarized and
  rated again, so a high one can come back as med and merge by itself.
- Cloud sessions don't wait for answers. They make safe choices themselves and record them. If only you can decide,
  the session stops, and its question appears in this chat. Answer there and a new session carries on. A hook
  (`hooks/cloud-no-questions.sh`) refuses questions asked any other way.
- If a build shows no commits or comments for 45 minutes, the chat says so and links its session. It may be stuck, or
  just busy.
- An issue that is waiting for you holds up only the issues that depend on it. They start once it has merged.

**Running it is your approval to merge everything it rates low or med.** High and critical PRs wait for you.

Closing the chat stops the script, but the cloud sessions carry on. Run the same command again to pick up where it
was. The chat's own model does little, so a cheaper one is fine.

Local agents run in auto mode with nobody to answer permission prompts, so anything that needs one is refused and
the issue needs you. Each issue gets a comment linking to its cloud session. Check there that the first one is in Auto
mode, or it may wait for permission.

On Windows, a small minimized window opens for a moment for each cloud session, because `claude --cloud` needs a
terminal. On Mac and Linux, run the script in a terminal instead of the chat:
`node .claude/skills/autoship-cloud/run.js 12 14 15`. That works on Windows too. You can also run the halves by hand:
`/autoship-cloud 12` inside a cloud session, and `claude --agent orchestrator "/autoship-land"` on your laptop.

Things to know:

- Labels show where an issue is: `status:cloud` (being built), `status:built` (ready to land),
  `status:review` (high or critical, waiting for your review).
- Every rated PR is labelled with its rating: `criticality:low`, `med`, `high` or `critical`.
- A PR labelled `review:ready` is high or critical and waits only for you: its summary and rating cover its latest code,
  Verify has run, and it didn't conflict with the base when it was labelled. Low and med PRs never get it. The label comes off when the
  pipeline starts changing the PR, for example to fix a conflict, and returns once that is fixed and reviewed. List them
  with `gh pr list --label review:ready`. `skills/merge/ready-label.sh` sets it. It doesn't notice new conflicts, or code
  you push by hand, until the pipeline next works on the PR.
- An issue that is too large is split by a local agent, then its tasks are built in the cloud as their
  dependencies merge, and a local agent closes the epic. Give it an epic's number to resume one.
- A cloud session that hasn't finished after 4 hours is reported, not stopped (`--hours` changes this). To start
  it again, change its label from `status:cloud` to `status:brief` and rerun the command. Pushed work is kept.
- To retry a blocked issue, fix the cause and tell the chat to try it again, or tell it what to change.
- A merge that failed can leave a worktree on your laptop that is older than the PR. The next attempt replaces it, and
  keeps any unpushed commits on a local `old/...` branch. It stops instead if those commits, or uncommitted changes,
  include work of yours.
- `gh issue` and `gh pr` are blocked in cloud sessions, so `skills/autoship-cloud/gh.sh` does the same jobs over
  GitHub's REST API. If you change a skill to use a new `gh` option, add it there too.

### Working through a backlog: `/work-backlog`

`/autoship-run` does the issues you name and ends. `/work-backlog` takes no numbers and doesn't end: it keeps
picking up ready issues, and waits for new ones when there are none.

```
/work-backlog
/work-backlog --max speed
```

**It's off unless the project turns it on**, with `- Backlog: on` in a committed and pushed `.claude/workflow.md`.
It merges work you never named, so only turn it on where you'd accept that.

It picks open issues that **you** wrote (on a public repo, anyone can open one), labelled `status:brief`, not labelled
`later`, with every `Depends on:` issue finished. Issues labelled `next` go first, then `bug`, then tasks of an epic,
then the oldest. It splits large issues by itself. A blocked issue, or a PR waiting for your review, holds up only
what depends on it. While CI is failing on the base branch, only `next` issues start, so you can queue the fix.

It paces itself with `--max steady` unless you say otherwise. Stop it by telling the chat.

### Project settings: `.claude/workflow.md`

- `- Team: solo | team`: see "Solo or team" above.
- `- Backlog: on`: allows [`/work-backlog`](#working-through-a-backlog-work-backlog). Off if missing.
- `- Check: <command>`: the project's lint and test command, e.g. `- Check: uv run ruff check . && uv run pytest -q`. The merge script runs it once before merging. Without it, the merge agent has to work out and run the checks itself.

## Licence

[MIT](LICENSE)
