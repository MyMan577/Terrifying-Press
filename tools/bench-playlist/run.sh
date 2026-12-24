# $1: which part. www-old is the app before the change, www the app after it.
B="node tools/bench-playlist/bench.js"; S=/tmp/shots
case $1 in
  time)  TAG=old STEPS=library,playlists TOP=4 $B www-old /tmp/covers $S; TAG=new STEPS=library,playlists TOP=8 $B www /tmp/covers $S ;;
  small) export COLD=30000; TAG=old-small STEPS=playlists TOP=4 $B www-old /tmp/small $S; TAG=new-small STEPS=playlists TOP=8 $B www /tmp/small $S ;;
  same)  for t in "old www-old" "new www"; do set -- $t; TAG=$1 CPU=1 STEPS=shapes $B $2 /tmp/covers $S/full; TAG=$1 CPU=1 STEPS=shapes $B $2 /tmp/small $S/small; done
         node tools/bench-playlist/compare.js $S/full; node tools/bench-playlist/compare.js $S/small ;;
  works) TAG=new CPU=1 STEPS=works $B www /tmp/covers $S
         TAG=old CPU=1 STEPS=shapes $B www-old /tmp/small $S; NOOFF=1 TAG=new CPU=1 STEPS=shapes $B www /tmp/small $S; echo "COMPARE without canvas in workers"; node tools/bench-playlist/compare.js $S ;;
  engine) node tools/bench-playlist/engine.js ;;
  web)   git clone -q --depth 1 -b claude/playlist-freeze-6evzxd https://github.com/MyMan577/Press-Play-Media /tmp/web && node tools/bench-playlist/web.js /tmp/web ;;
  page)  TAG=old CPU=1 STEPS=shapes $B www-old /tmp/small $S & NOOFF=1 TAG=new CPU=1 STEPS=shapes $B www /tmp/small $S; wait; node tools/bench-playlist/compare.js $S ;;
  pics)  TAG=old CPU=1 STEPS=shapes $B www-old /tmp/small $S; TAG=new CPU=1 STEPS=shapes $B www /tmp/small $S; node tools/bench-playlist/compare.js $S ;;
  big)   TAG=old2000 N=2000 CPU=4 TOP=0 STEPS=library $B www-old /tmp/covers $S; TAG=new2000 N=2000 CPU=4 TOP=0 STEPS=library,playlists,picker $B www /tmp/covers $S ;;
esac
