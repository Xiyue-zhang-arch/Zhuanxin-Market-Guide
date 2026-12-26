const u = require("./util");
const warn = (title) => wx.showToast({ title, icon: "none" });
function api(path, data) {
  if (u.API_BASE === require('./lan') && (data || !/^(catalog|plan|shop\/\d+|qr)(\?|$)/.test(path)))
    return Promise.reject(Error('局域网预览仅开放游客查询'))
  if (u.offline) return Promise.resolve().then(()=>require("./demo").read(path));
  return new Promise((resolve, reject) =>
    wx.request({
      url:
        u.API_BASE +
        "/api/" +
        (path.startsWith("auth/") ? path : "market/" + path),
      ...(u.API_BASE === require("./lan") ? {timeout:8000,enableHttp2:false,enableQuic:false,enableCache:false} : {}),
      method: data ? "POST" : "GET",
      data,
      header: u.API_BASE === require("./lan") ? {'X-Guide-Client':'wx-preview-v2'} : u.getAuthHeader(),
      success: (r) => {
        if (r.statusCode >= 200 && r.statusCode < 300) {
          if (path.startsWith('catalog') && !['shops','nodes','facilities','categories'].every(k=>Array.isArray(r.data?.[k])))
            return reject(Error('目录响应格式异常'))
          return resolve(r.data)
        }
        if (r.statusCode === 401) u.clearAuth();
        reject(Error("HTTP "+r.statusCode+" "+(r.data?.error || "请求失败")));
      },
      fail: err => {
        const code=err?.errno ?? err?.errCode
        reject(Error((err?.errMsg || "无法连接市场服务")+(code!=null?' ('+code+')':'')))
      },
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
const art = u.art;
function productPic(p) {
  if (!p.imageUrl?.startsWith("/sample/")) return u.toImageUrl(p.imageUrl);
  const key = {
    鲜花饼: "06",
    野生菌: "01",
    牛肝菌: "01",
    米线: "07",
    饵块: "08",
  }[p.productName];
  return key ? art + key + ".png" : "";
}
function photo(m) {
  const products = m.products.map((p) => {
    const pic = productPic(p);
    return { ...p, pic, photos: [pic, ...(p.images || [])].filter(Boolean) };
  });
  return {
    ...m,
    sample: !m.cover || m.cover.startsWith("/sample/"),
    poster: products.find((p) => p.pic)?.pic || art + "13.png",
    front: u.toImageUrl(m.cover),
    room: u.toImageUrl(m.inside),
    products,
  };
}
function origin() {
  return wx.getStorageSync("origin") || "entrance_1_7000";
}
function navigate(url) {
  wx.navigateTo({url,fail:err=>wx.showModal({
    title:'页面打开失败',content:err.errMsg||'请返回首页后重试',showCancel:false
  })})
}
function map(e) {
  const { id, kind, plan } = e.currentTarget.dataset;
  navigate(
      "/pages/map?from=" +
      encodeURIComponent(origin()) +
      (id ? "&id=" + id + "&kind=" + kind + "&plan=" + (plan || 0) : ""),
  );
}
async function scan() {
  if (u.offline) return warn("离线预览请手选起点");
  const result = await new Promise((resolve, reject) =>
    wx.scanCode({ success: (r) => resolve(r.result), fail: reject }),
  );
  const n = await api("qr?code=" + encodeURIComponent(result));
  wx.setStorageSync("origin", n.code);
}
function choose(e) {
  wx.setStorageSync("origin", this.data.nodes[e.detail.value].code);
  return this.onShow();
}
module.exports = {
  navigate,
  productPic,
  api,
  warn,
  preview,
  photo,
  origin,
  map,
  scan,
  choose,
};
