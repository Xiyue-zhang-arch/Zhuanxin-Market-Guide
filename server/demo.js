// 独立演示数据，不改动上游 seed.json
module.exports = function market() {
  const {
    layout,
    simParams,
    config,
    merchants: [base],
  } = require("../data/seed.json");
  const goods = [
    "鲜花饼 玫瑰酱 云腿月饼 荞饼 桃酥",
    "野生菌 牛肝菌 松茸 鸡枞 干巴菌",
    "宣威火腿 腊排骨 香肠 风干肉 云腿片",
    "云南咖啡 浅烘豆 挂耳咖啡 冷萃 拼配豆",
    "乳扇 乳饼 酸奶 奶豆腐 奶皮",
    "米线 饵丝 饵块 卷粉 豌豆粉",
  ];
  const categories = [
    "花香糕点",
    "山珍菌菇",
    "腊味火腿",
    "咖啡茶饮",
    "乳制品",
    "米面主食",
  ];
  const s = {
    layout,
    simParams: { ...simParams, enabled: false },
    config,
    floors: [
      {
        no: 1,
        label: "1F",
        name: "篆新模拟区",
        title: "模拟布局 · 非现场导航",
      },
    ],
    categories,
    merchants: [],
    products: [],
    nodes: [],
    facilities: [],
    realtime: {},
  };
  function node(code, x, z, type = "cross", extra = {}) {
    const n = { code, x, z, type, floorNo: 1, link: [], ...extra };
    s.nodes.push(n);
    return n;
  }
  function join(a, b) {
    a.link.push(b.code);
    b.link.push(a.code);
  }
  const xs = [5, 15, 24, 31, 41, 48, 55, 65, 72, 81, 91];
  const lanes = [21, 42].map((z) =>
    xs.map((x) => node("cross_1_" + x + "_" + z, x, z)),
  );
  lanes.forEach((row) => row.slice(1).forEach((n, i) => join(row[i], n)));
  for (const i of [2, 5, 8]) join(lanes[0][i], lanes[1][i]);
  function facility(type, name, x, z, near) {
    const id = 7000 + s.facilities.length,
      code = type + "_1_" + id;
    join(node(code, x, z, type, { facilityId: id }), near);
    s.facilities.push({
      id,
      type,
      name,
      x,
      z,
      subtype: name,
      floorNo: 1,
      nodeCode: code,
      seq: id - 7000,
      desc: "模拟设施",
    });
  }
  facility("entrance", "南入口", 24, 2, lanes[0][2]);
  facility("entrance", "北入口", 72, 62, lanes[1][8]);
  [
    "卫生间",
    "休息区",
    "行李寄存处",
    "服务台",
    "饮水处",
    "无障碍设施",
    "停车区域",
    "卫生间",
  ].forEach((v, i) =>
    facility(
      i % 7 ? "amenity" : "wc",
      v + (i === 7 ? "（北）" : ""),
      xs[i + 1],
      i < 4 ? 19 : 44,
      lanes[+(i >= 4)][i + 1],
    ),
  );
  for (let i = 0; i < 20; i++) {
    const j = i % 6,
      id = 1000 + i,
      slot = [0, 1, 3, 4, 6, 7, 9, 10][i % 8],
      x = xs[slot],
      z = i < 8 ? 10 : i < 16 ? 53 : 31.5,
      dz = i < 8 ? 17 : i < 16 ? 46 : 25;
    const names = goods[j].split(" "),
      category = categories[j];
    s.merchants.push({
      ...base,
      id,
      name: ["春城", "滇南", "云岭", "翠湖"][Math.floor(i / 6)] + names[0],
      floorNo: 1,
      floorLabel: "1F",
      areaCode: "A" + (i + 1),
      x,
      z,
      w: 8,
      d: 12,
      area: 96,
      rect: { x: x - 4, z: z - 6, w: 8, d: 12 },
      door: { x, z: dz },
      category,
      hotWords: names,
      desc: "模拟摊位 · 主营" + names.join("、"),
      openTime: "07:00",
      closeTime: "19:00",
      avgPrice: 15,
      minPrice: 5,
      maxPrice: 25,
      priceNote: "示例价",
      open: true,
      cover: "/sample/" + id + ".png",
    });
    join(
      node("shop_" + id, x, dz, "shop", { merchantId: id }),
      lanes[+(i >= 8 && i < 16)][slot],
    );
    s.realtime[id] = { capacity: 20 };
    names.forEach((productName, k) =>
      s.products.push({
        id: 5000 + i * 5 + k,
        merchantId: id,
        productName,
        price: 5 + i + k,
        originalPrice: null,
        isSignature: !k,
        category,
        unit: ["盒", "斤", "斤", "袋", "袋", "份"][j],
        imageUrl: "/sample/" + (5000 + i * 5 + k) + ".png",
      }),
    );
  }
  return s;
};
