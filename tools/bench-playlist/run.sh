# $1: which part. www-old is the app before the change, www the app after it.
B="node tools/bench-playlist/bench.js"; S=/tmp/shots
case $1 in
  time)  TAG=old STEPS=library,playlists TOP=4 $B www-old /tmp/covers $S; TAG=new STEPS=library,playlists TOP=8 $B www /tmp/covers $S ;;
  small) TAG=old-small STEPS=playlists TOP=4 $B www-old /tmp/small $S; TAG=new-small STEPS=playlists TOP=8 $B www /tmp/small $S ;;
  same)  for t in "old www-old" "new www"; do set -- $t; TAG=$1 CPU=1 STEPS=shapes $B $2 /tmp/covers $S/full; TAG=$1 CPU=1 STEPS=shapes $B $2 /tmp/small $S/small; done
         node tools/bench-playlist/compare.js $S/full; node tools/bench-playlist/compare.js $S/small ;;
  works) TAG=new CPU=1 STEPS=works $B www /tmp/covers $S; TAG=new2000 N=2000 CPU=4 TOP=0 STEPS=library,playlists,picker $B www /tmp/covers $S ;;
esac
