const u = require("../utils/util"),
  { api, warn } = require("../utils/api"),
  cents = require("../utils/price");
Page({
  data: {
    art: require("../utils/util").art,
    offline: u.offline || u.API_BASE===require("../utils/lan"),
    base: u.API_BASE,
    user: "",
    pass: "",
    contact: "",
    shops: [],
    edit: null,
    idx: 0,
    logged: false,
    settings: false,
  },
  async onShow() {
    const logged = !this.data.offline && !!u.getAuthToken();
    this.setData({ logged });
    if (!logged) return;
    try {
      const { claim, shop } = await api("me");
      const { shops, categories } = await api("catalog");
      this.setData({
        claim: claim || null,
        m: shop
          ? {
              ...shop,
              products: shop.products.map((p) => ({
                ...p,
                thumb: require("../utils/api").productPic(p),
              })),
              displayCover: shop.cover?.startsWith("/sample/")
                ? this.data.art + "13.png"
                : u.toImageUrl(shop.cover),
            }
          : null,
        categories,
        shops: shops.map((s) => ({
          id: s.id,
          name: s.areaCode + " " + s.name,
        })),
      });
    } catch (e) {
      if (!u.getAuthToken()) this.logout();
    }
  },
  comments(){const m=this.data.m;require('../utils/api').navigate('/pages/comments?id='+m.id+'&name='+encodeURIComponent(m.name))},
  showProducts() {
    this.setData({ settings: false });
  },
  showSettings() {
    this.setData({ settings: true });
  },
  input(e) {
    this.setData({ [e.currentTarget.dataset.key]: e.detail.value });
  },
  async login(e) {
    const account = {
      username: this.data.user.trim(),
      password: this.data.pass,
    };
    if (e.currentTarget.dataset.register) await api("register", account);
    const a = await api("auth/login", account);
    u.saveAuth(a.token, a.user);
    this.setData({ pass: "" });
    await this.onShow();
  },
  logout() {
    if (u.getAuthToken()) api("auth/logout", {});
    u.clearAuth();
    this.setData({
      logged: false,
      settings: false,
      m: null,
      edit: null,
      claim: null,
      contact: "",
      pass: "",
    });
  },
  async apply() {
    await api("apply", {
      shop: this.data.shops[this.data.idx].id,
      contact: this.data.contact,
    });
    await this.onShow();
  },
  async profile() {
    const { name, desc, openTime, closeTime, open, cover, inside } =
      this.data.m;
    await api("profile", {
      name,
      desc,
      openTime,
      closeTime,
      open,
      cover,
      inside,
    });
    warn("已保存店铺");
  },
  async upload(e) {
    const key = e.currentTarget.dataset.key;
    const result = await u.chooseAndUploadImage();
    if (result.error) return warn(result.error);
    if (!result.url) return;
    if (key === "m.cover")
      this.setData({ "m.displayCover": u.toImageUrl(result.url) });
    if (key === "edit.imageUrl")
      this.setData({ editPic: u.toImageUrl(result.url) });
    if (key === "extra")
      this.setData({
        "edit.images": (this.data.edit.images || []).concat(result.url),
      });
    else this.setData({ [key]: result.url });
  },
  edit(e) {
    const product = this.data.m.products.find(
      (p) => p.id === e.currentTarget.dataset.id,
    );
    this.setData({
      editPic: product ? require("../utils/api").productPic(product) : "",
      edit: product
        ? { ...product, price: String(product.price) }
        : { unit: "份", price: "", category: this.data.m.category, images: [] },
    });
    wx.pageScrollTo({ scrollTop: 0 });
  },
  cancel() {
    this.setData({ edit: null });
  },
  category(e) {
    this.setData({ "edit.category": this.data.categories[e.detail.value] });
  },
  async publish() {
    const { thumb, ...p } = this.data.edit,
      fen = cents(p.price);
    if (!fen) return warn("请输入正数，最多两位小数");
    await api("product", { ...p, price: fen / 100 });
    this.cancel();
    await this.onShow();
    warn("商品已保存");
  },
  async toggle(e) {
    const { id, key } = e.currentTarget.dataset;
    const product = this.data.m.products.find((p) => p.id === id);
    await api("product", { id, [key]: !product[key] });
    await this.onShow();
  },
});
