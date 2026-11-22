# Deploy Nightshift on Cloudflare Workers

This export includes the application source, static assets, the Night Shift tournament archive, the ranked match snapshot, and clickable player profiles. Use Cloudflare Workers so the server routes can serve ranked match details and fetch damage and souls timelines on demand.

## Prerequisites

- Node.js 24 and npm
- A Cloudflare account with permission to deploy Workers

## Run locally

Extract the ZIP and open a terminal in the `nightshift-cloudflare` folder.

```sh
npm ci
npm run dev
```

Open the local URL printed in the terminal. To check and preview the production build, run the following commands.

```sh
npm run typecheck
npm test
npm run build
npm run preview
```

## Publish to Cloudflare

```sh
npx wrangler login
npm run deploy
```

The deploy command builds the app and uploads the Worker and its assets. Open the `workers.dev` URL printed by Wrangler. The Worker name is set in `wrangler.jsonc` and can be changed before the first deploy.

The standalone Worker is public unless you configure access restrictions in Cloudflare. To require sign-in, [enable Cloudflare Access for the production URL](https://developers.cloudflare.com/workers/configuration/cloudflare-access/).

[Cloudflare Vite plugin deployment guide](https://developers.cloudflare.com/workers/vite-plugin/get-started/)

## Data and updates

The export contains 14 Night Shift games and a bundled ranked snapshot. The app serves that snapshot locally. It loads detailed ranked timelines from Deadlock API when a viewer opens a match details tab. The project requires no database binding or API key.

To refresh the bundled Nov. 4 gameplay patch snapshot, run the following from the project folder, then deploy the rebuilt app.

```sh
node scripts/sync-ranked.mjs --patch 2026-11-05T05:02:30Z
npm run deploy
```

See [README.md](README.md) for the tournament collection, data sources, and normalization details.

## Automatic updates

See [Automatic Cloudflare updates](README.md#automatic-cloudflare-updates) for one-time GitHub Actions setup.
