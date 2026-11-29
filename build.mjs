import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));
const src = path.join(root, "src");
const template = fs.readFileSync(path.join(src, "index.html"), "utf8");
const css = fs.readFileSync(path.join(src, "styles.css"), "utf8");
const skeuo = fs.readFileSync(path.join(src, "skeuo.css"), "utf8");
const data = fs.readFileSync(path.join(src, "data.js"), "utf8");
const app = fs.readFileSync(path.join(src, "app.js"), "utf8");

const html = template
  .replace('<link rel="stylesheet" href="styles.css" />\n  <link rel="stylesheet" href="skeuo.css" />', () => `<style>\n${css}\n${skeuo}\n</style>`)
  .replace(
    '  <script src="data.js"></script>\n  <script src="app.js"></script>',
    () => `  <script>\n${data}\n${app}\n</script>`
  );

fs.writeFileSync(path.join(root, "index.html"), html);
console.log(`Built fit-coach/index.html (${(html.length / 1024).toFixed(1)} KB)`);
