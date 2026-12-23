const { API_BASE } = require("../utils/util");
const { api } = require("../utils/api");
function steps(points) {
  const list = [];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1],
      b = points[i],
      x = b.x - a.x,
      z = b.z - a.z;
    if (!x && !z) continue;
    const direction =
      (z > 0 ? "北" : z < 0 ? "南" : "") + (x > 0 ? "东" : x < 0 ? "西" : "");
    const last = list[list.length - 1];
    if (last && last.direction === direction) last.distance += Math.hypot(x, z);
    else list.push({ direction, distance: Math.hypot(x, z) });
  }
  return list.map((s) => ({
    ...s,
    distance: Math.round(s.distance * 10) / 10,
  }));
}
Page({
  data: { art: API_BASE + "/zx/produce/", src: "", error: "", steps: [] },
  async onLoad(q) {
    this.url =
      API_BASE +
      "/guide?" +
      Object.keys(q)
        .map((k) => encodeURIComponent(k) + "=" + encodeURIComponent(q[k]))
        .join("&");
    if (q.plan !== "1") return this.open();
    try {
      const r = await api("catalog?from=" + encodeURIComponent(q.from));
      const facility = q.kind === "facility";
      const target = (facility ? r.facilities : r.shops).find(
        (m) => m.id === Number(q.id),
      );
      if (!target || target.distance === null) throw Error("没有可通行路线");
      const end = facility ? target.nodeCode : target.node;
      const start = r.nodes.find((n) => n.code === q.from);
      this.setData({ name: target.name, start: start.name });
      if (end === q.from) return this.setData({ error: "已在目的地附近" });
      const route = await api(
        "plan?from=" +
          encodeURIComponent(q.from) +
          "&to=" +
          encodeURIComponent(end),
      );
      this.setData({
        distance: route.distance,
        steps: steps(route.segments[0].points),
      });
    } catch (e) {
      this.setData({ error: e.message });
    }
  },
  open() {
    this.setData({ src: this.url });
  },
  failed() {
    this.setData({
      src: "",
      mapError: "无法载入三维地图，请检查网络和业务域名。",
    });
  },
});
