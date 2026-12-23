const u = require("./util");
const warn = (title) => wx.showToast({ title, icon: "none" });
function api(path, data) {
  return new Promise((resolve, reject) =>
    wx.request({
      url:
        u.API_BASE +
        "/api/" +
        (path.startsWith("auth/") ? path : "market/" + path),
      method: data ? "POST" : "GET",
      data,
      header: u.getAuthHeader(),
      success: (r) => {
        if (r.statusCode < 300) return resolve(r.data);
        if (r.statusCode === 401) u.clearAuth();
        reject(Error(r.data.error || "请求失败"));
      },
      fail: () => reject(Error("无法连接市场服务")),
    }),
  ).catch((e) => {
    warn(e.message);
    throw e;
  });
}
function preview(e) {
  const urls = e.currentTarget.dataset.urls.map(u.toImageUrl);
  wx.previewImage({ urls, current: urls[0] });
}
function photo(m) {
  return {
    ...m,
    front: u.toImageUrl(m.cover),
    room: u.toImageUrl(m.inside),
    products: m.products.map((p) => ({
      ...p,
      pic: u.toImageUrl(p.imageUrl),
      photos: [p.imageUrl, ...(p.images || [])],
    })),
  };
}
function origin() {
  return wx.getStorageSync("origin") || "entrance_1_7000";
}
function map(e) {
  const { id, kind, plan } = e.currentTarget.dataset;
  wx.navigateTo({
    url:
      "/pages/map?from=" +
      encodeURIComponent(origin()) +
      (id ? "&id=" + id + "&kind=" + kind + "&plan=" + (plan || 0) : ""),
  });
}
async function scan() {
  const result = await new Promise((resolve, reject) =>
    wx.scanCode({ success: (r) => resolve(r.result), fail: reject }),
  );
  const n = await api("qr?code=" + encodeURIComponent(result));
  wx.setStorageSync("origin", n.code);
}
function choose(e) {
  wx.setStorageSync("origin", this.data.nodes[e.detail.value].code);
  this.onShow();
}
module.exports = { api, warn, preview, photo, origin, map, scan, choose };
