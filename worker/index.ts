import handler from "vinext/server/fetch-handler";

/* Hourly data refreshes. GitHub only runs scheduled workflows on a best-effort basis and was skipping
   most of them, so Cloudflare Cron Triggers (see wrangler.jsonc) start the refresh workflows instead,
   exactly like pressing "Run workflow" on GitHub: ranked on the hour, pro matches and scrims at half past,
   so the two never queue behind each other. */
type Env = {
  GITHUB_REPO?: string;
  GITHUB_WORKFLOW?: string;
  GITHUB_COMPETITIVE_WORKFLOW?: string;
  GITHUB_LIVE_WORKFLOW?: string;
  GITHUB_DISPATCH_TOKEN?: string;
  RATE_LIMITER?: {limit(options: {key: string}): Promise<{success: boolean}>};
};
type ScheduledController = {cron: string; scheduledTime: number};
type Context = {waitUntil(promise: Promise<unknown>): void};

const competitiveCron = "30 * * * *";
/** Every minute: starts the stream watcher at a live series' Liquipedia start time (dispatchLiveWatch). */
const liveCron = "* * * * *";

async function dispatchRefresh(env: Env, cron: string) {
  const competitive = cron === competitiveCron;
  const repo = env.GITHUB_REPO, token = env.GITHUB_DISPATCH_TOKEN;
  const workflow = competitive ? env.GITHUB_COMPETITIVE_WORKFLOW : env.GITHUB_WORKFLOW;
  if (!repo || !workflow || !token) {
    console.error("Hourly refresh skipped: set GITHUB_REPO, GITHUB_WORKFLOW and GITHUB_COMPETITIVE_WORKFLOW vars and the GITHUB_DISPATCH_TOKEN secret.");
    return;
  }
  const response = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/${workflow}/dispatches`, {
    method: "POST",
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": "dlpro-hourly-refresh",
      "X-GitHub-Api-Version": "2022-11-28",
    },
    // An unattended competitive run deploys only when it found new data.
    body: JSON.stringify(competitive ? {ref: "main", inputs: {unattended: "true"}} : {ref: "main"}),
  });
  if (response.status !== 204) {
    console.error(`Hourly refresh dispatch failed: GitHub returned ${response.status} ${await response.text()}`);
  } else {
    console.log(`Dispatched ${workflow} on ${repo}.`);
  }
}

const github = (env: Env, path: string, init: RequestInit = {}) => fetch(`https://api.github.com/repos/${env.GITHUB_REPO}${path}`, {
  ...init,
  headers: {
    Accept: "application/vnd.github+json",
    Authorization: `Bearer ${env.GITHUB_DISPATCH_TOKEN}`,
    "Content-Type": "application/json",
    "User-Agent": "dlpro-live-watch",
    "X-GitHub-Api-Version": "2022-11-28",
  },
});

/* Live match IDs: once a Night Shift series reaches its Liquipedia start time (it is then listed by /api/live)
   and the watcher isn't finished with it, start the stream watcher workflow (.github/workflows/live-watch.yml)
   unless it is already running. The watcher reads each game's match ID off the stream once a minute until it
   finds it, follows the game until it ends, and stops once the series is decided. */
async function dispatchLiveWatch(env: Env, ctx: Context) {
  const workflow = env.GITHUB_LIVE_WORKFLOW;
  if (!env.GITHUB_REPO || !workflow || !env.GITHUB_DISPATCH_TOKEN) return;
  const response = await handler.fetch(new Request("https://dlpro.internal/api/live"), env, ctx);
  if (!response.ok) return console.error(`Live watch check failed: /api/live returned ${response.status}.`);
  const {live} = await response.json() as {live: {captureUrl: string | null; done: boolean}[]};
  if (!live.some(entry => entry.captureUrl && !entry.done)) return;
  for (const status of ["in_progress", "queued"]) {
    const runs = await github(env, `/actions/workflows/${workflow}/runs?status=${status}&per_page=1`);
    if (runs.ok && (await runs.json() as {total_count: number}).total_count > 0) return;
  }
  const dispatch = await github(env, `/actions/workflows/${workflow}/dispatches`, {method: "POST", body: JSON.stringify({ref: "main"})});
  if (dispatch.status !== 204) console.error(`Live watch dispatch failed: GitHub returned ${dispatch.status} ${await dispatch.text()}`);
  else console.log(`Dispatched ${workflow}: a series with a stream has started.`);
}

/* Turn away visitors sending too many requests (see "ratelimits" in wrangler.jsonc) before any page
   rendering, so floods cost almost no CPU. Counts are per Cloudflare location and approximate. */
async function handleFetch(request: Request, env: Env, ctx: Context) {
  const ip = request.headers.get("CF-Connecting-IP");
  if (env.RATE_LIMITER && ip) {
    const {success} = await env.RATE_LIMITER.limit({key: ip});
    if (!success) {
      return new Response("Too many requests. Please wait a few seconds and try again.", {
        status: 429,
        headers: {"Content-Type": "text/plain; charset=utf-8", "Retry-After": "10", "Cache-Control": "no-store"},
      });
    }
  }
  return handler.fetch(request, env, ctx);
}

export default {
  fetch: handleFetch,
  scheduled(controller: ScheduledController, env: Env, ctx: Context) {
    // The minute cron only checks for live series; the half-hourly ones start the data refreshes.
    if (controller.cron === liveCron) ctx.waitUntil(dispatchLiveWatch(env, ctx));
    else ctx.waitUntil(dispatchRefresh(env, controller.cron));
  },
};
