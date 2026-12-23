const { spawn, spawnSync } = require("child_process");
async function main() {
  const market = process.argv[2] === "market";
  const port = market ? 38471 : 38472;
  const env = {
    ...process.env,
    PORT: String(port),
    ZX_DEMO: market ? "test" : "",
  };
  const s = spawn(process.execPath, ["server/server.js"], {
    env,
    windowsHide: true,
    stdio: "inherit",
  });
  try {
    for (let i = 0; i < 50; i++) {
      await new Promise((r) => setTimeout(r, 120));
      if (s.exitCode !== null) throw Error("server failed");
      if (
        await fetch("http://127.0.0.1:" + port + "/api/health")
          .then((r) => r.ok)
          .catch(() => false)
      )
        break;
      if (i === 49) throw Error("startup timeout");
    }
    const result = spawnSync(
      process.execPath,
      [market ? "test/market.js" : "test/api.test.js"],
      { env, stdio: "inherit", windowsHide: true },
    );
    process.exitCode = result.status ?? 1;
  } finally {
    s.kill();
  }
}
main();
