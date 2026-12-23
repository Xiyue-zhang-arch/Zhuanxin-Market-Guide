const {
  api,
  photo,
  preview,
  map,
  origin,
  choose,
  scan,
} = require("../utils/api");
Page({
  data: {
    art: require("../utils/util").API_BASE + "/zx/produce/",
    q: "",
    category: "",
    mode: "逛摊位",
    modes: ["逛摊位", "公共设施", "我的收藏", "店内实景"],
    shops: [],
    nodes: [],
  },
  onShow() {
    this.refresh();
  },
  async refresh(submit = false) {
    const seq = (this.seq = (this.seq || 0) + 1);
    const { q, category, mode } = this.data;
    const r = await api(
      "catalog?from=" +
        encodeURIComponent(origin()) +
        "&q=" +
        encodeURIComponent(q) +
        "&category=" +
        encodeURIComponent(category) +
        "&submit=" +
        (submit ? 1 : 0) +
        "&facility=" +
        (mode === "公共设施" ? 1 : 0),
    );
    if (seq !== this.seq) return;
    const fav = wx.getStorageSync("favorites") || [];
    const shops = r.shops
      .filter((m) =>
        mode === "我的收藏"
          ? fav.includes(m.id)
          : mode === "店内实景"
            ? m.inside
            : true,
      )
      .map(photo)
      .map((m) => {
        const exact = m.products.filter((p) => p.productName.includes(q));
        return {
          ...m,
          showcase: category
            ? m.products
            : q && exact.length
              ? exact
              : m.products.slice(0, 1),
        };
      });
    this.setData({
      ...r,
      shops,
      facilities: r.facilities.filter((f) => f.name.includes(q)),
      position: r.nodes.find((n) => n.code === r.from).name,
    });
  },
  search(e) {
    this.setData({ q: e.detail.value || "" });
    clearTimeout(this.timer);
    if (e.type === "submit") this.refresh(true);
    else this.timer = setTimeout(() => this.refresh(), 250);
  },
  tab(e) {
    this.setData({ mode: e.currentTarget.dataset.mode, q: "", category: "" });
    this.refresh();
  },
  category(e) {
    const v = e.currentTarget.dataset.v;
    this.setData({ category: v === this.data.category ? "" : v });
    this.refresh();
  },
  detail(e) {
    wx.navigateTo({ url: "/pages/shop?id=" + e.currentTarget.dataset.id });
  },
  merchant() {
    wx.navigateTo({ url: "/pages/merchant" });
  },
  async scan() {
    await scan();
    await this.refresh();
  },
  choose,
  map,
  preview,
});
