#!/usr/bin/env bash
# Tests for finish.sh prepare: conflicts, checks and cleanup, in a throwaway repo
# with a fake gh. Usage: bash skills/merge/test-finish.sh
set -uo pipefail
finish="$(cd "$(dirname "$0")" && pwd)/finish.sh"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
fails=0
ok() { if eval "$2"; then echo "ok    $1"; else echo "FAIL  $1"; echo "$out" | sed 's/^/      /'; fails=$((fails+1)); fi; }
mkdir "$tmp/bin"; printf '#!/bin/sh\ncase "$*" in *isDraft*) echo true;; esac\n' > "$tmp/bin/gh"; chmod +x "$tmp/bin/gh"
export PATH="$tmp/bin:$PATH" CLAUDE_CODE_SESSION_ID=test; unset CLAUDE_PROJECT_DIR
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com

setup() { # a repo with a feature branch in ./w and the base in ./b
  rm -rf "$tmp/r"; mkdir "$tmp/r"; cd "$tmp/r"
  git init -q --bare -b main o.git; git clone -q o.git b 2>/dev/null; cd b
  git config core.autocrlf false
  mkdir -p docs/summaries plan .claude/state src
  echo "- Check: test ! -e broken" > .claude/workflow.md; echo ".claude/state/" > .gitignore
  printf 'one\nend\n' > docs/TODO.md; echo readme > README.md; echo a > src/a.txt
  git add -A; git commit -qm base; git push -q origin HEAD:main 2>/dev/null
  cd ..; git clone -q o.git w; cd w; git config core.autocrlf false; git checkout -qb feat/x
  mkdir -p plan docs/summaries; echo p > plan/x.md; echo s > docs/summaries/PR1_x.md
}
on_base() { (cd "$tmp/r/b" && eval "$1" && git add -A && git commit -qm "$2" && git push -q origin HEAD:main 2>/dev/null); }
commit() { git add -A; git commit -qm "$1"; git push -q -u origin feat/x 2>/dev/null; mkdir -p .claude/state; echo finish-cleanup > .claude/state/current-stage-test; }
prepare() { out=$(bash "$finish" prepare 1 plan/x.md docs/summaries/PR1_x.md main 2>&1); code=$?; }

setup; printf 'one\nmine\nend\n' > docs/TODO.md; commit feature
on_base "printf 'one\ntheirs\nend\n' > docs/TODO.md" base1
prepare; ok "docs-only conflict reports DOCS_CONFLICT" '[ $code = 1 ] && grep -q "DOCS_CONFLICT.*docs/TODO.md" <<<"$out"'
ok "and leaves the merge open to resolve" '[ -f .git/MERGE_HEAD ]'
printf 'one\ntheirs\nmine\nend\n' > docs/TODO.md; git add -A; git commit -q --no-edit
on_base "printf 'one\ntheirs\nagain\nend\n' > docs/TODO.md; echo changed > README.md" base2
prepare; ok "a second docs conflict in a row is still DOCS_CONFLICT" 'grep -q "DOCS_CONFLICT" <<<"$out"'
printf 'one\ntheirs\nagain\nmine\nend\n' > docs/TODO.md; git add -A; git commit -q --no-edit
prepare; ok "then prepare finishes" '[ $code = 0 ] && grep -q READY <<<"$out"'
ok "with the plan and summary deleted and pushed" '[ ! -e plan/x.md ] && [ ! -e docs/summaries/PR1_x.md ] && [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/feat/x)" ]'

setup; echo mine > src/a.txt; echo mine > README.md; commit feature
on_base "echo theirs > src/a.txt; echo theirs > README.md" base1
prepare; ok "a code conflict reports MERGE_CONFLICT with every file" 'grep -q "MERGE_CONFLICT.*README.md src/a.txt" <<<"$out"'
ok "and undoes the merge" '[ ! -f .git/MERGE_HEAD ] && [ -z "$(git status --porcelain)" ]'

setup; mkdir -p other/docs; echo mine > other/docs/a.md; commit feature
on_base "mkdir -p other/docs; echo theirs > other/docs/a.md" base1
prepare; ok "a docs folder elsewhere is not treated as docs" 'grep -q "STOP: MERGE_CONFLICT" <<<"$out"'

setup; echo x > src/b.txt; commit feature
on_base "echo x > broken" base1
prepare; ok "failing checks after the base merges in stop the run" '[ $code = 1 ] && grep -q "checks failed" <<<"$out"'
ok "and keep the plan and summary for a revision" '[ -e plan/x.md ] && [ -e docs/summaries/PR1_x.md ]'

setup; mkdir -p docs/manual-tests; echo x > docs/manual-tests/x.md; commit feature
on_base "mkdir -p docs/manual-tests; echo y > docs/manual-tests/y.md" base1
prepare; ok "two features adding manual tests don't conflict" '[ $code = 0 ] && [ -e docs/manual-tests/x.md ] && [ -e docs/manual-tests/y.md ]'

cd /; [ $fails = 0 ] && echo "all passed" || { echo "$fails failed"; exit 1; }
