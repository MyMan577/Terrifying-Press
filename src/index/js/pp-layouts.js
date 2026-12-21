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
      { id:'blur', name:'Art, blurred', v:{ 'art-bg':'blur', 'art-accent':'cover' },
        sk:[[0,0,36,60,0,'d'],[3,5,30,27,2,'t'],[3,35,24,3,1,'t'],[3,39,14,2,1,'a'],[3,44,30,1,1,'a'],[12,48,12,6,3,'a']] },
      { id:'live', name:'Art, alive', v:{ 'art-bg':'tint', 'art-glow':'beat', 'art-motion':'breathe', 'art-accent':'cover', play:'filled' },
        sk:[[0,0,36,60,0,'a'],[4,6,28,26,3,'t'],[3,36,24,3,1,'t'],[3,40,14,2,1],[3,45,30,1,1,'t'],[12,49,12,6,3,'t']] }
    ],
    opts:[
      { part:'Layout', k:'art-bg', label:'Backdrop', c:[['app','The app’s background'],['blur','Blurred cover'],['tint','Cover colours']] },
      { part:'Layout', k:'art-accent', label:'Button and bar colour', c:[['app','The app’s accent'],['cover','From the cover']] },
      { part:'Layout', k:'art-side', label:'Sideways, the cover goes', c:[['left','On the left'],['right','On the right']] },
      { part:'Cover', k:'art-frame', label:'Frame', c:[['round','Rounded'],['edge','Edge to edge'],['mat','Framed'],['sharp','Square corners']] },
      { part:'Cover', k:'art-room', label:'Spare room', c:[['group','Cover and controls together'],['center','Cover centred, controls at the bottom'],['square','Square card'],['fill','Card fills the room'],['screen','Fill the screen']] },
      { part:'Cover', k:'art-size', label:'Size', c:[['max','As big as fits'],['l','Large'],['m','Medium']] },
      { part:'Cover', k:'art-glow', label:'Glow', c:[['soft','Soft, in the cover’s colour'],['beat','Pulses with the beat'],['off','None']] },
      { part:'Cover', k:'art-motion', label:'Movement', c:[['still','Still'],['breathe','Breathes with the bass']] },
      { part:'Controls panel', k:'art-dock', label:'Behind the controls', c:[['glass','Frosted panel'],['none','Nothing']] }
    ]
  });
})();
