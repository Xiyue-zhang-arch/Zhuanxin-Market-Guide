const fs = require("fs");
module.exports = function () {
  return fs
    .readFileSync(require("path").join(__dirname, "../index.html"), "utf8")
    .replace(
      "var TOKEN_KEY =",
      "var TOKEN_KEY = location.pathname==='/guide'?'zx-visitor':",
    )
    .replace(
      "function judgeStatus(m) {",
      "function judgeStatus(m) { if(typeof m.open==='boolean')return m.open?'open':'closed';",
    )
    .replace("grid.visible = !soloMode;", "grid.visible = false;")
    .replace(
      "var acc = type === 'qrcode' ? '±1 米' : '±5-10 米';",
      "var acc='模拟位置';",
    )
    .replace("scene.add(grid);", "grid.visible=false;scene.add(grid);")
    .replaceAll("adius: 168", "adius: innerWidth<600?240:168")
    .replaceAll("0x08080B", "0xddebe0")
    .replace(
      "color: COLOR.slab, transparent: true, opacity: 0.045",
      "color: 0xfff4da, transparent: true, opacity: 0.75",
    )
    .replaceAll("gt广场", "篆新市场 · 模拟区")
    .replace(
      /function qrScan\(\) \{[\s\S]*?function useDefault/,
      `async function qrScan(){
const code=prompt('请填入二维码内容，例如 ZX:entrance_1_7000')
if(!code)return
const r=await fetch('/api/market/qr?code='+encodeURIComponent(code)).then(r=>r.json())
if(!r.code)return toast('无效位置码','warn')
store.locateAt(r.floorNo,r.x,r.z,'qrcode');store.state.userPos.nodeCode=r.code
}
function useDefault`,
    )
    .replace(
      "if (!Auth.getToken()) showGate();",
      `if(location.pathname==='/guide') Auth.restore().then(u=>{if(u&&Auth.resume(u))hideGate();else Auth.login('guest','Guest@2026',false).then(r=>r.ok?hideGate():showGate())}); else if (!Auth.getToken()) showGate();`,
    )
    .replace(
      "var target = statusColor(st);",
      "var target = [0xe4a259,0x73ab7c,0xbe7260,0xaa856b,0x8cabc6,0xcdbb77][data.categories.indexOf(it.merchant.category)] || statusColor(st);",
    )
    .replace(
      "grp.add(box);",
      `grp.add(box);
if(m.cover && /^\\/(uploads|sample)\\//.test(m.cover)){
const badge=new THREE.Sprite(new THREE.SpriteMaterial({map:new THREE.TextureLoader().load(m.cover,invalidate)}))
badge.position.set(0,h+4,0);badge.scale.set(5,3,1);grp.add(badge)
}`,
    )
    .replace(
      "el.style.touchAction = 'none';",
      `el.style.touchAction = 'none';
let span=0
el.addEventListener('touchmove',e=>{
if(e.touches.length!==2){span=0;return}
drag=null
const [a,b]=e.touches,l=Math.hypot(a.clientX-b.clientX,a.clientY-b.clientY)
if(span&&l)ctrl.tRadius=Math.max(12,Math.min(320,ctrl.tRadius*span/l))
span=l;invalidate()
},{passive:true})
el.addEventListener('touchend',()=>span=0)`,
    )
    .replace("</head>", '<link rel="stylesheet" href="/zx/mobile.css"></head>')
    .replace(
      /<\/html>\s*$/,
      '<script src="/zx/admin.js"></script><script src="/zx/guide.js"></script></html>',
    );
};
