# Test only. $1 = number of songs. Old (main) and new (this branch) take turns, run by run.
N=$1 CPU=4 RUNS=${RUNS:-5} PROF=${PROF:-1} node tools/bench-start/start.js old=www-old,new=www /tmp/small
