const express = require("express"),
  fs = require("fs"),
  path = require("path"),
  sharp = require("sharp");
const { db, cache: c, rebuildCache, rowToProduct } = require("../db");
const { requireAuth, requireRole, audit } = require("../auth");
const { plan } = require("./route");
const data = require("./data");
const r = express.Router(),
  admin = requireRole("admin"),
  sql = (s) => db.prepare(s);
db.exec(
  fs.readFileSync(path.join(__dirname, "../migrations/001-market.sql"), "utf8"),
);
const fail = (res, error = "输入无效", status = 400) =>
  res.status(status).json({ error, message: error });
const field = (s, n = 64) =>
  typeof s === "string" && s.trim().length <= n && !/[<>]/.test(s)
    ? s.trim()
    : "";
const event = (k, v) =>
  sql("insert into events(kind,subject,ts) values(?,?,?)").run(
    k,
    String(v),
    Date.now(),
  );
const today = () =>
  new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
const products = (id) =>
  sql("select * from products where merchant_id=?").all(id).map(rowToProduct);
const count = (id) =>
  sql("select count(*) n from events where kind='view' and subject=?").get(
    String(id),
  ).n;
const distance = (a, b) => (a === b ? 0 : (plan(a, b).distance ?? null));
const sort = (a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity);
r.get("/code.png", async (q, s) => {
  const n = c.nodeByCode.get(field(q.query.node, 120));
  if (!n) return fail(s, "节点不存在");
  try {
    const value = "ZX:" + n.code;
    sql("insert or ignore into codes values(?,?)").run(value, n.code);
    s.type("png").send(await require("qrcode").toBuffer(value, { width: 360 }));
  } catch {
    fail(s, "位置码生成失败");
  }
});
r.get("/qr", (q, s) => {
  const code = sql("select node from codes where code=?").get(
    field(q.query.code, 128),
  );
  const n = code && c.nodeByCode.get(code.node);
  return n ? s.json(n) : fail(s, "未绑定的位置码");
});
r.get("/catalog", (q, s) => {
  const from =
    q.query.from || c.facilities.find((f) => f.type === "entrance")?.nodeCode;
  if (!c.nodeByCode.has(from)) return fail(s, "起点无效");
  const k = field(q.query.q),
    cat = field(q.query.category);
  const grouped = new Map();
  for (const row of sql("SELECT * FROM products ORDER BY id").all()) {
    const p = rowToProduct(row);
    if (p.hidden) continue;
    if (!grouped.has(row.merchant_id)) grouped.set(row.merchant_id, []);
    grouped.get(row.merchant_id).push(p);
  }
  const shops = c.merchants
    .map((m) => {
      const node = "shop_" + m.id,
        all = grouped.get(m.id) || [];
      const matches = all.filter(
        (p) =>
          (!cat || p.category === cat) &&
          [p.productName, p.category, m.name, m.category].some((x) =>
            x?.includes(k),
          ),
      );
      if (
        !matches.length &&
        (cat || (k && !m.name.includes(k) && !m.category?.includes(k)))
      )
        return null;
      return { ...m, node, distance: distance(from, node), products: matches };
    })
    .filter(Boolean)
    .sort(sort);
  const facilities = require("../../miniprogram/utils/facilities")(
    c.facilities, q.query.facilityType, code => distance(from, code));
  if (q.query.submit === "1" && k)
    event(
      q.query.facility === "1" ? "facility" : shops.length ? "search" : "miss",
      k,
    );
  s.json({
    shops,
    facilities,
    from,
    categories: c.categories,
    nodes: c.nodes.map((n) => ({
      code: n.code,
      name:
        c.merchantById.get(n.merchantId)?.name ||
        c.facilities.find((f) => f.nodeCode === n.code)?.name ||
        n.code,
    })),
  });
});
const comments = require("./comments");
r.use("/comments", comments.router);
r.get("/shop/:id", (q, s) => {
  const m = c.merchantById.get(+q.params.id);
  if (!m) return fail(s, "摊位不存在", 404);
  event("view", m.id);
  s.json({ ...m, reviews: comments.summary(m.id), products: products(m.id).filter((p) => !p.hidden) });
});
r.get("/plan", (q, s) => {
  const { from, to } = q.query;
  const route = plan(from, to);
  if (!route.ok) return fail(s, route.error);
  event("route", to);
  s.json(route);
});
r.post("/register", (q, s) => {
  const { username, password } = q.body;
  if (
    !/^[a-zA-Z0-9_]{4,24}$/.test(field(username)) ||
    typeof password !== "string" ||
    password.length < 8 ||
    password.length > 80
  )
    return fail(s, "账号需4至24位字母数字或下划线，密码8至80位");
  const { hash, salt } = require("../pwd").hashNew(password);
  const result = sql(
    "insert or ignore into users(username,name,role,pwd_hash,salt,created_at) values(?,?,'guest',?,?,?)",
  ).run(username.trim(), username.trim(), hash, salt, Date.now());
  return result.changes ? s.json({ ok: true }) : fail(s, "账号已存在", 409);
});
r.use(requireAuth);
const claim = (id) => sql("select * from claims where user_id=?").get(id);
r.post("/apply", (q, s) => {
  const shop = Number(q.body.shop),
    contact = field(q.body.contact);
  if (
    !contact ||
    !c.merchantById.has(shop) ||
    ["guest", "admin", "ops"].includes(q.user.username) ||
    q.user.role !== "guest"
  )
    return fail(s, "请注册独立账号，选择摊位并填写联系人");
  if (claim(q.user.id)?.status === "approved") return fail(s, "已有店铺", 409);
  sql("insert or replace into claims values(?,?,'pending',?)").run(
    q.user.id,
    shop,
    contact,
  );
  s.json({ ok: true });
});
r.get("/review", admin, (q, s) =>
  s.json({
    claims: sql(
      "select c.*,u.username,m.name from claims c join users u on u.id=c.user_id join merchants m on m.id=c.shop",
    ).all(),
    facilities: c.facilities,
    nodes: c.nodes,
    categories: c.categories,
    stats: sql(
      "select kind,subject,count(*) n from events group by kind,subject order by n desc",
    ).all(),
  }),
);
r.post("/review", admin, (q, s) => {
  const { user_id, shop, status, contact } = q.body;
  if (!["approved", "rejected"].includes(status)) return fail(s);
  const result = sql(
    "update or ignore claims set status=? where user_id=? and shop=? and contact=?",
  ).run(status, user_id, shop, contact);
  if (!result.changes) return fail(s, "审核信息已变化或摊位已绑定", 409);
  audit(q.user, "审核", String(user_id), status, q.ip);
  s.json({ ok: true });
});
r.post("/facility", admin, (q, s) => {
  const { id, nodeCode, type } = q.body,
    n = c.nodeByCode.get(nodeCode),
    name = field(q.body.name);
  if (!name || !n || !field(type)) return fail(s);
  sql(
    "insert or replace into facilities(id,type,subtype,name,floor_no,x,z,node_code,note) values(?,?,?,?,?,?,?,?,?)",
  ).run(id || null, type, name, name, n.floorNo, n.x, n.z, n.code, "模拟设施");
  rebuildCache();
  s.json({ ok: true });
});
r.post("/category", admin, (q, s) => {
  const name = field(q.body.name, 20);
  if (!name) return fail(s);
  sql("insert or ignore into categories(name,sort) values(?,?)").run(
    name,
    c.categories.length,
  );
  rebuildCache();
  s.json({ ok: true });
});
r.get("/me", (q, s) => {
  const a = claim(q.user.id);
  s.json({
    claim: a,
    shop:
      a?.status === "approved"
        ? {
            open: false,
            ...c.merchantById.get(a.shop),
            views: count(a.shop),
            products: products(a.shop),
          }
        : null,
  });
});
function owner(q, s, next) {
  const a = claim(q.user.id);
  if (
    a?.status !== "approved" ||
    !c.merchantById.has(a.shop) ||
    (q.body?.merchantId != null && +q.body.merchantId !== a.shop)
  )
    return fail(s, "无权维护此摊位", 403);
  q.shop = a.shop;
  next();
}
const photo = (x) =>
  typeof x === "string" &&
  /^\/(uploads\/[a-f0-9-]+\.jpg|sample\/\d+\.png)$/.test(x);
