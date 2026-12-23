if (location.pathname === "/guide") {
  document.body.classList.add("tour");
  const script = document.createElement("script");
  script.src = "/zx/card.js";
  const q = new URLSearchParams(location.search);
  let tries = 0;
  const timer = setInterval(() => {
    const s = window.__mallStore;
    if (++tries > 150) clearInterval(timer);
    if (!s || (!s.runtime.scene && s.state.viewMode === "3d")) return;
    clearInterval(timer);
    document.body.appendChild(script);
    const n =
      s.data.nodes.find((n) => n.code === q.get("from")) ||
      s.data.nodes.find((n) => n.type === "entrance");
    if (n) {
      s.locateAt(n.floorNo, n.x, n.z, "manual");
      s.state.userPos.nodeCode = n.code;
    }
    if (q.has("id")) {
      const id = Number(q.get("id")),
        kind = q.get("kind") === "facility" ? "facility" : "merchant";
      s.select({ kind, id });
      if (q.get("plan") === "1" && s.navigateTo(kind, id)) {
        s.playRoute();
      }
    }
  }, 100);
}
