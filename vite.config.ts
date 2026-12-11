import { cloudflare } from "@cloudflare/vite-plugin";
import fs from "node:fs";
import path from "node:path";
import { defineConfig, type Plugin } from "vite";
import vinext from "vinext";
import { withPlayerRegions } from "./lib/ranked-collection.mjs";
import { rankedServerDir, rankedServerFiles, rankedStaticDir, rankedStaticFiles } from "./lib/ranked-static.mjs";
import { competitiveFiles, competitiveServerDir, competitiveStaticDir } from "./lib/competitive-static.mjs";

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

      // The summary is bundled into the server; each account's builds are static files beside the browser's
      // (public/data/ranked/builds/), which the Worker reads from the asset store one profile at a time.
      fs.rmSync(rankedServerDir, { recursive: true, force: true });
      fs.mkdirSync(rankedServerDir, { recursive: true });
      fs.mkdirSync(path.join(dir, "builds"), { recursive: true });
      for (const { name, body } of rankedServerFiles(snapshot)) {
        fs.writeFileSync(name.startsWith("builds/") ? path.join(dir, name) : path.join(rankedServerDir, name), body);
      }

      // Competitive games without their builds for the server, and the builds as static files (see
      // lib/competitive-static.mjs).
      const competitive = competitiveFiles({
        events: JSON.parse(fs.readFileSync("lib/data/events.json", "utf8")),
        games: JSON.parse(fs.readFileSync("lib/data/competitive-games.json", "utf8")),
        archiveBuilds: JSON.parse(fs.readFileSync("lib/data/archive-builds.json", "utf8")),
      });
      const staticDir = path.join("public", competitiveStaticDir);
      for (const target of [competitiveServerDir, staticDir]) fs.rmSync(target, { recursive: true, force: true });
      fs.mkdirSync(competitiveServerDir, { recursive: true });
      fs.mkdirSync(path.join(staticDir, "builds"), { recursive: true });
      for (const { name, body } of competitive.server) fs.writeFileSync(path.join(competitiveServerDir, name), body);
      for (const { name, body } of competitive.static) fs.writeFileSync(path.join(staticDir, name), body);
    },
  };
}

export default defineConfig({
  // Bundled JSON (the match archive, competitive history, the ranked summary: tens of MB) is emitted as
  // JSON.parse("...") rather than object literals: V8 parses a JSON string far faster and with much less memory
  // than the same data as JavaScript, which keeps the Worker's startup short and its memory under the limit.
  json: { stringify: true },
  plugins: [
    publishRankedSnapshot(),
    vinext(),
    cloudflare({
      viteEnvironment: { name: "rsc", childEnvironments: ["ssr"] },
      inspectorPort: false,
    }),
  ],
});