r.post("/profile", owner, (q, s) => {
  const m = { ...c.merchantById.get(q.shop) },
    b = q.body;
  for (const key of [
    "name",
    "desc",
    "openTime",
    "closeTime",
    "cover",
    "inside",
    "open",
  ])
    if (b[key] !== undefined) m[key] = b[key];
  if (
    !field(m.name) ||
    (m.desc && !field(m.desc, 400)) ||
    typeof m.open !== "boolean" ||
    ![m.openTime, m.closeTime].every((t) =>
      /^([01]\d|2[0-3]):[0-5]\d$/.test(t),
    ) ||
    (m.cover && !photo(m.cover)) ||
    (m.inside && !photo(m.inside))
  )
    return fail(s, "检查名称、介绍、图片和营业时间");
  sql(
    "update merchants set name=?,open_time=?,close_time=?,data=?,updated_at=? where id=?",
  ).run(m.name, m.openTime, m.closeTime, JSON.stringify(m), Date.now(), q.shop);
  rebuildCache();
  s.json({ ok: true });
});
r.post("/product", owner, (q, s) => {
  const b = q.body,
    old = b.id ? products(q.shop).find((p) => p.id === +b.id) : {};
  if (!old) return fail(s, "商品不属于当前店铺", 403);
  const p = { ...old, merchantId: q.shop };
  for (const key of [
    "productName",
    "price",
    "category",
    "imageUrl",
    "unit",
    "hidden",
    "soldOut",
    "images",
  ])
    if (b[key] !== undefined) p[key] = b[key];
  if (b.soldOut !== undefined) p.soldOutDay = b.soldOut ? today() : null;
  if (
    ["hidden", "soldOut"].some(
      (k) => p[k] !== undefined && typeof p[k] !== "boolean",
    )
  )
    return fail(s);
  if (
    !field(p.productName) ||
    !field(p.unit, 10) ||
    !c.categories.includes(p.category) ||
    !photo(p.imageUrl) ||
    typeof p.price !== "number" ||
    p.price <= 0 ||
    p.price > 1e6 ||
    !/^\d+(\.\d{1,2})?$/.test(String(p.price)) ||
    (p.images &&
      (!Array.isArray(p.images) ||
        p.images.length > 6 ||
        !p.images.every(photo)))
  )
    return fail(s, "检查品名、分类、计价单位、图片和价格");
  q.body = p;
  if (p.id) {
    q.params.id = p.id;
    return data.updateProduct(q, s);
  }
  data.createProduct(q, s);
});
const dir = path.join(
  __dirname,
  process.env.ZX_DEMO === "test"
    ? "../../data/test-uploads"
    : "../../data/uploads",
);
const upload = require("multer")({
  limits: { fileSize: 5242880, files: 1, fields: 0 },
}).single("image");
async function convertImage(buffer,size) {
  const img = sharp(buffer, { limitInputPixels: 25000000 });
  if (!["jpeg", "png", "webp"].includes((await img.metadata()).format))
    throw Error();
  return img.rotate().resize({ width:size, height:size, fit:'inside', withoutEnlargement:true }).jpeg({ quality:84 })
}
comments.addPhoto(upload,convertImage)
async function saveImage(buffer) {
  const name = require("crypto").randomUUID() + ".jpg";
  fs.mkdirSync(dir, { recursive: true });
  await (await convertImage(buffer,1440)).toFile(path.join(dir,name));
  return "/uploads/" + name;
}
module.exports = (app) => {
  app.use("/api/market", r);
  app.use("/uploads", express.static(dir));
  app.post("/api/uploads/image", requireAuth, owner, (q, s) =>
    upload(q, s, async (err) => {
      if (err || !q.file) return fail(s, "图片上限5MB");
      try {
        s.json({ code: 0, data: { url: await saveImage(q.file.buffer) } });
      } catch {
        return fail(s, "请上传有效的 JPG、PNG 或 WebP 图片");
      }
    }),
  );
  app.get("/sample/:id.png", async (q, s) => {
    const id = +q.params.id,
      m = c.merchantById.get(id),
      name =
        m?.name ||
        sql("select product_name from products where id=?").get(id)
          ?.product_name;
    if (!name) return s.sendStatus(404);
    const svg =
      '<svg xmlns="http://www.w3.org/2000/svg" width="600" height="400"><rect width="600" height="400" fill="' +
      (m ? "#225b47" : "#eedbbb") +
      '"/><g text-anchor="middle" font-family="Microsoft YaHei,sans-serif" fill="' +
      (m ? "white" : "#47361f") +
      '"><text x="300" y="215" font-size="54">' +
      name.replace(/[<>&]/g, "") +
      '</text><text x="300" y="300" font-size="26">篆新 · 模拟' +
      (m ? "门头" : "商品") +
      "</text></g></svg>";
    try {
      s.type("png").send(await sharp(Buffer.from(svg)).png().toBuffer());
    } catch {
      s.sendStatus(500);
    }
  });
};
