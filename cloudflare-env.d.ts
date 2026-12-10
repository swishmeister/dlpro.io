declare namespace Cloudflare {
  interface Env {
    DB?: D1Database;
    BUCKET?: R2Bucket;
    /** Live series' match IDs (lib/live-match.ts). */
    LIVE_MATCHES?: KVNamespace;
    /** Bearer token the stream watcher posts live match IDs with. */
    LIVE_PUBLISH_TOKEN?: string;
  }
}
