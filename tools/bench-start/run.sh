# Test only. $1 = number of songs
set -e
for L in old new; do D=www; [ $L = old ] && D=www-old; N=$1 CPU=4 RUNS=${RUNS:-5} node tools/bench-start/start.js $D /tmp/small $L; done
