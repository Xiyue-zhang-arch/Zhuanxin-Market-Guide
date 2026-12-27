const assert = require("node:assert/strict");
const base = "http://127.0.0.1:" + process.env.PORT;
async function api(path, body, token = "", status = 200) {
  const form = body instanceof FormData;
  const r = await fetch(
    base + "/api/" + (path.includes("/") ? path : "market/" + path),
    {
      method: body ? "POST" : "GET",
      headers: {
        authorization: "Bearer " + token,
        ...(form ? {} : { "Content-Type": "application/json" }),
      },
      body: form ? body : JSON.stringify(body),
    },
  );
  const t = await r.text();
  assert.equal(r.status, status, path + " " + t.slice(0, 120));
  return JSON.parse(t);
}
async function test() {
  const {facilities} = await api("catalog?from=cross_1_24_42&facilityType=amenity");
  assert(facilities.every(f=>f.type==="amenity"));
  const near=facilities.find(f=>f.id===7004), far=facilities.find(f=>f.id===7006);
  const direct=f=>Math.hypot(f.x-24,f.z-42);
  assert(direct(near)<direct(far));
  assert.deepEqual([near.distance,far.distance],[30,26]);
  assert(facilities.indexOf(far)<facilities.indexOf(near));
  const list = await api("catalog");
  assert.equal(list.shops.length, 20);
  assert.equal(list.shops.flatMap((m) => m.products).length, 100);
  assert.equal((await api("catalog?q=鲜花饼")).shops.length, 4);
  assert.equal((await api("catalog?category=花香糕点")).shops.length, 4);
  assert.equal((await api("qr?code=ZX:entrance_1_7000")).code, list.from);
  await api("qr?code=bad", undefined, "", 400);
  for (const n of list.nodes)
    if (n.code !== list.from)
      assert((await api("plan?from=" + list.from + "&to=" + n.code)).ok);
  assert((await api("plan?from=shop_1000&to=shop_1008")).distance > 60);
  assert.equal(list.facilities.filter((f) => f.type === "wc")[0].id, 7002);
  assert.equal(
    (await api("catalog?from=entrance_1_7001")).facilities.filter(
      (f) => f.type === "wc",
    )[0].id,
    7009,
  );
  console.log("catalog, QR, connectivity, detour, nearest OK");
  const admin = (
    await api("auth/login", { username: "admin", password: "Admin@2026" })
  ).token;
  let users = [];
  for (const shop of [1000, 1001]) {
    const account = { username: "shop" + shop, password: "Example2026!" };
    await api("register", account);
    const { user, token } = await api("auth/login", account);
    await api("apply", { shop, contact: "模拟" }, token);
    await api("product", { id: 5000 }, token, 403);
    await api(
      "review",
      { shop, contact: "模拟", status: "approved", user_id: user.id },
      admin,
    );
    users.push(token);
  }
  const [a, b] = users;
  await api("profile", { name: "试验糕点", open: false }, a);
  assert.equal((await api("catalog?q=试验糕点")).shops[0].open, false);
  await api("profile", { merchantId: 1000, open: true }, b, 403);
  const form = new FormData();
  form.append(
    "image",
    await (await fetch(base + "/sample/5000.png")).blob(),
    "img.png",
  );
  const {
    data: { url },
  } = await api("uploads/image", form, a);
  assert.equal(
    (await fetch(base + url)).headers.get("content-type"),
    "image/jpeg",
  );
  const {
    data: { id },
  } = await api(
    "product",
    {
      productName: "玫瑰试验饼",
      unit: "个",
      category: "花香糕点",
      imageUrl: url,
      price: 9.9,
    },
    a,
    201,
  );
  await api("product", { id, price: 1 }, b, 403);
  assert.equal(
    (await api("catalog?q=玫瑰试验饼")).shops[0].products[0].price,
    9.9,
  );
  await api("product", { id, soldOut: true }, a);
  assert((await api("catalog?q=玫瑰试验饼")).shops[0].products[0].soldOut);
  await api("product", { id, hidden: true }, a);
  assert.equal((await api("catalog?q=玫瑰试验饼")).shops.length, 0);
  await require("./native")(base);
  await require("./feedback")({api,base,admin,a,b});
  assert.equal(
    (await fetch(base + "/api/market/code.png?node=shop_1000")).headers.get(
      "content-type",
    ),
    "image/png",
  );
  await api("review", undefined, a, 403);
  const info = await api("review", undefined, admin);
  const owner = info.claims.find((x) => x.shop === 1001);
  await api("review", { ...owner, status: "rejected" }, admin);
  await api("profile", { open: false }, b, 403);
  await api("category", { name: "水果" }, admin);
  await api(
    "facility",
    { name: "试验饮水处", type: "amenity", nodeCode: "cross_1_24_21" },
    admin,
  );
  const result = await api("catalog");
  assert(
    result.categories.includes("水果") &&
      result.facilities.some((f) => f.name === "试验饮水处"),
  );
  console.log("admin revoke, categories, facilities and QR PNG OK");
  console.log("claim, review, isolation, image, publication, stock OK");
}
async function browser() {
  const chrome = await require("playwright-core").chromium.launch({
    channel: "chrome",
    args: ["--enable-unsafe-swiftshader"],
  });
  try {
    const p = await chrome.newPage({
      viewport: { width: 390, height: 844 },
      isMobile: true,
      hasTouch: true,
    });
    p.on("pageerror", (e) => console.error(e.message.slice(0, 180)));
    p.on("console", (m) => {
      if (m.type() === "error") console.log(m.text().slice(0, 150));
    });
    await p.goto(base + "/guide?from=entrance_1_7000&id=1000&plan=1");
    await p.waitForTimeout(3200);
    console.log(
      await p.evaluate(() => [
        window.__mallStore?.state?.route?.distance,
        window.__mallStore?.state?.viewMode,
        document.body.innerText.slice(0, 160),
        document.querySelector("canvas")?.getBoundingClientRect().toJSON(),
      ]),
    );
    assert.equal(await p.locator("#zx-card .place strong").count(), 1);
    await p.screenshot({ path: "test/latest-mobile.png" });
    const route = () => p.evaluate(() => window.__mallStore.state.route.path);
    assert.equal(
      await p.evaluate(() => window.__mallStore.state.viewMode),
      "3d",
    );
    const before = await route();
    assert.equal(before.at(-1), "shop_1000");
    await p
      .getByText("二维平面图", { exact: true })
      .first()
      .click({ timeout: 3000 });
    assert.deepEqual(await route(), before);
    assert.equal(
      await p.evaluate(() => window.__mallStore.state.viewMode),
      "2d",
    );
    await p
      .getByText("三维视图", { exact: true })
      .first()
      .click({ timeout: 3000 });
    assert.equal(
      await p.evaluate(() => window.__mallStore.state.viewMode),
      "3d",
    );
    assert.deepEqual(await route(), before);
    await p.locator(".hudZoom button").first().click();
    await p.locator(".find").click();
    await p.locator(".directory input").fill("鲜花饼");
    assert.equal(await p.locator(".places button").count(), 4);
    await p.locator(".places button").last().click();
    await p.locator(".actions .primary").click();
    assert.equal((await route()).at(-1), "shop_1018");
    await p.locator(".place select").selectOption("entrance_1_7001");
    assert.equal((await route())[0], "entrance_1_7001");
    await p.locator(".actions .primary").click();
    assert(await p.evaluate(() => window.__mallStore.state.nav.paused));
    console.log("map switch, search, route, origin and pause OK");
    await p.goto(base + "/guide?sand=1");
    await p.locator(".modelTools").waitFor({timeout:6000});
    const rotates=()=>p.evaluate(()=>window.__mallStore.runtime.scene.isAutoRotate())
    assert(await rotates())
    await p.locator(".modelTools button").first().click()
    assert(!await rotates())
    await p.locator(".modelTools button").nth(2).click()
    await p.waitForTimeout(1400)
    const hit=await p.evaluate(()=>{
      const rect=window.__mallStore.runtime.scene.__labelRects()[0]
      return [rect.x+rect.w/2,rect.y+rect.h/2]
    })
    await p.touchscreen.tap(...hit)
    await p.locator(".modelInfo button").waitFor({timeout:2500})
    await p.waitForTimeout(1000)
    await p.locator(".modelInfo button").click()
    assert.equal((await route()).at(-1),"shop_1000")
    assert(!await rotates())
    console.log("sand table, overhead view, tap focus and navigation OK")
    await p.goto(base + "/");
    await p.evaluate(() => MallUI.Auth.login("admin", "Admin@2026", false));
    await p
      .getByText("摊位审核与设施", { exact: true })
      .click({ timeout: 4000 });
    await p.locator("#ops-market section").waitFor({ timeout: 2500 });
    const panel=p.locator('#ops-market section')
    await panel.getByText('顾客评价',{exact:true}).click()
    await panel.locator('.review-thumb').first().waitFor({timeout:4000})
    await panel.getByRole('button',{name:'通过',exact:true}).first().click({timeout:4000})
    await panel.getByText('当前没有记录').waitFor({timeout:3000})
    await panel.getByText('已公开',{exact:true}).click()
    await panel.locator('article').first().waitFor({timeout:3000})
    console.log("admin panel and comment publication OK");
  } finally {
    await chrome.close();
  }
}
test().then(browser).catch(e=>{
  console.error(e)
  process.exitCode=1
})
