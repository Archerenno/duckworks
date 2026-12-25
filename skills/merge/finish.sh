#!/usr/bin/env bash
# Mechanical steps of Finish & Cleanup, so the agent doesn't spend turns on them.
#   finish.sh prepare  <pr> <plan> <summary> <base>   before the merge
#   finish.sh teardown <pr> <branch> <base> <worktree> after the merge
# The merge itself is NOT here: the agent runs `gh pr merge` directly, so the
# guard-merge hook still checks it. Run from the project's main checkout, or
# from the feature worktree for prepare.
set -euo pipefail
die() { echo "STOP: $*" >&2; exit 1; }
# The marker is in the folder the session started in, which may not be this one.
main_dir=$(dirname "$(git rev-parse --path-format=absolute --git-common-dir)")
staged=no
for d in "${CLAUDE_PROJECT_DIR:-.}" . "$main_dir"; do
  if [ "$(cat "$d/.claude/state/current-stage-${CLAUDE_CODE_SESSION_ID:-shared}" 2>/dev/null)" = "finish-cleanup" ]; then staged=yes; fi
done
[ "$staged" = yes ] || die "stage marker is not finish-cleanup: do Step 0 first"

# Stops a merge that the rating doesn't cover: code changed after it was given, or it is high or
# critical without its approval. Bringing the base in cleanly doesn't count as a change. Conflicts
# resolved by hand in the merge commit need a review, but no new rating: the summary's
# 'Conflict fix reviewed:' line names the last merge that had one.
trusted='(.authorAssociation | IN("OWNER","MEMBER","COLLABORATOR"))'
check_rating() { # <pr> <summary> <base>
  local pr=$1 summary=$2 base=$3 at=HEAD text levels level rated since fixed plain merged changed n
  if ! git cat-file -e "HEAD:$summary" 2>/dev/null; then
    # An earlier run removed it. What it said still counts.
    at=$(git log -1 --format=%H --diff-filter=D "origin/$base..HEAD" -- "$summary")
    [ -n "$at" ] || die "no summary at $summary"
    at="$at^"
  fi
  text=$(git show "$at:$summary" | tr -d '\r')
  # If there are several, the highest counts.
  levels=$(sed -nE 's/^[-*[:space:]]*[Cc]riticality:[*[:space:]]*([A-Za-z]+).*/\1/p' <<<"$text" | tr 'A-Z' 'a-z')
  level=""; for n in low med high critical; do if grep -qx "$n" <<<"$levels"; then level=$n; fi; done
  [ -n "$level" ] || die "RERATE: $summary has no 'Criticality: low|med|high|critical' line"
  rated=$(sed -nE 's/^[-*[:space:]]*Rated:[^0-9a-f]*([0-9a-f]{7,40}).*/\1/p' <<<"$text" | tail -1)
  # Summaries from before the Rated line existed: the commit that last set the rating.
  [ -n "$rated" ] || rated=$(git log -1 --format=%H -G'[Cc]riticality:' "$at" -- "$summary")
  git merge-base --is-ancestor "$rated" "$at" 2>/dev/null || die "RERATE: the rated commit $rated is not on this branch"
  plain=$(git -c core.quotepath=off log --no-merges --name-only --format= HEAD "^$rated" "^origin/$base") || die "can't list the changes since the rating"
  fixed=$(sed -nE 's/^[-*[:space:]]*Conflict fix reviewed:[^0-9a-f]*([0-9a-f]{7,40}).*/\1/p' <<<"$text" | tail -1)
  git merge-base --is-ancestor "${fixed:-none}" "$at" 2>/dev/null || fixed=$rated
  merged=$(git -c core.quotepath=off log --merges --remerge-diff --name-only --format= HEAD "^$rated" "^$fixed" "^origin/$base") || die "can't check merges since the rating (needs git 2.35 or later)"
  changed=$(grep -vE '^(docs/|plan/|README\.md$|$)' <<<"$plain" | sort -u || true)
  [ -z "$changed" ] || die "RERATE: changed after it was rated $level: $(tr '\n' ' ' <<<"$changed")"
  changed=$(grep -vE '^(docs/|plan/|README\.md$|$)' <<<"$merged" | sort -u || true)
  [ -z "$changed" ] || die "CONFLICT_UNREVIEWED: conflicts fixed by hand, not yet reviewed, in: $(tr '\n' ' ' <<<"$changed")"
  case "$level" in low|med) return 0;; esac
  since=$(git log -1 --format=%ct -G'([Cc]riticality|Rated):' "$at" -- "$summary")
  if [ "$level" = high ]; then
    n=$(gh pr view "$pr" --json comments --jq "[.comments[] | select((.body | startswith(\"Formal review: approved\")) and $trusted and (.createdAt | fromdateiso8601) > $since)] | length") || die "can't read PR #$pr"
    [ "$n" -gt 0 ] || die "NOT_APPROVED: rated high, with no 'Formal review: approved' comment since the rating"
  else
    n=$(gh pr view "$pr" --json author,reviews --jq ".author.login as \$me | [.reviews[] | select(.state == \"APPROVED\" and .author.login != \$me and $trusted and (.submittedAt | fromdateiso8601) > $since)] | length") || die "can't read PR #$pr"
    [ "$n" -gt 0 ] || die "NOT_APPROVED: rated critical, with no approval from another developer since the rating"
  fi
}

