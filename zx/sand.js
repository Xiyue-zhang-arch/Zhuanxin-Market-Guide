// Render repeated architectural parts in batches. The original mesh remains the pick target.
window.marketModel = function (T, g, no, data, y) {
  const unit = new T.BoxGeometry(1, 1, 1),
    gem = new T.DodecahedronGeometry(0.5, 0);
  const groups = new Map(),
    obj = new T.Object3D();
  function part(x, h, z, w, b, d, color, rx = 0, rz = 0, style = "solid") {
    const batch = groups.get(style) || [];
    obj.position.set(x, h + y, z);
    obj.scale.set(w, b, d);
    obj.rotation.set(rx, 0, rz);
    obj.updateMatrix();
    batch.push([obj.matrix.clone(), new T.Color(color)]);
    groups.set(style, batch);
  }
  const light = (x, h, z, w, b, d, c, rx = 0, rz = 0) =>
    part(x, h, z, w, b, d, c, rx, rz, "light");
  const frame = 0x154478,
    steel = 0x77c6ff,
    ice = 0xa9f7ff,
    cyan = 0x39daff,
    warm = 0xffcb79;
  const colors = [0x2772e9, 0x0bafbe, 0x5259e2, 0x2f95ff, 0x7352db, 0x118acb];
  function sign(x, h, z, w, height, name, face) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 96;
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#082050";
    ctx.fillRect(0, 0, 512, 96);
    ctx.strokeStyle = "#73e8ff";
    ctx.lineWidth = 6;
    ctx.strokeRect(2, 2, 508, 92);
    ctx.font = "bold 64px Microsoft YaHei,sans-serif";
    ctx.textAlign = "center";
    ctx.fillStyle = "#edffff";
    ctx.fillText(name, 256, 71, 480);
    const texture = new T.CanvasTexture(canvas);
    if (T.SRGBColorSpace) texture.colorSpace = T.SRGBColorSpace;
    const mesh = new T.Mesh(
      new T.PlaneGeometry(w, height),
      new T.MeshBasicMaterial({ map: texture }),
    );
    mesh.position.set(x, y + h, z);
    mesh.rotation.y = face > 0 ? 0 : Math.PI;
    g.add(mesh);
  }
  for (const m of data.merchants.filter((m) => m.floorNo === no)) {
    const side = m.door.z > m.z ? 1 : -1;
    function block(a, b, c, w, h, d, col, rx = 0, rz = 0, style = "solid") {
      part(
        m.x + (a * m.w) / 8,
        b,
        m.z + (side * c * m.d) / 12,
        (w * m.w) / 8,
        h,
        (d * m.d) / 12,
        col,
        rx * side,
        rz,
        style,
      );
    }
    const tint = colors[data.categories.indexOf(m.category)] || colors[0];
    block(0, 0.16, 0, 7.9, 0.3, 11.8, frame);
    block(0, 0.36, 0, 7.75, 0.1, 11.65, steel);
    block(0, 2, -1.65, 7.2, 3.2, 7.7, frame);
    for (let i = -3; i <= 3; i++) {
      block(i, 2, -5.54, 0.81, 2.36, 0.09, tint);
      block(i, 2, -5.61, 0.76, 0.09, 0.1, cyan, 0, 0, "light");
    }
    for (const dir of [-1, 1]) {
      for (let j = -5; j <= 4; j += 3)
        block(dir * 3.56, 2.23, j, 0.24, 3.8, 0.25, steel);
      for (let j = -4; j <= 1; j += 2)
        block(dir * 3.64, 2.15, j, 0.06, 2.28, 1.73, tint);
      block(dir * 3.67, 3.44, -1.5, 0.11, 0.1, 8, ice, 0, 0, "light");
      block(dir * 3.5, 2.1, 5.33, 0.22, 3.6, 0.22, steel);
      block(dir * 1.98, 4.75, -0.72, 4.35, 0.38, 10.55, tint, 0, -dir * 0.34);
      block(dir * 3.96, 4.04, -0.72, 0.14, 0.19, 10.64, ice, 0, 0, "light");
      for (let k = 0; k < 10; k++)
        block(
          dir * 1.98,
          4.98,
          k - 5.25,
          4.3,
          0.055,
          0.095,
          steel,
          0,
          -dir * 0.34,
        );
      block(
        dir * 1.98,
        4.74,
        4.57,
        4.3,
        0.14,
        0.17,
        cyan,
        0,
        -dir * 0.34,
        "light",
      );
    }
    block(0, 5.56, -0.73, 0.38, 0.22, 10.7, ice, 0, 0, "light");
    block(0, 4.15, -0.65, 6.9, 0.98, 10.28, frame);
    block(0, 2.1, 2.26, 6.7, 2.72, 0.12, 0x0b1f4f);
    block(0, 3.13, 2.5, 6.35, 0.18, 0.36, warm, 0, 0, "light");
    for (let i = -4; i <= 4; i++) {
      const col = i % 2 ? tint : 0xc3edff;
      block(i * 0.82, 3.6, 4.39, 0.83, 0.15, 3.08, col, 0.23);
      block(i * 0.82, 3.13, 5.88, 0.82, 0.35, 0.14, col);
    }
    block(0, 1, 4.53, 6.44, 1.2, 1.86, tint);
    block(0, 1.51, 4.52, 6.7, 0.16, 2.13, ice);
    for (let i = -2; i <= 2; i++) {
      block(i * 1.23, 1.7, 4.46, 1.14, 0.28, 1.62, 0xb18454);
      for (let j = -1; j <= 1; j++)
        for (const d of [-0.25, 0.25])
          block(
            i * 1.23 + d,
            1.96,
            4.46 + j * 0.45,
            0.47,
            0.46,
            0.46,
            [0xffaa34, 0x8de34b, 0xff6256, 0xffdf85, 0x4ceabb][i + 2],
            0,
            0,
            "gem",
          );
    }
    sign(m.x, 4.38, m.z + side * m.d * 0.388, m.w * 0.74, 1.08, m.name, side);
  }
  // Only add landscaping to the unoccupied blocks in the single demonstration layout.
  if (no === 1 && data.layout.width === 96) {
    for (const x of [54, 66, 80, 91]) {
      for (const z of [27, 36]) {
        if (
          data.merchants.some(
            (m) =>
              m.floorNo === no &&
              Math.abs(m.x - x) < m.w / 2 + 2 &&
              Math.abs(m.z - z) < m.d / 2 + 2,
          )
        )
          continue;
        part(x, 0.36, z, 3.4, 0.65, 3, frame);
        light(x, 0.7, z, 3.4, 0.1, 3, cyan);
        part(x, 1.76, z, 0.43, 2.5, 0.43, steel);
        part(x, 3.15, z, 3.35, 3.95, 3.35, 0x149596, 0, 0, "gem");
        part(x + 0.6, 4, z + 0.28, 2.36, 2.56, 2.26, 0x4cdad2, 0, 0, "gem");
      }
    }
    for (const x of [60, 85]) {
      part(x, 0.48, 31.5, 6, 0.88, 2.6, frame);
      light(x, 0.96, 31.5, 6, 0.12, 2.6, ice);
      for (let i = -2; i <= 2; i++)
        part(x + i, 1.4, 31.5, 1.35, 1.04, 1.8, 0x20b2a2, 0, 0, "gem");
    }
  }
  for (const f of data.facilities.filter(
    (f) => f.floorNo === no && f.type === "entrance",
  )) {
    for (const dir of [-1, 1]) {
      part(f.x + dir * 2.52, 2.88, f.z, 0.66, 5.76, 1.16, steel);
      light(f.x + dir * 2.52, 2.88, f.z, 0.27, 5.76, 1.21, cyan);
    }
    part(f.x, 5.95, f.z, 7.9, 1.48, 1.64, frame);
    light(f.x, 6.79, f.z, 8.4, 0.16, 2, ice);
    for (const dir of [-1, 1])
      sign(f.x, 5.95, f.z + dir * 0.84, 6.8, 1.32, f.name, dir);
  }
  for (const [key, batch] of groups) {
    const mesh = new T.InstancedMesh(
      key === "gem" ? gem : unit,
      key === "light"
        ? new T.MeshBasicMaterial()
        : new T.MeshStandardMaterial({ roughness: 0.62, metalness: 0.1 }),
      batch.length,
    );
    batch.forEach(([matrix, col], i) => {
      mesh.setMatrixAt(i, matrix);
      mesh.setColorAt(i, col);
    });
    mesh.frustumCulled = false;
    mesh.name = "market-" + key;
    g.add(mesh);
  }
};
window.marketOrbit = function (T, scene, center) {
  const g = new T.Group();
  g.position.set(center.x, -3.45, center.z);
  scene.add(g);
  const circle = (r, w, opacity, count = 1) => {
    const mat = new T.MeshBasicMaterial({
      color: 0x46caff,
      transparent: true,
      opacity,
      side: T.DoubleSide,
      depthWrite: false,
      blending: T.AdditiveBlending,
    });
    const geometry = new T.RingGeometry(
      r,
      r + w,
      Math.max(4, Math.ceil(220 / count)),
      1,
      0,
      ((Math.PI * 2) / count) * (count === 1 ? 1 : 0.68),
    );
    for (let i = 0; i < count; i++) {
      const mesh = new T.Mesh(geometry, mat);
      mesh.rotation.x = -Math.PI / 2;
      mesh.rotation.z = (i * 2 * Math.PI) / count;
      g.add(mesh);
    }
  };
  circle(59, 0.11, 0.65);
  circle(60, 0.72, 0.55, 12);
  circle(62, 0.08, 0.4);
  circle(67, 0.08, 0.24);
  const pts = [];
  for (let i = 0; i < 180; i++) {
    const a = (Math.PI * i) / 90;
    for (const r of [62, 62 + (i % 5 ? 0.65 : 2)])
      pts.push(Math.cos(a) * r, 0, Math.sin(a) * r);
  }
  const geo = new T.BufferGeometry();
  geo.setAttribute("position", new T.Float32BufferAttribute(pts, 3));
  g.add(
    new T.LineSegments(
      geo,
      new T.LineBasicMaterial({
        color: 0x47b6ff,
        opacity: 0.62,
        transparent: true,
      }),
    ),
  );
  const particles = [];
  for (let i = 0; i < 320; i++) {
    const a = i * 2.39996,
      r = 57 + ((i * 37) % 61);
    particles.push(Math.cos(a) * r, ((i * 11) % 27) * 0.46, Math.sin(a) * r);
  }
  const stars = new T.BufferGeometry();
  stars.setAttribute("position", new T.Float32BufferAttribute(particles, 3));
  g.add(
    new T.Points(
      stars,
      new T.PointsMaterial({
        color: 0x74ddff,
        size: 0.24,
        opacity: 0.82,
        transparent: true,
      }),
    ),
  );
  return g;
};
