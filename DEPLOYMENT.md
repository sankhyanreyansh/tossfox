# TossFox cloud deployment

The hosted build uses same-origin WSS signaling via Cloudflare Workers and hibernating Durable Objects. The Node server remains a separate LAN option. Do not expose the LAN server publicly.

## Local verification

Use Node 22.12+ (tested with Node 26), Chrome, and Go 1.26.5+ for the isolated relay fixture.

1. Run `npm ci` and `npm run check`. The latter builds the static bundle and performs two deployment dry runs. The generated `wrangler.live.json` comes from `build.js` and `wrangler.jsonc`.
2. Run `npm run edge`. This serves the Worker locally on loopback using a development HTTPS certificate. It is not a phone-accessible public site.
3. From a second shell run `npm run test:edge`. The test browser ignores the self-signed certificate for this loopback test. Both browser contexts use the production signaling client. Tests validate the Cloudflare ICE response format with fixtures, then substitute an isolated direct path or a local Pion TURN server for remote services. They verify the selected path with WebRTC statistics. The test-only Go server uses a random port and password and only permits loopback peers. No Go binary is deployed.
4. For the separate LAN build use `npm start` and `LARGE_RELAY=1 npm test` in another shell. These extended tests include file integrity checks across mid-transfer outages. Run `node resume.test.mjs` to close both browsers, restart their isolated profiles and verify transmitted bytes, changed-file handling and cleanup. Set `PEER=webkit` or `PEER=firefox` for another receiver.

5. Run `node --test cloud/guards.test.js` for consent, window and budget boundaries. With the local Worker running, use `LOCAL=1 node cloud/smoke.mjs` for a direct-to-relay switch and verified downloads in both directions.
6. After building the test fixture, `PEER=firefox node cloud/bench.mjs` or `PEER=webkit node cloud/bench.mjs` uses an installed Playwright browser with Chrome. Add `WS=1` to force the encrypted web relay. For a slow WebRTC path run `DELAY_MS=125 DROP_EVERY=50 BYTES=500000 node cloud/bench.mjs`. For an automatic mid-transfer switch run `SWITCH=1 DELAY_MS=125 DROP_EVERY=50 BYTES=7000000 node cloud/bench.mjs`. Delay and loss apply only to the loopback TURN fixture, so the switch test checks recovery, not comparative speed.

## Before going live

The following commands publish or change Cloudflare resources. Run only at release time. The preview Worker is called `tossfox`. The live Worker `tossfox-live` is isolated from the preview and binds the apex domain `tossfox.com` only. Check for existing DNS conflicts first. Enable HTTPS redirects on the zone and check the certificate.

1. Sign in with `npx wrangler login` and confirm the target account using `npx wrangler whoami`. Check the Workers subdomain. The default deployment requires no TURN credentials.
2. For the public workers.dev preview, run `npm run preview`. Check that `/health` reports `meteredRelay` true and `turnConfigured` false. Run `node cloud/smoke.mjs` to check route switching against the preview. This uses a few MiB of relay credit and a synthetic test file.
3. Test Wi-Fi to mobile data and a distant peer in both directions. Include a multi-minute video, a folder, cancellation, a network switch and reopening a saved device. Open **Devices** to compare verification codes and inspect the connection path. Check Safari and Chrome on physical phones.
4. Review [security and spending](SECURITY-REVIEW.md), the account billing dashboard and privacy disclosures. Publish the corresponding source and license link. Repeat `npm run check`.
5. At launch run `npm run deploy` and repeat tests on the live domain. The preview and live origins have independent browser storage and budgets. Pair again after the move.
6. To roll back the live Worker, review versions and run `npx wrangler rollback --config wrangler.live.json`. Rollback can restore earlier credential issuance logic. It does not undo DNS or revoke credentials.

## Spending controls

- The hosted client prefers WebRTC. If it cannot connect, it tries an encrypted WebSocket relay. Either user can switch routes in Devices. The shared budget object reserves 4 MiB at a time up to 8 GiB per UTC day and 100 GiB per calendar month per deployment. Reservations are nonrefundable. Each relay frame costs at least 1 KiB. Both directions share 1 GiB per connection. The client estimates overhead before sending. A transfer can still stop if simultaneous traffic exhausts the budget.
- To shut down web relay traffic set `DISABLE_RELAY` to the string `true` in the Worker environment. Preserve settings in Wrangler configuration before redeploying. Leave `ENABLE_TURN` unset. Direct transfers remain available. Changing or deleting the budget namespace can reset counters.
- Enabling TURN requires a separate decision to accept overage risk. It requires `ENABLE_TURN` set to the string `true` and both Worker secrets `TURN_KEY_ID` and `TURN_KEY_API_TOKEN`. Keep secrets out of browser code and Git. `DISABLE_TURN=true` takes precedence. Issuance is limited to 20 pairs per UTC day and 150 per calendar month, requesting 300-second credentials. This limits issuance only. It cannot cap TURN egress. Existing credentials may remain valid. Use the [Realtime dashboard](https://developers.cloudflare.com/realtime/turn/) to manage keys.
- See [Cloudflare spending limits](https://developers.cloudflare.com/billing/manage/spend-management/) before changing account-wide settings. Traffic quotas are separate from provider charges for requests, compute and storage.

## Local emergency-stop check

With a current build, run `npx wrangler dev --local --ip 127.0.0.1 --port 8791 --local-protocol https --var DISABLE_RELAY:true --persist-to .wrangler/disabled-test`. In another shell run `node cloud/disabled.mjs` to confirm that both devices receive a limit message and direct pairing works.

## WebKit video download regression

With the Playwright WebKit browser installed, run `node cloud/storage-test.mjs` and `PERSIST=1 node cloud/storage-test.mjs` to test both ephemeral and persistent profiles. Both verify that temporary records have been cleared and that the download still works twice. Use `MIB=205` for a larger fixture or `PEER=chrome` for an isolated Chrome profile.

For an end-to-end local check, start the local Worker and build the TURN fixture as above. Generate a video larger than 32 MiB with FFmpeg and test both routes.

```sh
ffmpeg -f lavfi -i 'testsrc2=size=1280x720:rate=30' -t 16 -vcodec libx264 -preset ultrafast -b:v 20M -movflags +faststart .wrangler/receiver-check.mp4
WS=1 PEER=webkit VIDEO=1 node cloud/bench.mjs
PEER=webkit VIDEO=1 node cloud/bench.mjs
```

## Site assets and search

The build creates two independent asset directories. The default Worker uses `dist/` with a noindex meta tag and response header. Production uses `dist-live/` with canonical URLs based on the domain in `build.js`. The production robots file announces the sitemap. Keep the preview out of search results when updating either build.

Edit the six articles in `site/guides.js`. The guide pages use static HTML and start no pairing sessions. Run `node site/artwork.mjs` with Chrome installed after building to regenerate the sharing card and PNG icons from the local fonts and SVGs. Run `npm run check` again to build and validate the result.

After the custom domain is live, check its HTML and response headers for accidental noindex directives. Verify the domain in Search Console, submit `https://tossfox.com/sitemap.xml` and inspect the homepage and one guide. Avoid submitting invitation URLs or the preview hostname.
