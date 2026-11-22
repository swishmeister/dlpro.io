# Nightshift · Deadlock Match Lab

React/TypeScript and Vinext application for exploring weekly Night Shift matches. The two primary views are Night Shift and Tracked pro builds. The regional leaderboard and its API route have been removed.

## Current collection

14 verified NA/EU games from Night Shift #65 and #64, including challenger matches and finals (168 player builds). Event dates are November 18 and November 11, 2026, using the event's Eastern calendar date so matches that cross midnight UTC stay together. These dates come from event/match records rather than a hardcoded weekday. The old #29 games are retained only as regression fixtures and are not displayed.

`lib/data/registry.json` uses Liquipedia's wiki API for event dates, patch, teams, bracket order, results, game IDs, VODs, and picks and bans. The registry keeps the source page and revision. Deadlock API provides the in-game telemetry, shop assets, and account IDs. The series overview adds those stats across completed games by team and Steam account.

Liquipedia lists #65 EU Finals Game 1 as `139876239`. The game API identifies that ID as an aborted 85-second lobby. The registry preserves the listed ID and uses `139878037`, which matches the wiki's 36:32 duration, winner, and both lineups.

## Implemented UI

- Newest-first weekly tournament groups, series cards, and region and text search.
- Series overlay with team totals, a player breakdown, and team-filterable Liquipedia draft totals. Each game opens its own scoreboard and links to the Liquipedia VOD when listed.
- Expandable match scoreboard, current shop artwork, hero portraits and final loadouts.
- Selecting a series, game, or player opens details above the archive. Back controls move between levels. Outside click, Escape, and Close return to the archive.
- Build inventory scrubber and item purchase order.
- Four-row ability upgrade infographic, using game ability artwork plus unlock/ability-point boon icons. Each column is a recorded event, not an invented boon level. Shows match time and decoded upgrade tier. Missing starting unlocks remain missing.
- Multi-line damage and soul source charts. Hover shows **all** source totals and their percent of the total at the selected recorded sample. Totals/share display toggle, per-source line visibility, and a keyboard/mobile-friendly sample selector with an exact-value table.
- Tracked pro builds uses the archived Steam accounts to show the latest ranked snapshot. The feed includes each tracked player in a shared match, with item builds, ability order and hero trends.
- Match-ID imports stored in this browser, with JSON export of imports. Schema v1 user imports migrate without resurrecting the old bundled #29 examples.

## Source and chart semantics

`lib/deadlock.mjs` is the versioned normalization boundary (schemaVersion 2).

### Damage

Use `match_info.damage_matrix`. `source_details.stat_type` and `source_name` are parallel arrays indexed by `source_details_index`. Select type 0 (ordinary damage), enemy roster slots only, and exclude aggregate `Bullet`, `Ability`, `Melee`, `Misc` entries to avoid double counting their detailed sources. Compressed target arrays omit leading zero samples: right-align with `sample_time_s`, prefixing zeros. Do not left-align or append the final value. Sum target arrays by source at each timestamp.

This decoding is validated against each player's `stats[].player_damage` at **every shared timestamp**, plus final totals, for all 168 current player records. The source values are sampled cumulative data; lines between samples are visual interpolation and hover snaps to known sample times. These are not hit-by-hit replay events. Percentages use all source totals even when a line is hidden.

### Souls

Use each player's `stats[].gold_sources`, adding `gold` and `gold_orbs` per source. The labels follow the protobuf `EGoldSource` enum. Hero kills and assists are kept separate; the aggregate `gold_player` field is not added again. This is collected income, not net worth after spending, sales or death losses. Sources that never contribute are omitted. Unknown enum values retain a numeric source label.

### Abilities and items

Current shop icons use `shop_image_webp` or `shop_image`, preferred over the old inventory-style `image` field. Hero signature order comes from the current asset catalog. `upgrade_info` high 16-bit masks 1, 3, 7 and 15 represent unlocked, tier 1, tier 2 and tier 3 in these fixtures. Unknown masks remain unknown. `sold_time_s` excludes removed/upgraded-away items from reconstructed inventories; patch-specific flags may need more handling later.

Assets and names are current, not historical patch snapshots. Shop/ability images are cached locally for this collection. The three boon icons are game artwork retrieved from Deadlock Wiki's Boon page. The ability grid is an interpretation of recorded metadata, not a pixel-for-pixel copy of the game's build interface.

## Code map and running

