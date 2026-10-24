"""等距视图 / 二维平面图：把高饱和色块改成「半透明玻璃 + 细描边」。可重复执行。"""
from pathlib import Path

p = Path(__file__).parent / "index.html"
html = p.read_text(encoding="utf-8")

pairs = [
    # 等距三维 / 平面图：填充极淡，靠描边读形状
    ("return { open: '#E3F5DC', closing: '#FFF3D6', closed: '#EFEFEF', rest: '#EFEFEF', unknown: '#EFEFEF' }[st];",
     "return { open: 'rgba(78,143,99,0.30)', closing: 'rgba(176,132,71,0.30)', closed: 'rgba(255,255,255,0.07)', rest: 'rgba(255,255,255,0.07)', unknown: 'rgba(255,255,255,0.07)' }[st];"),
    ("return { open: '#52C41A', closing: '#FAAD14', closed: '#BFBFBF', rest: '#BFBFBF', unknown: '#BFBFBF' }[st];",
     "return { open: 'rgba(150,183,138,0.85)', closing: 'rgba(214,170,105,0.85)', closed: 'rgba(255,255,255,0.22)', rest: 'rgba(255,255,255,0.22)', unknown: 'rgba(255,255,255,0.22)' }[st];"),
    ("return { open: '#52C41A', closing: '#FAAD14', closed: '#BFBFBF', rest: '#BFBFBF', unknown: '#8C8C8C' }[st] || '#8C8C8C';",
     "return { open: '#96B78A', closing: '#D6AA69', closed: '#3A3F47', rest: '#343941', unknown: '#2E333A' }[st] || '#2E333A';"),
    # 状态元信息（列表小胶囊）
    ("open: { text: '营业中', cls: 'st-open', color: '#52C41A' },",
     "open: { text: '营业中', cls: 'st-open', color: '#6FBF8B' },"),
    ("closing: { text: '即将打烊', cls: 'st-closing', color: '#FAAD14' },",
     "closing: { text: '即将打烊', cls: 'st-closing', color: '#D6AA69' },"),
    ("closed: { text: '已打烊', cls: 'st-closed', color: '#BFBFBF' },",
     "closed: { text: '已打烊', cls: 'st-closed', color: 'rgba(255,255,255,.35)' },"),
    ("rest: { text: '休息中', cls: 'st-closed', color: '#BFBFBF' },",
     "rest: { text: '休息中', cls: 'st-closed', color: 'rgba(255,255,255,.35)' },"),
    ("unknown: { text: '状态未知', cls: 'st-unknown', color: '#8C8C8C' }",
     "unknown: { text: '状态未知', cls: 'st-unknown', color: 'rgba(255,255,255,.28)' }"),
    # 图例色点
    ('<i class="lg" style="background:#52C41A"></i>营业中',
     '<i class="lg" style="background:#6FBF8B"></i>营业中'),
    ('<i class="lg" style="background:#FAAD14"></i>即将打烊',
     '<i class="lg" style="background:#D6AA69"></i>即将打烊'),
    ('<i class="lg" style="background:#BFBFBF"></i>已打烊',
     '<i class="lg" style="background:rgba(255,255,255,.35)"></i>已打烊'),
    ('<i class="lg" style="background:#1890FF"></i>',
     '<i class="lg" style="background:#74A9E0"></i>'),
    # 产品底色（列表缩略图占位）
    ("var PRODUCT_BG = { '主食': '#FFF3E0', '饮品': '#E8F5E9', '甜点': '#FCE4EC', '小吃': '#FFF8E1', '其他': '#EEF5FB' };",
     "var PRODUCT_BG = { '主食': 'rgba(255,255,255,.06)', '饮品': 'rgba(255,255,255,.06)', '甜点': 'rgba(255,255,255,.06)', '小吃': 'rgba(255,255,255,.06)', '其他': 'rgba(255,255,255,.06)' };"),

    # 深色底上压缩体块的明暗差，否则侧面糊成黑块
    ("cTop: shade(base, 1), cRight: shade(base, 0.78), cFront: shade(base, 0.58),",
     "cTop: shade(base, 1), cRight: shade(base, 0.92), cFront: shade(base, 0.82),"),
    ("return { open: 'rgba(78,143,99,0.30)'", "return { open: 'rgba(126,163,116,0.26)'"),

    # ---- 等距视图：楼板与文字
    ('<polygon :points="f.slab" fill="#F4F7FB" stroke="#1F4E79" stroke-width="0.7" :stroke-opacity="isDim(f.no)?0.35:0.6"/>',
     '<polygon :points="f.slab" fill="rgba(255,255,255,.05)" stroke="rgba(255,255,255,.30)" stroke-width="0.7" :stroke-opacity="isDim(f.no)?0.22:0.5"/>'),
    ('<text :x="f.label[0]" :y="f.label[1]" font-size="15" fill="#1F4E79" opacity="0.8">',
     '<text :x="f.label[0]" :y="f.label[1]" font-size="15" fill="rgba(255,255,255,.55)" opacity="0.9">'),
    ('<polygon :points="b.top" :fill="b.cTop" stroke="#2B3E56" stroke-opacity="0.2" stroke-width="0.4"/>',
     '<polygon :points="b.top" :fill="b.cTop" stroke="rgba(255,255,255,.22)" stroke-opacity="0.55" stroke-width="0.4"/>'),
    ('<circle :cx="d.x" :cy="d.y" r="8" fill="#FFFFFF" :stroke="d.color" stroke-width="1.5"/>',
     '<circle :cx="d.x" :cy="d.y" r="8" fill="rgba(10,10,12,.86)" :stroke="d.color" stroke-width="1.5"/>'),
    ('<circle v-for="d in fd.dots" :key="d.id" :cx="d.x" :cy="d.y" r="3.2" :fill="d.color" stroke="#fff" stroke-width="0.9"/>',
     '<circle v-for="d in fd.dots" :key="d.id" :cx="d.x" :cy="d.y" r="3.2" :fill="d.color" stroke="rgba(255,255,255,.75)" stroke-width="0.9"/>'),

    # 产品占位图：原为白→浅色渐变，深色界面上是一块白砖；改为深灰玻璃质感
    ('<stop offset="0" stop-color="#FFFFFF"/><stop offset="1" stop-color=\'" + bg + "\'/></linearGradient></defs>',
     '<stop offset="0" stop-color="#26262E"/><stop offset="1" stop-color="#131318"/></linearGradient></defs>'),
    ('<circle cx="160" cy="104" r="54" fill="#FFFFFF" opacity="0.92"/>',
     '<circle cx="160" cy="104" r="54" fill="#FFFFFF" opacity="0.10"/>'),
    ('fill="#1F4E79" font-family="Microsoft YaHei,sans-serif">\' + first + \'</text>',
     'fill="#E9EAEE" font-family="Microsoft YaHei,sans-serif">\' + first + \'</text>'),
    ('fill="#5A6B85" font-family="Microsoft YaHei,sans-serif">',
     'fill="#B9BAC1" font-family="Microsoft YaHei,sans-serif">'),
    ('fill="#9AA9BE" font-family="Microsoft YaHei,sans-serif">',
     'fill="#6E7078" font-family="Microsoft YaHei,sans-serif">'),

    # 表名用 config（不是 sys_config）
    ('存储于 config 表，支持动态调整', '存储于 config 表（JSON 值），支持动态调整'),

    # 发布接口：/api/simulation/publish
    ("request('/api/admin/publish', { method: 'POST', body: { params: sim.params } })",
     "request('/api/simulation/publish', { method: 'POST', body: { params: sim.params } })"),

    # V3 的 iOS 色板：图表第一次 setOption 就走这里，必须一起换掉
    ("var ios = ['#007AFF', '#5AC8FA', '#34C759', '#FF9500', '#FF3B30',\n                 '#5856D6', '#AF52DE', '#FF2D55', '#FFCC00'];",
     "var ios = ['#D5D8DE', '#8FA3BE', '#6F8FAF', '#6FBF8B', '#C48A72',\n                 '#9C86B8', '#7FA8A2', '#C9A87C', '#8E9BC4'];"),

    # ---- 平面图文字：深底上改白
    (':font-size="m._fs" fill="#23324D"', ':font-size="m._fs" fill="#EDEDEF"'),
    (':font-size="m._pfs" fill="#7A8CA6"', ':font-size="m._pfs" fill="rgba(255,255,255,.55)"'),
    ('font-size="1.28" fill="#8A6A3A"', 'font-size="1.28" fill="#C9A87C"'),
    ('font-size="1.28" fill="#5A6B85"', 'font-size="1.28" fill="rgba(255,255,255,.55)"'),
    ('font-size="1.6" fill="#FF4D4F"', 'font-size="1.6" fill="#E5675F"'),

    # ---- 二维平面图：建筑底、轴网、走廊
    ('<rect x="0" :y="vy(store.data.layout.depth)" :width="store.data.layout.width" :height="store.data.layout.depth" fill="#FFFFFF" stroke="#1F4E79" stroke-width="0.5"/>',
     '<rect x="0" :y="vy(store.data.layout.depth)" :width="store.data.layout.width" :height="store.data.layout.depth" fill="#0B0B0E" stroke="rgba(255,255,255,.32)" stroke-width="0.5"/>'),
    ('<path d="M4 0 L0 0 0 4" fill="none" stroke="#E9EFF6" stroke-width="0.15"/>',
     '<path d="M4 0 L0 0 0 4" fill="none" stroke="rgba(255,255,255,.09)" stroke-width="0.15"/>'),
    ('<g fill="#F2F6FB">', '<g fill="rgba(255,255,255,.055)">'),
    ('<text x="1.5" :y="vy(store.data.layout.depth)+3" font-size="1.7" fill="#B7C4D4">北 ↑</text>',
     '<text x="1.5" :y="vy(store.data.layout.depth)+3" font-size="1.7" fill="rgba(255,255,255,.38)">北 ↑</text>'),
    ('<feDropShadow dx="0" dy="0.3" stdDeviation="0.5" flood-color="#1F4E79" flood-opacity="0.18"/>',
     '<feDropShadow dx="0" dy="0.3" stdDeviation="0.5" flood-color="#000000" flood-opacity="0.55"/>'),

    # ---- 后台「楼层平面图」绘制画布：原为浅底 + 深蓝描边，深色界面里是一块白板
    ('fill="rgba(31,78,121,0.05)" stroke="#B7C7D8" stroke-width="0.25"',
     'fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.15)" stroke-width="0.25"'),
    ('fill="rgba(24,144,255,0.20)" stroke="#1890FF" stroke-width="0.5"',
     'fill="rgba(116,169,224,0.20)" stroke="#74A9E0" stroke-width="0.5"'),
    ('<rect x="0" y="0" :width="planLayout.width" :height="planLayout.depth" fill="none" stroke="#1F4E79" stroke-width="0.45" />',
     '<rect x="0" y="0" :width="planLayout.width" :height="planLayout.depth" fill="none" stroke="rgba(255,255,255,.26)" stroke-width="0.45" />'),
    ('<g stroke="#DCE7F1" stroke-width="0.15">',
     '<g stroke="rgba(255,255,255,.06)" stroke-width="0.15">'),
    ('font-size="1.8" fill="#5A6B85"', 'font-size="1.8" fill="rgba(255,255,255,.58)"'),
]


