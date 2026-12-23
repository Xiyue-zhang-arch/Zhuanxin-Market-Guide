const ci = require("miniprogram-ci"),
  fs = require("fs"),
  path = require("path");
const root = path.resolve("miniprogram");
async function build() {
  await ci.packNpmManually({
    packageJsonPath: path.join(root, "package.json"),
    miniprogramNpmDistDir: root,
  });
  const g = new (require("glass-easel-template-compiler").TmplGroup)();
  const seen = new Set();
  function visit(file) {
    if (seen.has(file)) return;
    seen.add(file);
    const js = fs.readFileSync(file + ".js", "utf8");
    const template = fs.readFileSync(file + ".wxml", "utf8");
    const errors = g.addTmpl(file, template);
    if (errors.length) throw Error(file + JSON.stringify(errors));
    if (file.startsWith(root + "\\pages") || file.startsWith(root + "/pages")) {
      new Function(js);
      for (const m of template.matchAll(/(?:bind|catch):?\w+="(\w+)"/g)) {
        if (!js.includes(m[1])) throw Error("missing " + m[1]);
      }
    }
    if (fs.existsSync(file + ".json")) {
      const config = JSON.parse(fs.readFileSync(file + ".json", "utf8"));
      for (const component of Object.values(config.usingComponents || {})) {
        visit(
          component.startsWith(".")
            ? path.resolve(path.dirname(file), component)
            : path.resolve(root, "miniprogram_npm", component),
        );
      }
    }
  }
  for (const page of require("../miniprogram/app.json").pages)
    visit(path.resolve(root, page));
  console.log(
    "WXML OK",
    seen.size,
    "templates",
    g.getTmplGenObjectGroups().length,
  );
}
build()
  .then(() => process.exit(0))
  .catch((e) => {
    console.error(e);
    process.exit(1);
  });
