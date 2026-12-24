# pair.sh <steps> [only]: both builds on the same machine, turn about, so the two can be compared
for r in 1 2 3; do for t in old new; do w=www; [ $t = old ] && w=www-old; TAG=$t ONLY=$2 STEPS=$1 WHO=0 SECS=${SECS:-4} node tools/bench-power/power.js $w /tmp/covers /tmp/shots; done; done
