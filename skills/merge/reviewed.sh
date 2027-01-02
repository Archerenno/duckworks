#!/usr/bin/env bash
# Checks that the review named in a cloud build's handoff still covers the code.
#   reviewed.sh <summary> <base>
# Run it from the PR's worktree. Merging the base in cleanly doesn't count as a change, because what
# is on the base has been reviewed already. Prints REVIEWED, or STOP with the reason and exits 1.
# Tests: bash skills/merge/test-reviewed.sh
set -euo pipefail
die() { echo "STOP: $*" >&2; exit 1; }
[ $# -eq 2 ] || die "usage: reviewed.sh <summary> <base>"
. "$(dirname "$0")/rating.sh"
git fetch -q origin || die "can't fetch origin"
text=$(git show "HEAD:$1" 2>/dev/null | tr -d '\r') || die "no summary at $1"
at=$(sed -n '/^## Cloud handoff/,$p' <<<"$text" | sed -nE 's/^[-*[:space:]]*Reviewed:[^0-9a-f]*([0-9a-f]{7,40}).*/\1/p' | tail -1)
[ -n "$at" ] || die "the handoff in $1 has no 'Reviewed: <commit>' line"
git merge-base --is-ancestor "$at" HEAD 2>/dev/null || die "the reviewed commit $at is not on this branch"
changes_since "$at" "$text" "$2"
[ -z "$changed" ] || die "changed after the review: $changed"
[ -z "$resolved" ] || die "conflicts fixed by hand after the review, in: $resolved"
echo "REVIEWED: the review at $at covers the code"
