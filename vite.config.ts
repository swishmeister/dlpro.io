import { cloudflare } from "@cloudflare/vite-plugin";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import vinext from "vinext";
import { rankedStaticDir, rankedStaticFiles } from "./lib/ranked-static.mjs";

/* Publishes lib/data/ranked.json as static files under public/data/ranked/ (generated, not committed)
   before each build or dev server start; see lib/ranked-static.mjs for why. */
function publishRankedSnapshot(): Plugin {
  return {
    name: "publish-ranked-snapshot",
    config() {
      const snapshot = JSON.parse(fs.readFileSync("lib/data/ranked.json", "utf8"));
      const dir = path.join("public", rankedStaticDir);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      for (const { name, body } of rankedStaticFiles(snapshot)) fs.writeFileSync(path.join(dir, name), body);
    },
  };
}

export default defineConfig({
  plugins: [
    publishRankedSnapshot(),
    vinext(),
    cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
      inspectorPort: false,
    }),
  ],
});
