# Nightshift · Deadlock Match Lab

React/TypeScript and Vinext application for exploring weekly Night Shift matches. The two primary views are Night Shift and Tracked pro builds. The regional leaderboard and its API route have been removed.

## Current collection

The pro archive covers verified tournament games played since the September 29, 2026 City Never Sleeps update. The importer discovers events through Liquipedia and loads available match telemetry through Deadlock API. It reports completed maps without published IDs, unavailable telemetry, and conflicts that need source verification.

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

The decoder checks each player's `stats[].player_damage` at every shared timestamp. When a historical replay has mismatched samples, the chart labels the discrepancy and preserves the reported values. The source values are sampled cumulative data; lines between samples are visual interpolation and hover snaps to known sample times. These are not hit-by-hit replay events. Percentages use all source totals even when a line is hidden.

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
- `tests/normalization.test.mjs`: validates recorded samples and keeps strict reconciliation checks for the original verified matches.

Run `npm run dev`. Check with `node --test tests/normalization.test.mjs` and `node node_modules/typescript/bin/tsc --noEmit`. Regenerate after registry/catalog changes with `node scripts/normalize-collection.mjs`; build using `npm run build`.

## Ranked snapshot

Run `node scripts/sync-ranked.mjs --patch 2026-11-05T05:02:30Z` to import the Nov. 4 gameplay patch and rebuild `lib/data/ranked.json`. The timestamp is the published patch date in UTC. Running the script without `--patch` imports the preceding 72 hours. The roster is deduplicated by Steam account from the curated Night Shift archive. The bulk query filters for standard ranked matches and requests game summaries, tracked players, items and final stats. The site serves the saved snapshot until another import and deployment. Patch filters group matches by published gameplay update date.

Opening a ranked chart fetches archived timelines for that match on demand. Both tabs and any tracked teammates share the same cached match details. Steam fallback is disabled. The feed and builds stay available when the provider has no detailed telemetry.

## Automatic Cloudflare updates

The Cloudflare project has two GitHub Actions workflows. They share a deployment queue so their data changes and checkpoint commits run in order.

| Workflow | Schedule | Data |
| --- | --- | --- |
| Refresh DLPRO ranked matches | Every two hours at minute 17 UTC | Ranked games for tracked Night Shift accounts |
| Refresh DLPRO pro matches and scrims | Every 12 hours at 02:47 and 14:47 UTC | Official tournament games and qualifying scrims |

1. Push both workflows, the shared action in `.github/actions/publish-refresh`, and the collection scripts to the repository's default branch.
2. In **Settings → Secrets and variables → Actions**, confirm the existing **CLOUDFLARE_ACCOUNT_ID** and **CLOUDFLARE_API_TOKEN** secrets for the configured Worker. Set **LIQUIPEDIA_CONTACT** to the project contact for pro imports. See the [Liquipedia API terms](https://liquipedia.net/api-terms-of-use).
3. In **Actions → Refresh DLPRO pro matches and scrims → Run workflow**, select the default branch and enable **Scan every archived tournament since City Never Sleeps** to retry the full historical scan. Leave it off for a routine refresh.
4. Change the `schedule` cron in the matching file under `.github/workflows/` to adjust either timer. GitHub runs them while your PC is off.

The ranked feed keeps up to 30 days and checks the last six hours again for late indexing. The pro importer keeps the existing archive and adds validated games. The scrim importer checks recent custom games for at least four players from a tracked team's roster. Each successful scheduled deployment saves changed data back to GitHub. Start future updates from the latest commit. Failed imports and builds are visible in the Actions log, and a failed import keeps its prior snapshot.

## References

- https://liquipedia.net/deadlock/Deadlock_Night_Shift — event, series, draft, and VOD information derived from Liquipedia contributors. Source event pages and revision IDs are recorded in the registry.
- https://liquipedia.net/api-terms-of-use — official MediaWiki API usage requirements.
- https://api.deadlock-api.com/docs and https://api.deadlock-api.com/openapi.json — community API, not official Valve API.
- https://github.com/SteamDatabase/Protobufs/blob/master/deadlock/citadel_gcmessages_common.proto — damage and gold-source schemas.
- https://deadlock.wiki/Boon — boon/ability-point/unlock game artwork.
- https://buildlock.io/ — original UX reference; no proprietary Buildlock dataset copied.

Deadlock and game artwork belong to Valve. Independent, unaffiliated project.

### Keeping official matches out of scrims

The importer saves tournament brackets in `lib/data/official-brackets.json` as soon as a scan completes. A published tournament match ID is excluded from Scrims even when detailed replay data is unavailable. A private lobby that matches an unresolved bracket's teams and scheduled window stays in `lib/data/scrim-review.json` until the bracket is resolved. The next pro refresh tries to link held lobbies when both sides' six hero picks, the duration and the winner agree and there is one unambiguous candidate. The app shows the confirmed series result and the count of archived maps when replays are missing.

If the tournament scan fails, the workflow rechecks the existing scrim feed and waits for a successful bracket scan before posting new scrims. Keep the `LIQUIPEDIA_CONTACT` repository secret configured for automatic imports.

### Pro rankings and scrim form

The pro refresh saves each event's USD prize pool and format. DLPRO assigns S-tier to offline events with at least $10,000, then uses minimum prize pools of $5,000 for A-tier, $1,000 for B-tier, $300 for C-tier, and $100 for D-tier. The NA and EU pro boards start teams at 1,000 Elo. A-tier series use K=40 and B-tier series use K=20. Teams earn a one-time attendance bonus of 20 Elo at A-tier events or 15 Elo at B-tier events after their first recorded map. Qualifiers share the parent event's tier and attendance bonus. When Liquipedia has a completed result, a series can count even if a replay is missing. Teams appear on the pro leaderboard after five completed rated series. Each completed Night Shift edition closes the region's rating week. For teams already in the rating pool, the inactivity penalty starts at 10 Elo and is multiplied by 1.5 each consecutive inactive week. Recorded official play resets the streak, including attendance at unrated events.

The scrim importer rechecks seven days of private games. Each patch starts from each team's official Elo at the patch's published timestamp. Eligible scrims are assigned by match start time and update that patch's scrim Elo when completed. Both teams need at least four core players. The scrim archive and ranked matches default to the newest published patch.

### Team rebrands and regional coverage

Add the previous name and URL slug to the team's aliases in `lib/data/team-directory.json` when a rebrand or organization pickup is confirmed. Keep source names on historical records. Profiles, standings and scrims use the current name, and an old profile URL redirects to the current team. APAC tournaments are excluded from discovery, replay imports and tracked roster seeding.
