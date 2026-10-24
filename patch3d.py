"""把三维场景（Three.js 段）从浅色改为暗夜同层配色。可重复执行。"""
from pathlib import Path

p = Path(__file__).parent / "index.html"
html = p.read_text(encoding="utf-8")

# 只处理三维可视化这一段（script 起止明确）
start = html.find("三维可视化：Three.js 立体框架图")
assert start > 0, "找不到三维脚本"
s_start = html.rfind("<script", 0, start)
s_end = html.find("</script>", start)
seg = html[s_start:s_end]
orig = seg

pairs = [
    # ---- 语义色：降饱和的「暗房指示灯」
    ("open: 0x52C41A,", "open: 0x6E8F62,"),
    ("closing: 0xFAAD14,", "closing: 0xB08447,"),
    ("closed: 0xBFBFBF,", "closed: 0x4A4F57,"),
    ("unknown: 0x8C8C8C,", "unknown: 0x3A3F46,"),
    ("selected: 0x1F4E79,", "selected: 0xFFFFFF,"),
    ("route: 0x1890FF,", "route: 0x6FA8E6,"),
    ("user: 0xFF4D4F,", "user: 0xD9564C,"),
    ("slab: 0xDCE6F2,", "slab: 0xFFFFFF,"),
    ("line: 0x1F4E79,", "line: 0xFFFFFF,"),
    ("corridor: 0xF2F6FB", "corridor: 0xFFFFFF"),
    # ---- 背景与雾
    ("var BG = [247, 249, 252];", "var BG = [8, 8, 11];"),
    ("renderer.setClearColor(0xF7F9FC, 1);", "renderer.setClearColor(0x08080B, 1);"),
    ("scene.background = new THREE.Color(0xF7F9FC);", "scene.background = new THREE.Color(0x08080B);"),
    ("scene.fog = new THREE.Fog(0xF7F9FC, 220, 420);", "scene.fog = new THREE.Fog(0x08080B, 210, 470);"),
    # ---- 灯光：一束主光 + 一点冷补光，其余交给暗部
    ("scene.add(new THREE.AmbientLight(0xffffff, 0.78));", "scene.add(new THREE.AmbientLight(0xdfe6f2, 0.5));"),
    ("var dir = new THREE.DirectionalLight(0xffffff, 0.55);", "var dir = new THREE.DirectionalLight(0xffffff, 1.05);"),
    ("var dir2 = new THREE.DirectionalLight(0xbfd4ea, 0.28);", "var dir2 = new THREE.DirectionalLight(0x9FB6D6, 0.42);"),
    ("var grid = new THREE.GridHelper(240, 24, 0xD6DFEA, 0xE7EDF5);", "var grid = new THREE.GridHelper(240, 24, 0x2A2F37, 0x191C21);"),
    # ---- 楼板：几乎透明的白色玻璃片，只留框线
    ("color: COLOR.slab, transparent: true, opacity: 0.26,", "color: COLOR.slab, transparent: true, opacity: 0.045,"),
    ("new THREE.LineBasicMaterial({ color: COLOR.line, transparent: true, opacity: 0.55 })",
     "new THREE.LineBasicMaterial({ color: COLOR.line, transparent: true, opacity: 0.30 })"),
    ("var postMat = new THREE.LineBasicMaterial({ color: COLOR.line, transparent: true, opacity: 0.35 });",
     "var postMat = new THREE.LineBasicMaterial({ color: COLOR.line, transparent: true, opacity: 0.16 });"),
    # ---- 走廊：一层薄薄的高光地面
    ("var mat = new THREE.MeshBasicMaterial({ color: COLOR.corridor, transparent: true, opacity: 0.85 });",
     "var mat = new THREE.MeshBasicMaterial({ color: COLOR.corridor, transparent: true, opacity: 0.055 });"),
    # ---- 店铺描边：白色细线，像玻璃盒子
    ("new THREE.LineBasicMaterial({ color: 0x2B3E56, transparent: true, opacity: 0.22 })",
     "new THREE.LineBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.14 })"),
    ("var doorMat = new THREE.MeshBasicMaterial({ color: 0x1F4E79, transparent: true, opacity: 0.55 });",
     "var doorMat = new THREE.MeshBasicMaterial({ color: 0xFFFFFF, transparent: true, opacity: 0.38 });"),
    # ---- 标签：深底白字（原来是白底深字）
    ("{ bg: 'rgba(255,255,255,0.9)', color: '#23324D', scale: 0.051 }",
     "{ bg: 'rgba(12,12,15,0.78)', color: '#EDEDEF', scale: 0.051 }"),
    ("{ bg: 'rgba(255,255,255,0.9)', color: '#33445C', scale: 0.053 }",
     "{ bg: 'rgba(12,12,15,0.78)', color: '#EDEDEF', scale: 0.053 }"),
    ("{ bg: 'rgba(31,78,121,0.92)', color: '#FFFFFF', scale: 0.088 }",
     "{ bg: 'rgba(242,242,243,0.92)', color: '#0A0A0C', scale: 0.088 }"),
    ("{ bg: 'rgba(255,77,79,0.92)', color: '#fff', scale: 0.058 }",
     "{ bg: 'rgba(217,86,76,0.92)', color: '#fff', scale: 0.058 }"),
    ("c2.fillStyle = opts2.color || '#1F4E79';", "c2.fillStyle = opts2.color || '#F2F2F3';"),
    # ---- 设施
    ("elevator: { color: 0xF2A33C, h: 2.6 },", "elevator: { color: 0xB98A52, h: 2.6 },"),
    ("escalator: { color: 0x2EA8A0, h: 1.6 },", "escalator: { color: 0x4E8E8A, h: 1.6 },"),
    ("wc: { color: 0x7A8DFF, h: 1.2 },", "wc: { color: 0x7C86B8, h: 1.2 },"),
    ("service: { color: 0x9B5DE5, h: 1.2 },", "service: { color: 0x8A6FA8, h: 1.2 },"),
    ("entrance: { color: 0x4CAF7D, h: 1.0 }", "entrance: { color: 0x57876D, h: 1.0 }"),
    ("water: { color: 0x3FA7FF, h: 1.0 },", "water: { color: 0x5C8FBF, h: 1.0 },"),
    ("charging: { color: 0xFFB020, h: 1.0 },", "charging: { color: 0xBE8F45, h: 1.0 },"),
    ("rest: { color: 0x36C2A6, h: 1.0 },", "rest: { color: 0x4E9A8C, h: 1.0 },"),
    ("atm: { color: 0x7C6CFF, h: 1.0 }", "atm: { color: 0x7B79B5, h: 1.0 }"),
    # ---- 路径 / 轨迹
    ("new THREE.MeshBasicMaterial({ color: t === 0 ? 0x52C41A : 0xFF4D4F })",
     "new THREE.MeshBasicMaterial({ color: t === 0 ? 0x6FBF8B : 0xD9564C })"),
    ("new THREE.MeshStandardMaterial({ color: 0x7A8DFF, emissive: 0x7A8DFF, emissiveIntensity: 0.45 })",
     "new THREE.MeshStandardMaterial({ color: 0x8E9BC4, emissive: 0x8E9BC4, emissiveIntensity: 0.45 })"),
    ("new THREE.LineBasicMaterial({ color: 0x7A8DFF, transparent: true, opacity: 0.9 })",
     "new THREE.LineBasicMaterial({ color: 0x8E9BC4, transparent: true, opacity: 0.75 })"),
]

changed = 0
for a, b in pairs:
    if a in seg:
        seg = seg.replace(a, b)
        changed += 1

# 设施自发光在深色背景下要收一点，避免荧光
seg = seg.replace("emissiveIntensity: 0.22 })", "emissiveIntensity: 0.35 })")

html = html[:s_start] + seg + html[s_end:]
p.write_text(html, encoding="utf-8")
print("3d patched:", changed, "rules; seg changed:", seg != orig)
