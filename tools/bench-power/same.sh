export WHO=0 SECS=1 ONLY=${ONLY:-paused}
TAG=old STEPS=$1 node tools/bench-power/power.js www-old /tmp/covers /tmp/shots & TAG=new STEPS=$1 node tools/bench-power/power.js www /tmp/covers /tmp/shots; wait
python3 tools/bench-power/same.py /tmp/shots
