#!/usr/bin/env bash
# Every migration number in use, on master and on every open branch, and the next free one.
# Two branches that take the same number cost a rename and a new test round.
set -euo pipefail
cd "$(git rev-parse --show-toplevel)"
git fetch -q origin '+refs/heads/*:refs/remotes/origin/*'
taken=$({
  for b in $(git for-each-ref --format='%(refname:short)' refs/remotes/origin | grep /); do
    git ls-tree --name-only "$b" supabase/migrations/ | sed "s|^supabase/migrations/||; s|\$|  $b|"
  done
  ls supabase/migrations | sed 's|$|  (this folder)|'
} | sort)
on_master=$(git ls-tree --name-only origin/master supabase/migrations/ | xargs -n1 basename)
echo "Waiting in branches, not on master:"
echo "$taken" | grep -vF "$on_master" || echo "  none"
last=$(echo "$taken" | grep -oE '^[0-9]{3}' | sort -n | tail -1)
printf 'Next number that no branch uses: %03d (check the promised ranges in the project memory)\n' $((10#$last + 1))
