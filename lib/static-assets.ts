import {env} from 'cloudflare:workers';

type Assets = {fetch(request: Request): Promise<Response>};

/** A JSON file from the site's static files (public/, as served), read through the Worker's ASSETS binding (see
    "assets" in wrangler.jsonc). Large data that only some pages need is published this way instead of being
    bundled into the Worker, which keeps its code small and its memory low. undefined when there is no such file. */
export async function readStaticJson<T>(path: string): Promise<T | undefined> {
  const assets = (env as {ASSETS?: Assets}).ASSETS;
  if (!assets) return undefined;
  // The host is ignored in production; the dev server only answers its own (localhost).
  const response = await assets.fetch(new Request(`http://localhost/${path.replace(/^\//, '')}`));
  return response.ok ? await response.json() as T : undefined;
}
