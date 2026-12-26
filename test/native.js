// 仅模拟 wx 桥，页面调用真实 HTTP 服务
const assert = require("node:assert/strict");
module.exports = async function (base) {
  const storage = new Map();
  global.wx = {
    getStorageSync: (k) => storage.get(k),
    setStorageSync: (k, v) => storage.set(k, v),
    removeStorageSync: (k) => storage.delete(k),
    showToast: () => {},
    pageScrollTo: () => {},
    request: async (o) => {
      const r = await fetch(o.url.replace("http://127.0.0.1:38620", base), {
        method: o.method,
        headers: { ...o.header, "Content-Type": "application/json" },
        body: JSON.stringify(o.data),
      });
      o.success({ statusCode: r.status, data: await r.json() });
    },
    scanCode: (o) => o.success({ result: "ZX:entrance_1_7001" }),
    chooseMedia: (o) =>
      o.success({ tempFiles: [{ tempFilePath: "img.png", size: 2048 }] }),
    uploadFile: async (o) => {
      const data = new FormData();
      data.append(
        o.name,
        await (await fetch(base + "/sample/5000.png")).blob(),
        "img.png",
      );
      const r = await fetch(base + "/api/uploads/image", {
        method: "POST",
        headers: o.header,
        body: data,
      });
      o.success({ statusCode: r.status, data: await r.text() });
    },
  };
  function load(name) {
    let page;
    global.Page = (p) => (page = p);
    require("../miniprogram/pages/" + name);
    page.data = page.data || {};
    page.setData = (obj) => {
      for (const [key, v] of Object.entries(obj)) {
        const keys = key.split("."),
          last = keys.pop();
        keys.reduce((a, b) => a[b], page.data)[last] = v;
      }
    };
    return page;
  }
  const home = load("home"),
    shop = load("shop"),
    m = load("merchant");
  home.data.q = "鲜花饼";
  await home.refresh();
  assert.equal(home.data.shops.length, 4);
  shop.onLoad({ id: "1000" });
  await shop.onShow();
  shop.save();
  assert(storage.get("favorites").includes(1000));
  await shop.scan();
  assert.equal(storage.get("origin"), "entrance_1_7001");
  const evt = (dataset) => ({ currentTarget: { dataset } });
  m.setData({ user: "shop1000", pass: "Example2026!" });
  await m.login(evt({}));
  await m.onShow();
  assert.equal(m.data.m.id, 1000);
  m.edit(evt({}));
  m.setData({ "edit.productName": "原生页试卖", "edit.price": "11.25" });
  await m.upload(evt({ key: "edit.imageUrl" }));
  assert(m.data.edit.imageUrl.startsWith("/uploads/"));
  await m.publish();
  home.data.q = "原生页试卖";
  await home.refresh();
  assert.equal(home.data.shops[0].products[0].price, 11.25);
  const map = load("map");
  await map.onLoad({
    from: "entrance_1_7000",
    kind: "merchant",
    id: "1000",
    plan: "1",
  });
  assert.equal(map.data.distance, 42);
  assert.equal(
    map.data.steps.reduce((a, b) => a + b.distance, 0),
    42,
  );
  assert(map.routePoints.length > 1 && map.shops.length === 20);
  console.log("native page logic with simulated wx bridge OK");
};
