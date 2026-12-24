S=/tmp/shots
case $1 in
  old)  TAG=old CPU=4 node tools/bench-playlist/starts.js www-old /tmp/small $S ;;
  new)  TAG=new CPU=4 node tools/bench-playlist/starts.js www /tmp/small $S ;;
  works) TAG=new CPU=1 STEPS=works node tools/bench-playlist/bench.js www /tmp/covers $S
        TAG=old CPU=1 STEPS=shapes SHARPWAIT=100 node tools/bench-playlist/bench.js www-old /tmp/covers $S; TAG=new CPU=1 STEPS=shapes SHARPWAIT=100 node tools/bench-playlist/bench.js www /tmp/covers $S
        node -e "const r=t=>JSON.parse(require('fs').readFileSync('/tmp/shots/'+t+'-shapes.json')),a=r('old'),b=r('new');console.log('COMPARE row shapes same',Object.keys(a).filter(k=>a[k]===b[k]).length,'of',Object.keys(a).length)" ;;
  web)  git clone -q --depth 1 -b "$2" https://github.com/MyMan577/Press-Play-Media /tmp/web && node tools/bench-playlist/web.js /tmp/web ;;
esac
