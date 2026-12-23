// Only transform the public guide. Keep the upstream admin and editor untouched.
function platform(THREE, g, W, D, y, slab) {
  const c = document.createElement("canvas");
  c.width = 1536;
  c.height = 1024;
  const pen = c.getContext("2d");
  const glow = pen.createRadialGradient(760, 500, 12, 760, 500, 930);
  glow.addColorStop(0, "#123d88");
  glow.addColorStop(1, "#0a2357");
  pen.fillStyle = glow;
  pen.fillRect(0, 0, 1536, 1024);
  for (let x = 0; x <= 1536; x += 32) {
    pen.fillStyle = x % 128 ? "#3574cd55" : "#4999ea88";
    pen.fillRect(x, 0, 1.5, 1024);
    pen.fillRect(0, x, 1536, 1.5);
  }
  for (let x = 0; x <= 1536; x += 64)
    for (let z = 0; z <= 1024; z += 64) {
      pen.fillStyle = "#94deff";
      pen.fillRect(x - 1, z - 1, 3, 3);
    }
  pen.strokeStyle = "#72eaff";
  pen.lineWidth = 10;
  pen.shadowColor = "#129dff";
  pen.shadowBlur = 38;
  pen.strokeRect(2, 2, 1532, 1020);
  pen.strokeRect(4, 4, 1528, 1016);
  const tex = new THREE.CanvasTexture(c);
  if (THREE.SRGBColorSpace) tex.colorSpace = THREE.SRGBColorSpace;
  const lid = new THREE.Mesh(
    new THREE.PlaneGeometry(W, D),
    new THREE.MeshBasicMaterial({ map: tex }),
  );
  lid.rotation.x = -Math.PI / 2;
  lid.position.set(W / 2, y + 0.008, D / 2);
  g.add(lid);
  const shadow = document.createElement("canvas");
  shadow.width = 768;
  shadow.height = 512;
  const ctx = shadow.getContext("2d");
  ctx.shadowColor = "#258bff";
  ctx.shadowBlur = 38;
  ctx.fillStyle = "#145deb";
  ctx.fillRect(65, 55, 638, 402);
  const aura = new THREE.Mesh(
    new THREE.PlaneGeometry(W * 1.23, D * 1.3),
    new THREE.MeshBasicMaterial({
      map: new THREE.CanvasTexture(shadow),
      blending: THREE.AdditiveBlending,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    }),
  );
  aura.rotation.x = -Math.PI / 2;
  aura.position.set(W / 2, y - 2.8, D / 2);
  g.add(aura);
  slab.scale.y = 8;
  slab.position.y = y - 1.3;
  for (let i = 0; i < 3; i++) {
    const rim = new THREE.Mesh(
      new THREE.BoxGeometry(W + 0.2, 0.14, D + 0.2),
      new THREE.MeshBasicMaterial({ color: i === 0 ? 0x93fbff : 0x237eff }),
    );
    rim.position.set(W / 2, y - 0.08 - i * 1.28, D / 2);
    g.add(rim);
  }
  const beams = [];
  for (let i = 0; i < W; i += 1.5)
    for (const z of [-0.11, D + 0.11]) beams.push(i, y, z, i, y - 2.6, z);
  for (let i = 0; i < D; i += 1.5)
    for (const x of [-0.11, W + 0.11]) beams.push(x, y, i, x, y - 2.6, i);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(beams, 3));
  g.add(
    new THREE.LineSegments(
      geo,
      new THREE.LineBasicMaterial({
        color: 0x46afff,
        transparent: true,
        opacity: 0.62,
      }),
    ),
  );
}
module.exports = (html) => {
  const palette = [
    "#2876ee",
    "#15b5cd",
    "#5966ec",
    "#337ccf",
    "#735dea",
    "#168fdc",
  ];
  return html
    .replace("ctrl.tTheta = Math.PI * 0.85;", "ctrl.tTheta = Math.PI*.85+Math.round((ctrl.theta-Math.PI*.85)/(Math.PI*2))*Math.PI*2;")
    .replace("var k = 0.18, EPS", "var k = 1-Math.exp(-dt*6), EPS")

    .replace(
      "if (labelMode === 'off') { it.label.visible = isSel || isHov;",
      "if (labelMode === 'off') { it.label.visible = false;",
    )
    .replace(
      "declutterLabels();",
      "declutterLabels();userLabel.visible=labelMode!=='off';userSphere.visible=userRing.visible=labelMode!=='off';",
    )
    .replace("var isHov = hovered &&", "var isHov = !!hovered &&")
    .replace(
      "if (updateCamera(dt)) dirty = true;",
      `if (updateCamera(dt)) dirty = true;
      if(routeState && routeState.playing && !routeState.paused && routeState.flares){
        routeState.flares.forEach((f,i)=>f.position.copy(routeState.curve.getPointAt((routeState.t*3+i/6)%1)).y+=.4)
      }`,
    )
    .replace(
      "return routeState;",
      `routeState.flares=Array.from({length:6},(_,i)=>{
const f=new THREE.Mesh(new THREE.SphereGeometry(.43,10,8),new THREE.MeshBasicMaterial({color:0xf4ffff}))
f.position.copy(curve.getPointAt(i/6));routeGroup.add(f);return f
});return routeState;`,
    )
    .replace("</head>", '<script src="/zx/sand.js"></script></head>')
    .replace(
      "buildShops(g, fl.no);",
      "buildShops(g, fl.no);global.marketModel(THREE,g,fl.no,data,floorY(fl.no));",
    )
    .replace(
      "var grid = new THREE.GridHelper",
      "const orbit=global.marketOrbit(THREE,scene,CENTER);var grid = new THREE.GridHelper",
    )
    .replace(
      "grp.add(edge);",
      "edge.material.color.setHex(0xffbb38);edge.visible=false;grp.add(edge);box.userData.outline=edge;",
    )
    .replace(
      "var isSel = String(selectedId) === String(id);",
      "var isSel = String(selectedId) === String(id);it.mesh.userData.outline.visible=isSel && labelMode!=='off';",
    )
    .replace(
      "var now = performance.now();\n      var dt = Math.min(0.05, clock.getDelta());",
      "var now=performance.now();var dt=Math.min(.12,clock.getDelta());",
    )
    .replace(
      "if (ctrl.autoRotate) ctrl.tTheta += dt * 0.12;",
      `if(ctrl.autoRotate){ctrl.tTheta+=dt*.16;orbit.rotation.y-=dt*.042;}`,
    )
    .replace(
      "setAutoRotate: function",
      `tourView:function(mode){
 const aspect=container.clientWidth/Math.max(1,container.clientHeight)
 ctrl.tTarget.copy(CENTER);ctrl.tPhi=mode==='top'?1.535:.53
 ctrl.tRadius=Math.max(mode==='top'?133:149,(mode==='top'?130:165)/aspect)
 ctrl.tTheta=Math.PI* .84 + Math.round((ctrl.theta-Math.PI*.84)/(Math.PI*2))*Math.PI*2
 if(mode==='top')ctrl.tTheta=Math.PI+Math.round((ctrl.theta-Math.PI)/(Math.PI*2))*Math.PI*2
 invalidate()
 },inspect:function(m){
 ctrl.tTarget.set(m.x,dispY(m.floorNo)+2.6,m.z+(m.door.z>m.z?3.7:-3.7))
 ctrl.tPhi=.35;ctrl.tRadius=Math.max(20,15*container.clientHeight/container.clientWidth)
 const az=(m.door.z>m.z?0:Math.PI)+.39
 ctrl.tTheta=az+Math.round((ctrl.theta-az)/(Math.PI*2))*Math.PI*2;invalidate()
 },setAutoRotate: function`,
    )
    .replace(
      "var scene = global.Scene3D.create",
      "var scene = global.Scene3D.create",
    )
    .replace(
      "scene.on('select', function (info) {",
      "scene.on('select', function (info) { global.dispatchEvent(new CustomEvent('market-pick',{detail:info}));",
    )
    .replace("if (userGroup.visible) {", "if (userGroup.visible) {")
    .replace(
      "renderer.render(scene, camera);",
      "renderer.render(scene, camera);",
    )
    .replace("uiPref('layerOpen', true)", "false")
    .replace(
      "open: '#96B78A', closing: '#D6AA69'",
      "open: '#3284ef', closing: '#15b5cd'",
    )
    .replace(
      "function select(entity) {",
      "function select(entity) { if(state.route && state.routeTargetId!==entity.id)clearRoute(); state.routeError='';",
    )
    .replace(">三维视图</button>", ">三维</button>")
    .replace(">二维平面图</button>", ">平面</button>")
    .replace("var BG = [8, 8, 11];", "var BG = [0,0,0];")
    .replace("0x6FBF8B : 0xD9564C", "0xff5769 : 0xffb53c")
    .replace("</head>", '<link rel="stylesheet" href="/zx/night.css"></head>')
    .replace(
      "alpha: false, preserveDrawingBuffer",
      "alpha: true, preserveDrawingBuffer",
    )
    .replace(
      "renderer.setClearColor(0xddebe0, 1)",
      "renderer.setClearColor(0x071733, 0)",
    )
    .replace(
      "scene.background = new THREE.Color(0xddebe0);",
      "scene.background=null;",
    )
    .replace(
      "scene.fog = new THREE.Fog(0xddebe0, 210, 470);",
      "scene.fog=null;",
    )
    .replace(
      "color: 0xfff4da, transparent: true, opacity: 0.75",
      "color: 0x195eda, emissive:0x073899, transparent: false, opacity: 1",
    )
    .replace(
      "g.add(slab);",
      "g.add(slab);(" + platform.toString() + ")(THREE,g,W,D,y,slab);",
    )
    .replace(
      "grp.add(box);",
      "box.material.colorWrite=false;box.material.depthWrite=false;grp.add(box);",
    )
    .replace("g.add(lb);", "lb.visible=false;")
    .replace("var h = 2.3;", "var h = 5.5;")
    .replace(
      "color: COLOR.corridor, transparent: true, opacity: 0.055",
      "color: 0x338fff, transparent: true, opacity: 0.23",
    )
    .replace(
      "color: 0xFFFFFF, transparent: true, opacity: 0.14",
      "color: 0x8adeff, transparent: true, opacity: 0.85",
    )
    .replace(
      "0xe4a259,0x73ab7c,0xbe7260,0xaa856b,0x8cabc6,0xcdbb77",
      palette.map((x) => x.replace("#", "0x")).join(","),
    )
    .replace(
      "it._color.setHex(target);",
      "it._color.setHex(String(selectedId)===String(id)?0xffa331:target);",
    )
    .replace("selected: 0xFFFFFF", "selected: 0xff7415")
    .replace("route: 0x6FA8E6", "route: 0x27ffce")
    .replace("user: 0xD9564C", "user: 0xffb635")
    .replace(
      "routeGroup.add(tube);",
      `routeGroup.add(tube);
 const glowTube=new THREE.Mesh(new THREE.TubeGeometry(curve,Math.min(600,pts.length*12),.9,8,false),new THREE.MeshBasicMaterial({color:0x00faff,transparent:true,opacity:.25,depthWrite:false,blending:THREE.AdditiveBlending}))
 routeGroup.add(glowTube);`,
    )
    .replaceAll("rgba(12,12,15,0.78)", "rgba(3,20,56,0.94)")
    .replace(
      "c2.fill();\n      }",
      'c2.fill();c2.lineWidth=3;c2.strokeStyle="#66c6ff";c2.stroke();\n      }',
    )
    .replace("scale: 0.051", "scale: innerWidth<780?.083:.064")
    .replace("scale: 0.053", "scale: .061")
    .replace("label.position.set(0, h + 1.0", "label.position.set(0, h + 2.2")
    .replace(
      "if(m.cover &&",
      'if(m.cover && !m.cover.startsWith("/sample/") &&',
    )
    .replace("badge.position.set(0,h+4", "badge.position.set(0,h+6")
    .replaceAll(
      "innerWidth<600?240:168",
      "Math.max(134,154*container.clientHeight/Math.max(1,container.clientWidth))",
    )
    .replace(
      "ctrl.tRadius = 168;",
      "ctrl.tRadius=Math.max(134,154*container.clientHeight/Math.max(1,container.clientWidth));",
    )
    .replace(
      "resetCamera: function () {",
      "zoomBy: function(f){ctrl.tRadius=Math.max(30,Math.min(380,ctrl.tRadius*f));invalidate()},resetCamera: function () {",
    )
    .replace(
      /function statusFill\(m\) \{[\s\S]*?function statusStroke\(m\) \{[\s\S]*?\n      }/,
      `function statusFill(m){return (${JSON.stringify(palette)}[store.data.categories.indexOf(m.category)]||'#236cd7')+'88'}
function statusStroke(m){return '#6fcfff'}`,
    )
    .replace(
      "fitLabel('¥' + m.avgPrice + ' · ' + m.category",
      "fitLabel(m.areaCode||m.category",
    )
    .replace(
      'fill="#0B0B0E" stroke="rgba(255,255,255,.32)"',
      'fill="#091e49" stroke="#4dcfff"',
    )
    .replace(
      'stroke="#1890FF" stroke-width="0.55"',
      'stroke="#36ffdf" stroke-width="0.72"',
    );
};
