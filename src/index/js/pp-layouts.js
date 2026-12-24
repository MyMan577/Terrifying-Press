// ===================== Music player layouts =====================
// The music player's layouts other than Disc (the disc and visualizer, the app's own look). Each entry is a whole
// layout of its own: Layout studio (Music player > Layout) and Settings > Layout list it, its presets join the music
// player's presets, and its options appear in the studio's parts and in Settings > Layout.
//
// An entry:
//   id        short and stable: saved in 'ppStudioV1' as aud.mode, and set on <body> as data-lsa-mode="<id>"
//   name      shown wherever layouts are picked
//   note      one line for Settings > Layout
//   ownTitle  the layout places the title itself, so the studio offers Line up and Size without "Above the controls"
//   replaces  Disc options it takes over: they stay saved, but count only while another layout is on
//   opts      its own options: { part, k, label, c:[[value, label], ...] }. The first choice is the default (never
//             saved). Name keys after the layout ('<id>-...') so two layouts never share one.
//   base      optional: build on another layout's look (its CSS waits for body[data-lsa-base="<base>"])
//   fixed     with base: the base's options this layout always has, { key:value } (set as data-lsa-<key>)
//   presets   ready-made looks: { id, name, v:{ option:value }, sk } (sk: a tiny drawing, see sketch() in the studio)
// Its look goes in a CSS file of its own, every rule under body[data-lsa-mode="<id>"]; anything it needs at run time
// (pp-layout-art.js for Artwork) in a script of its own. Adding a layout means adding an entry here and those files.
(function(){
  var L = window.PPLayouts = window.PPLayouts || { list: [] };
  L.add = function(def){ if (def && def.id && !L.list.some(function(x){ return x.id === def.id; })) L.list.push(def); };

  // ---- Artwork: the whole cover, at its own shape, as big as the screen allows ----
  L.add({
    id:'art', name:'Artwork', ownTitle:true,
    note:'The whole cover, uncropped and as big as fits',
    replaces:['title', 'cover', 'shape', 'panel'],
    sk:[[0,0,36,60,0,'c'],[3,5,30,27,2,'t'],[3,35,24,3,1,'t'],[3,39,14,2,1,'a'],[3,44,30,1,1,'a'],[12,48,12,6,3,'a'],[2,56,32,3,2,'d']],
    presets:[
      { id:'std', name:'Artwork', v:{} },
      { id:'edge', name:'Art, edge to edge', v:{ 'art-frame':'edge', tsize:'xl', play:'filled', 'art-accent':'cover' },
        sk:[[0,0,36,60,0,'c'],[0,0,36,34,0,'t'],[3,37,26,4,1,'t'],[3,42,14,2,1,'a'],[3,46,30,1,1,'a'],[13,49,10,7,4,'a']] },
      { id:'framed', name:'Art, framed', v:{ 'art-frame':'mat', talign:'center', spread:'center', times:'below' },
        sk:[[5,5,26,26,1,'c'],[7,7,22,22,0,'t'],[8,36,20,3,1,'t'],[11,40,14,2,1],[3,45,30,1,1,'a'],[13,49,10,6,3,'t']] },
      { id:'blur', name:'Art, blurred', v:{ 'art-bg':'blur', 'art-accent':'cover', talign:'center', tsize:'l', tpos:'above', spread:'center' },
        sk:[[0,0,36,60,0,'d'],[3,5,30,27,2,'t'],[3,35,24,3,1,'t'],[3,39,14,2,1,'a'],[3,44,30,1,1,'a'],[12,48,12,6,3,'a']] },
      { id:'circle', name:'Art, circle', v:{ 'art-bg':'blur', 'art-frame':'circle', 'art-size':'l', talign:'center', play:'ring' },
        sk:[[0,0,36,60,0,'d'],[6,6,24,24,12,'t'],[5,36,26,3,1,'t'],[11,40,14,2,1],[3,45,30,1,1,'a'],[13,49,10,7,5,'t']] },
      { id:'live', name:'Art, alive', v:{ 'art-bg':'tint', 'art-glow':'beat', 'art-motion':'breathe', 'art-accent':'cover', play:'filled' },
        sk:[[0,0,36,60,0,'a'],[4,6,28,26,3,'t'],[3,36,24,3,1,'t'],[3,40,14,2,1],[3,45,30,1,1,'t'],[12,49,12,6,3,'t']] }
    ],
    opts:[
      { part:'Layout', k:'art-bg', label:'Backdrop', c:[['app','The app’s background'],['blur','Blurred cover'],['tint','Cover colours'],['solid','One colour from the cover']] },
      { part:'Layout', k:'art-accent', label:'Button and bar colour', c:[['app','The app’s accent'],['cover','From the cover']] },
      { part:'Layout', k:'art-side', label:'Sideways, the cover goes', c:[['left','On the left'],['right','On the right']] },
      { part:'Cover', k:'art-frame', label:'Frame', c:[['round','Rounded'],['edge','Edge to edge'],['mat','Framed'],['sharp','Square corners'],['circle','Circle (trims the corners)']] },
      { part:'Cover', k:'art-room', label:'Spare room', c:[['group','Cover and controls together'],['center','Cover centered, controls at the bottom'],['top','Cover at the top'],['square','Square card'],['fill','Card fills the room'],['screen','Fill the screen']] },
      { part:'Cover', k:'art-size', label:'Size', c:[['max','As big as fits'],['l','Large'],['m','Medium']] },
      { part:'Cover', k:'art-glow', label:'Glow', c:[['soft','Soft, in the cover’s colour'],['beat','Pulses with the beat'],['off','None']] },
      { part:'Cover', k:'art-motion', label:'Movement', c:[['still','Still'],['breathe','Breathes with the bass']] },
      { part:'Controls panel', k:'art-dock', label:'Behind the controls', c:[['glass','Frosted panel'],['none','Nothing']] }
    ]
  });

  // ---- Big cover: a big square-ish cover at the top on one colour taken from it, a light centred title ----
  L.add({
    id:'big', name:'Big cover', base:'art', ownTitle:true,
    note:'A big cover at the top, on a colour taken from it',
    fixed:{ 'art-room':'top', 'art-glow':'off' },
    replaces:['title', 'cover', 'shape', 'panel'],
    sk:[[0,0,36,60,0,'a'],[2,4,32,30,2,'t'],[8,37,20,3,1,'t'],[10,41,16,2,1],[3,46,30,1,1,'t'],[2,50,32,7,3,'c']],
    presets:[
      { id:'std', name:'Big cover', v:{ talign:'center', tbar:'bar', tpos:'above', times:'below' } }
    ],
    opts:[
      { part:'Layout', k:'big-shade', label:'Background', c:[['app','App background'],['deep','Deep cover colour'],['dark','Nearly black']] }
    ]
  });

  // ---- Up next: what plays next comes first, the cover on a blurred copy of itself, a seek bar edge to edge ----
  L.add({
    id:'next', name:'Up next', base:'art', ownTitle:true,
    note:'The songs coming up on top, the cover below them',
    fixed:{ 'art-room':'fill', 'art-glow':'off', 'art-frame':'sharp' },
    replaces:['cover', 'shape', 'panel'],
    sk:[[0,0,36,60,0,'c'],[2,3,6,4,1,'t'],[10,4,20,2,1,'t'],[2,10,6,4,1],[10,11,18,2,1],[0,17,36,26,0,'d'],[0,46,36,1,0,'a'],[11,50,14,6,3,'t']],
    presets:[
      { id:'std', name:'Up next', v:{ sedge:'edge', spread:'center', play:'ring' } }
    ],
    opts:[
      { part:'Layout', k:'next-n', label:'Songs shown', c:[['2','Two'],['1','One'],['3','Three']] },
      { part:'Cover', k:'next-card', label:'Round the cover', c:[['plain','App background'],['blur','The cover, blurred']] }
    ]
  });

  // ---- Turntable: the cover is the label of a record that turns while it plays, with a tonearm ----
  L.add({
    id:'deck', name:'Turntable', ownTitle:true,
    note:'The cover as a record’s label, spinning while it plays',
    replaces:['title', 'cover', 'shape', 'panel'],
    sk:[[0,0,36,60,0,'c'],[4,6,28,28,14,'d'],[12,14,12,12,6,'t'],[8,37,20,3,1,'t'],[3,44,30,1,1,'a'],[12,48,12,7,4,'t']],
    presets:[
      { id:'std', name:'Turntable', v:{ talign:'center', tpos:'above', play:'ring', lq:'row' } }
    ],
    opts:[
      { part:'Layout', k:'deck-bg', label:'Background', c:[['app','App background'],['grey','Soft grey'],['dark','Dark'],['cover','Cover colour']] },
      { part:'Cover', k:'deck-arm', label:'Tonearm', c:[['on','Shown'],['off','Hidden']] },
      { part:'Cover', k:'deck-trace', label:'Needle', c:[['follow','Moves in as the song plays'],['fixed','Stays on the first groove']], when:{ 'deck-arm':'on' } },
      { part:'Cover', k:'deck-spin', label:'Record', c:[['spin','Turns while playing'],['still','Still']] },
      { part:'Cover', k:'deck-art', label:'Label', c:[['cover','The song’s cover'],['plain','Always a plain label']] },
      { part:'Cover', k:'deck-label', label:'Label size', c:[['m','Real record size'],['l','Large'],['s','Small']] }
    ]
  });

  // ---- My player: built by the person using it, anything anywhere (pp-widgets-canvas.js) ----
  // It places every control itself, so none of the shared choices count while it is on. Its designs are not options:
  // they have their own save ('ppCanvasV1'), editor and list in Settings > Layout.
  L.add({
    id:'mine', name:'My player', ownTitle:true,
    note:'Yours to build: every button, bar, cover and widget anywhere, at any size',
    replaces:['title', 'talign', 'cover', 'shape', 'sedge', 'seek', 'wave', 'times', 'btn', 'play', 'spread', 'tbar', 'tools', 'tname', 'tpos', 'vol', 'lq', 'panel'],
    sk:[[4,5,18,18,2,'t'],[25,6,9,9,4,'a'],[25,18,9,5,1,'d'],[3,28,30,3,1,'t'],[3,34,20,2,1],[3,40,30,1,1,'a'],[4,45,12,12,6,'a'],[20,47,14,8,2,'d']],
    presets:[{ id:'std', name:'My player', v:{} }]
  });
})();
