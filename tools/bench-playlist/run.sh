B="node tools/bench-playlist/bench.js www /tmp/covers /tmp/shots"
TAG=base $B
TAG=base1x CPU=1 STEPS=library TOP=0 $B
