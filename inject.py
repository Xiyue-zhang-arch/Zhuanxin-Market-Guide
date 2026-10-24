"""把 theme.css + chartdark.js 注入 index.html（可重复执行，幂等）
注意：文件里的 echarts 压缩代码含字符串 '</body>'，必须用最后一个 </body> 定位。
建议先由底板重建：cp data/base.html index.html
"""
from pathlib import Path

root = Path(__file__).parent
html = (root / "index.html").read_text(encoding="utf-8")
css = (root / "theme.css").read_text(encoding="utf-8")
js = (root / "chartdark.js").read_text(encoding="utf-8")

START = "<!-- V6-THEME-START -->"
END = "<!-- V6-THEME-END -->"
block = f"{START}\n<style>\n{css}\n</style>\n<script>\n{js}\n</script>\n{END}\n"

if START in html and END in html:
    pre = html.split(START)[0]
    post = html.split(END, 1)[1]
    html = pre + post

idx = html.rfind("</body>")
assert idx > 0, "找不到 </body>"
html = html[:idx] + block + html[idx:]

# favicon 换成黑底白字，与登录门一致
html = html.replace("fill='%231F4E79'", "fill='%23050507'")

(root / "index.html").write_text(html, encoding="utf-8")
print("injected css", len(css), "js", len(js), "html", len(html))