case "${1:-}" in
prepare)
  pr=$2 plan=$3 summary=$4 base=$5
  [ -z "$(git status --porcelain)" ] || die "worktree has uncommitted changes"
  case "$plan" in plan/epics/*|*..*) die "refusing to delete $plan";; plan/*.md) ;; *) die "unexpected plan path $plan";; esac
  case "$summary" in *..*) die "unexpected summary path $summary";; docs/summaries/*.md) ;; *) die "unexpected summary path $summary";; esac
  done_msg="docs: remove the working files for PR #$pr"
  git fetch -q origin
  if ! git merge --no-edit "origin/$base"; then
    files=$(git -c core.quotepath=off diff --name-only --diff-filter=U)
    [ -n "$files" ] || die "merging $base failed without a conflict: see git's message above"
    if [ -z "$(grep -vE '^(docs/|README\.md$)' <<<"$files" || true)" ]; then
      die "DOCS_CONFLICT with $base in: $(tr '\n' ' ' <<<"$files")- resolve these yourself, commit, then run prepare again"
    fi
    git merge --abort
    die "MERGE_CONFLICT with $base in: $(tr '\n' ' ' <<<"$files")- merge undone"
  fi
  check_rating "$pr" "$summary" "$base"
  # Checks run before the working files go, so a failure leaves the plan for a revision.
  check=$(sed -n 's/^- Check:[[:space:]]*\([^#]*\).*/\1/p' .claude/workflow.md 2>/dev/null | head -1 | sed 's/[[:space:]]*$//')
  if [ -n "$check" ]; then
    log=$(mktemp); if bash -c "$check" >"$log" 2>&1; then echo "checks passed: $check"; else tail -40 "$log"; die "checks failed: $check"; fi
  fi
  if [ -f "$summary" ]; then
    git rm -q -- "$summary"; if [ -f "$plan" ]; then git rm -q -- "$plan"; fi
    git commit -qm "$done_msg"
  elif [ -n "$(git log --fixed-strings --grep="$done_msg" --format=%h "origin/$base..HEAD")" ]; then
    echo "working files already removed by an earlier run: continuing"
  else die "no summary at $summary"; fi
  [ -n "$check" ] || die "working files removed and committed, but no '- Check:' command in .claude/workflow.md: run the project's tests and lint yourself, then push"
  git push -q
  draft=$(gh pr view "$pr" --json isDraft --jq .isDraft) || die "can't read PR #$pr"
  if [ "$draft" = "true" ]; then gh pr ready "$pr"; fi
  echo "READY: now run  gh pr merge $pr --merge --match-head-commit $(git rev-parse HEAD)";;
teardown)
  pr=$2 branch=$3 base=$4 worktree=$5
  [ "$(gh pr view "$pr" --json state --jq .state)" = "MERGED" ] || die "PR #$pr is not MERGED"
  git fetch -q origin
  tip=$(git rev-parse "$branch")
  git merge-base --is-ancestor "$tip" "origin/$base" || die "$branch is not contained in origin/$base"
  if [ -d "$worktree" ] && [ "$(cd "$worktree" && pwd -P)" != "$(pwd -P)" ]; then git worktree remove "$worktree" || echo "NOTE: remove it by hand: git worktree remove $worktree"; fi
  git branch -d "$branch" || echo "NOTE: local branch $branch not deleted"
  git push -q origin --delete "$branch" 2>/dev/null || echo "NOTE: remote branch $branch already gone"
  echo "DONE: merged and cleaned up";;
*) die "usage: finish.sh prepare|teardown ...";;
esac
