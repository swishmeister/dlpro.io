import handler from "vinext/server/fetch-handler";

/* Hourly data refreshes. GitHub only runs scheduled workflows on a best-effort basis and was skipping
   most of them, so Cloudflare Cron Triggers (see wrangler.jsonc) start the refresh workflows instead,
   exactly like pressing "Run workflow" on GitHub: ranked on the hour, pro matches and scrims at half past,
   so the two never queue behind each other. */
type Env = {
  GITHUB_REPO?: string;
  GITHUB_WORKFLOW?: string;
  GITHUB_COMPETITIVE_WORKFLOW?: string;
  GITHUB_DISPATCH_TOKEN?: string;
  RATE_LIMITER?: {limit(options: {key: string}): Promise<{success: boolean}>};
};
type ScheduledController = {cron: string; scheduledTime: number};
type Context = {waitUntil(promise: Promise<unknown>): void};

const competitiveCron = "30 * * * *";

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
    ctx.waitUntil(dispatchRefresh(env, controller.cron));
  },
};