n = 0
for a, b in pairs:
    if a in html:
        html = html.replace(a, b)
        n += 1

# ---- 图表段：把品牌蓝/琥珀换成「白光带」，其余彩色一律收进灰阶
ca = html.find("var BRAND = '#1F4E79';")
cb = html.find("global.MallCharts =", ca) if ca > 0 else -1
if ca > 0 and cb > ca:
    seg = html[ca:cb]
    seg = seg.replace("#1890FF", "#DCE0E6").replace("rgba(24,144,255,", "rgba(255,255,255,")
    seg = seg.replace("#FAAD14", "#C9A87C").replace("#52C41A", "#7FB08F")
    seg = seg.replace("#1F4E79", "#D8DBE1").replace("#3D7FB6", "#9FB0C4")
    html = html[:ca] + seg + html[cb:]
    n += 1

# ---- 产品占位图：整段重写（原为白→浅色渐变，深色界面上是一块白砖）
a = html.find('function productImage')
b = html.find("return 'data:image/svg+xml", a)
if a > 0 and b > a:
    new_fn = '''function productImage(name, cat) {
    var first = String(name).replace(/[^\u4e00-\u9fa5A-Za-z0-9]/g, '').slice(0, 1) || '\u8350';
    var svg = '<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240">'
      + '<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">'
      + '<stop offset="0" stop-color="#26262E"/><stop offset="1" stop-color="#131318"/></linearGradient></defs>'
      + '<rect width="320" height="240" fill="url(#g)"/>'
      + '<circle cx="160" cy="104" r="54" fill="#FFFFFF" opacity="0.10"/>'
      + '<text x="160" y="120" font-size="46" text-anchor="middle" fill="#E9EAEE" font-family="Microsoft YaHei,sans-serif">' + first + '</text>'
      + '<text x="160" y="196" font-size="20" text-anchor="middle" fill="#B9BAC1" font-family="Microsoft YaHei,sans-serif">'
      + String(name).slice(0, 12) + '</text>'
      + '<text x="160" y="222" font-size="14" text-anchor="middle" fill="#6E7078" font-family="Microsoft YaHei,sans-serif">'
      + '\u793a\u610f\u56fe \u00b7 ' + cat + '</text></svg>';
    '''
    html = html[:a] + new_fn + html[b:]
    n += 1

p.write_text(html, encoding="utf-8")
print("views patched:", n)
