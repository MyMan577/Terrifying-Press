# port.sh <old app commit> <new app commit>: carry the built difference into the browser copy's src/
set -e
A=/home/user/terrifying-press; W=/home/claude/press-play-media; rm -rf /tmp/po /tmp/pn
git -C $A worktree prune; for x in "po $1" "pn $2"; do set -- $x $1 $2; git -C $A worktree add -q --detach /tmp/$1 $2; (cd /tmp/$1 && python3 tools/assemble.py >/dev/null && cp android-overrides/native-bridge.js www/); done
cd $W; for f in index.html alarm.html vocal-separator.js native-bridge.js pp-points.js pp-playground.js; do
  cmp -s /tmp/po/www/$f /tmp/pn/www/$f && continue
  git merge-file -p src/$f /tmp/po/www/$f /tmp/pn/www/$f > /tmp/m.out && r=clean || r="conflicts $?"; cp /tmp/m.out src/$f; echo "$f $r"; done
git -C $A worktree remove --force /tmp/po; git -C $A worktree remove --force /tmp/pn; git diff --stat -- src
