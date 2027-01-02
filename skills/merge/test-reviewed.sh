#!/usr/bin/env bash
# Tests for reviewed.sh, in a throwaway repo. Usage: bash skills/merge/test-reviewed.sh
set -uo pipefail
sut="$(cd "$(dirname "$0")" && pwd)/reviewed.sh"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com
fails=0; s=docs/summaries/PR1_x.md
ok() { if eval "$2"; then echo "ok    $1"; else echo "FAIL  $1"; echo "$out" | sed 's/^/      /'; fails=$((fails+1)); fi; }
setup() { # a reviewed feature in ./w, and the base in ./b
  rm -rf "$tmp/r"; mkdir "$tmp/r"; cd "$tmp/r"
  git init -q --bare -b main o.git; git clone -q o.git b 2>/dev/null; cd b; git config core.autocrlf false
  mkdir src; echo a > src/a.txt; git add -A; git commit -qm base; git push -q origin HEAD:main 2>/dev/null
  cd ..; git clone -q o.git w; cd w; git config core.autocrlf false; git checkout -qb feat/x
  mkdir -p docs/summaries plan; echo mine > src/mine.txt; commit feature; handoff
}
commit() { git add -A; git commit -qm "$1"; }
handoff() { printf 'Criticality: med\n\n## Cloud handoff\nIssue: #1\nReviewed: %s\nNeeds Verify: none\n' "$(git rev-parse HEAD)" > $s; commit handoff; }
on_base() { (cd "$tmp/r/b" && eval "$1" && git add -A && git commit -qm base2 && git push -q origin HEAD:main 2>/dev/null); git fetch -q; }
check() { out=$(bash "$sut" $s main 2>&1); code=$?; }
passes() { ok "$1" '[ $code = 0 ] && grep -q "^REVIEWED" <<<"$out"'; }
stops() { why=$2; ok "$1" '[ $code = 1 ] && grep -qE "^STOP: $why" <<<"$out"'; }

setup; check; passes "only the handoff was added after the review"
echo d > docs/a.md; echo r > README.md; echo p > plan/x.md; commit docs; check; passes "docs, README and plans may change"
on_base "echo theirs > src/theirs.txt"; git merge -q --no-edit origin/main; check; passes "the base merged in cleanly is no change"
on_base "echo later > src/later.txt"; check; passes "nor is the base moving on afterwards"
echo more >> src/mine.txt; commit change; check; stops "a change made after that merge is still found" "changed after the review: src/mine.txt"

setup; echo more >> src/theirs.txt; commit change; on_base "echo theirs > src/other.txt"; git merge -q --no-edit origin/main
check; stops "merging the base doesn't hide an earlier change" "changed after the review: src/theirs.txt"

setup; on_base "echo theirs > src/new.txt"; git merge -q --no-commit --no-ff origin/main; echo sneaked > src/mine.txt; git add -A; git commit -qm merge
check; stops "nor an edit made inside the merge commit" "conflicts fixed by hand after the review, in: src/mine.txt"

setup; echo ours > src/a.txt; commit edit; handoff; on_base "echo theirs > src/a.txt"
git merge -q origin/main >/dev/null 2>&1; echo both > src/a.txt; git add -A; git commit -q --no-edit
check; stops "a conflict fixed by hand needs a review" "conflicts fixed by hand after the review, in: src/a.txt"
printf '%s\n' "Conflict fix reviewed: $(git rev-parse HEAD)" "$(cat $s)" > $s; commit reviewed
check; passes "and passes once that fix is reviewed"

setup; sed -i 's/^Reviewed: .*/Reviewed: 1234567/' $s; commit bad; check; stops "a reviewed commit that isn't on the branch" "the reviewed commit 1234567 is not on this branch"
setup; sed -i '/^Reviewed:/d' $s; sed -i '1i Reviewed: abcdef1' $s; commit bad; check; stops "a Reviewed line outside the handoff doesn't count" "the handoff .* has no"
setup; git rm -q $s; git commit -qm gone; check; stops "no summary" "no summary"

cd /; [ $fails = 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
