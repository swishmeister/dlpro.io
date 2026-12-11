import { cloudflare } from "@cloudflare/vite-plugin";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import vinext from "vinext";
import { withPlayerRegions } from "./lib/ranked-collection.mjs";
import { rankedServerDir, rankedServerFiles, rankedStaticDir, rankedStaticFiles } from "./lib/ranked-static.mjs";

/* Publishes lib/data/ranked.json as static files under public/data/ranked/ for the browser, and writes the
   server's split copy under lib/data/ranked-server/ (both generated, not committed), before each build or
   dev server start; see lib/ranked-static.mjs for why. */
function publishRankedSnapshot(): Plugin {
  return {
    name: "publish-ranked-snapshot",
    config() {
      // Each tracked player's region (from the event archive), for the ranked region filter.
      const snapshot = withPlayerRegions(JSON.parse(fs.readFileSync("lib/data/ranked.json", "utf8")),
        JSON.parse(fs.readFileSync("lib/data/events.json", "utf8")));
      const dir = path.join("public", rankedStaticDir);
      fs.rmSync(dir, { recursive: true, force: true });
      fs.mkdirSync(dir, { recursive: true });
      for (const { name, body } of rankedStaticFiles(snapshot)) fs.writeFileSync(path.join(dir, name), body);

      fs.rmSync(rankedServerDir, { recursive: true, force: true });
      fs.mkdirSync(path.join(rankedServerDir, "builds"), { recursive: true });
      for (const { name, body } of rankedServerFiles(snapshot)) fs.writeFileSync(path.join(rankedServerDir, name), body);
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
