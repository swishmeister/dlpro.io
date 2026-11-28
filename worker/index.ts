import handler from "vinext/server/fetch-handler";

/* Hourly data refresh. GitHub only runs scheduled workflows on a best-effort basis and was skipping
   most of them, so a Cloudflare Cron Trigger (see wrangler.jsonc) starts the ranked refresh workflow
   instead, exactly like pressing "Run workflow" on GitHub. */
type Env = {
  GITHUB_REPO?: string;
  GITHUB_WORKFLOW?: string;
  GITHUB_DISPATCH_TOKEN?: string;
};
type ScheduledController = {cron: string; scheduledTime: number};
type Context = {waitUntil(promise: Promise<unknown>): void};

async function dispatchRefresh(env: Env) {
  const repo = env.GITHUB_REPO, workflow = env.GITHUB_WORKFLOW, token = env.GITHUB_DISPATCH_TOKEN;
  if (!repo || !workflow || !token) {
    console.error("Hourly refresh skipped: set GITHUB_REPO and GITHUB_WORKFLOW vars and the GITHUB_DISPATCH_TOKEN secret.");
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
    body: JSON.stringify({ref: "main"}),
  });
  if (response.status !== 204) {
    console.error(`Hourly refresh dispatch failed: GitHub returned ${response.status} ${await response.text()}`);
  } else {
    console.log(`Dispatched ${workflow} on ${repo}.`);
  }
}

export default {
  fetch: handler.fetch,
  scheduled(_controller: ScheduledController, env: Env, ctx: Context) {
    ctx.waitUntil(dispatchRefresh(env));
  },
};