- `app/page.tsx`: two-section navigation, grouped match list, overview, player overlay, import UI.
- `components/nightshift/SourceChart.tsx`: multi-series lines, all-source hover, percentage display and sample table.
- `lib/deadlock.mjs`: normalization, source decoding, inventory and event grouping.
- `lib/provider.ts`: server provider requests, timeout, bounded in-memory TTL cache, errors and Retry-After propagation.
- `app/api/matches/[id]/route.ts`: match-ID imports. Uses `disable_steam=true`, so it does not consume the limited Steam metadata fallback budget.
- `lib/data/registry.json`: curated source-backed match registry.
- `lib/data/raw/`: raw metadata with large unused player-position paths removed.
- `scripts/sync-liquipedia.mjs`: refresh bracket and draft data for the curated archive through the Liquipedia MediaWiki API. Set `LIQUIPEDIA_CONTACT` to the project contact for the request header, or pass a saved MediaWiki revisions response as a filename to replay it offline. The sync validates lineups, outcome, and duration before writing the registry.
- `scripts/normalize-collection.mjs`: regenerate published JSON and lightweight event summaries after sync.
- `public/data/matches/`: normalized per-match data, loaded only when a match is opened.
- `tests/normalization.test.mjs`: 22 checks, including all 14 current matches and old regression fixtures.

Run `npm run dev`. Check with `node --test tests/normalization.test.mjs` and `node node_modules/typescript/bin/tsc --noEmit`. Regenerate after registry/catalog changes with `node scripts/normalize-collection.mjs`; build using `npm run build`.

## Ranked snapshot

Run `node scripts/sync-ranked.mjs --patch 2026-11-05T05:02:30Z` to import the Nov. 4 gameplay patch and rebuild `lib/data/ranked.json`. The timestamp is the published patch date in UTC. Running the script without `--patch` imports the preceding 72 hours. The roster is deduplicated by Steam account from the curated Night Shift archive. The bulk query filters for standard ranked matches and requests game summaries, tracked players, items and final stats. The site serves the saved snapshot until another import and deployment. Patch filters group matches by published gameplay update date.

Opening a ranked chart fetches archived timelines for that match on demand. Both tabs and any tracked teammates share the same cached match details. Steam fallback is disabled. The feed and builds stay available when the provider has no detailed telemetry.

## Automatic Cloudflare updates

The Cloudflare export includes the **Refresh DLPRO match data** GitHub Actions workflow. It refreshes ranked matches every two hours and checks Liquipedia for NA and EU Night Shift games daily and on manual runs. The ranked feed keeps up to 30 days and checks the last six hours again for matches the provider indexed late. The tournament archive keeps its existing games and adds completed games after game metadata agrees with the bracket. Newly discovered tournament accounts also receive up to three days of ranked history.

1. Create an empty private GitHub repository and push the **contents** of the extracted `nightshift-cloudflare` folder to its default branch. Include `.github/workflows/refresh-matches.yml`. If you have Git installed, open PowerShell in that folder and replace the example URL with the URL of your new repository.

   ```powershell
   git init -b main
   git add .
   git commit -m "Set up DLPRO"
   git remote add origin https://github.com/YOUR-USERNAME/YOUR-REPOSITORY.git
   git push -u origin main
   ```

2. In GitHub, go to **Settings → Secrets and variables → Actions**. Add `CLOUDFLARE_ACCOUNT_ID` and `CLOUDFLARE_API_TOKEN` as repository secrets. Create the token in your Cloudflare account with deployment access to the existing `nightshift-match-lab` Worker. The export targets the Worker already connected to `dlpro.io`. See [Cloudflare's GitHub Actions setup](https://developers.cloudflare.com/workers/ci-cd/external-cicd/github-actions/) and [Worker permissions](https://developers.cloudflare.com/workers/authorization/).
3. Add `LIQUIPEDIA_CONTACT` as another repository secret using a project contact email for the Liquipedia API. The ranked schedule can run without it. See the [Liquipedia API terms](https://liquipedia.net/api-terms-of-use).
4. On GitHub, open **Actions → Refresh DLPRO match data → Run workflow**. Verify the run succeeds and refresh [dlpro.io](https://dlpro.io). After setup GitHub runs the timer while your PC is off. Scheduled runs deploy when data changes. A manual run also lets you publish code updates.

Each successful scheduled deployment saves the latest data back to the repository. Future edits should start from the latest GitHub version so they include the latest import checkpoint. Failed imports and builds are visible on the **Actions** tab. An unsuccessful ranked import leaves the prior Cloudflare deployment in service.

## References

- https://liquipedia.net/deadlock/Deadlock_Night_Shift — event, series, draft, and VOD information derived from Liquipedia contributors. Source event pages and revision IDs are recorded in the registry.
- https://liquipedia.net/api-terms-of-use — official MediaWiki API usage requirements.
- https://api.deadlock-api.com/docs and https://api.deadlock-api.com/openapi.json — community API, not official Valve API.
- https://github.com/SteamDatabase/Protobufs/blob/master/deadlock/citadel_gcmessages_common.proto — damage and gold-source schemas.
- https://deadlock.wiki/Boon — boon/ability-point/unlock game artwork.
- https://buildlock.io/ — original UX reference; no proprietary Buildlock dataset copied.

Deadlock and game artwork belong to Valve. Independent, unaffiliated project.
