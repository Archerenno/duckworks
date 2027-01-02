#!/usr/bin/env bash
# Sourced by finish.sh, ready-label.sh and reviewed.sh, so that what is labelled ready is what may be
# merged, and they agree on what counts as a change. The caller defines die().
#
# changes_since <commit> <summary text> <base>: what changed on this branch after <commit>, apart from
# docs and plans. Sets $changed (files in commits) and $resolved (files edited by hand while merging the
# base, unless the summary names that merge as reviewed). What the base itself brought in is in neither.
changes_since() {
  local from=$1 text=$2 base=$3 fixed plain merged
  plain=$(git -c core.quotepath=off log --no-merges --name-only --format= HEAD "^$from" "^origin/$base") || die "can't list the changes since $from"
  fixed=$(sed -nE 's/^[-*[:space:]]*Conflict fix reviewed:[^0-9a-f]*([0-9a-f]{7,40}).*/\1/p' <<<"$text" | tail -1)
  git merge-base --is-ancestor "${fixed:-none}" HEAD 2>/dev/null || fixed=$from
  merged=$(git -c core.quotepath=off log --merges --remerge-diff --name-only --format= HEAD "^$from" "^$fixed" "^origin/$base") || die "can't check merges since $from (needs git 2.35 or later)"
  changed=$(grep -vE '^(docs/|plan/|README\.md$|$)' <<<"$plain" | sort -u | tr '\n' ' ' || true)
  resolved=$(grep -vE '^(docs/|plan/|README\.md$|$)' <<<"$merged" | sort -u | tr '\n' ' ' || true)
}

# rating_current <summary> <base>: dies unless the summary's rating covers the code at HEAD.
# Sets $level, and $at: the commit the summary was read from.
# Bringing the base in cleanly doesn't count as a change. Conflicts resolved by hand in the merge
# commit need a review, but no new rating: the summary's 'Conflict fix reviewed:' line names the
# last merge that had one.
rating_current() {
  local summary=$1 base=$2 text levels rated changed resolved n
  at=HEAD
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
  changes_since "$rated" "$text" "$base"
  [ -z "$changed" ] || die "RERATE: changed after it was rated $level: $changed"
  [ -z "$resolved" ] || die "CONFLICT_UNREVIEWED: conflicts fixed by hand, not yet reviewed, in: $resolved"
}
