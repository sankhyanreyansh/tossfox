# TossFox security review, 14 December 2026

Scope covers the hosted browser client, Worker, pairing Durable Object, relay budget, local staging and build configuration. This is a code review with functional tests. It excludes an independent cryptographic audit, third-party penetration testing, Cloudflare account access controls and physical device testing.

## Findings and changes

| Priority | Finding | Change and evidence |
| --- | --- | --- |
| High | Short-lived TURN credentials allowed traffic outside the app's byte counters. | Stopped issuing them by default. Verified preview configuration and exercised the metered relay in both directions. Previously issued credentials requested a one-hour lifetime. Disabling issuance does not revoke them. |
| High | A sender could extend the batch list after consent. | Seal the list at the first offer, require ordered matches by ID, name and byte count, and reset consent on mismatch. Tests cover appending, replacement and an extra file. |
| Medium | A malformed transfer could consume memory, stall progress or report false completion. | Validate frame lengths and acknowledgements, check completion against the declared length and SHA-256, bound metadata, outstanding messages and incoming queues, and restrict control-message volume. |
| Medium | Relay payloads need protection independent of the invitation link. | Encrypt hosted relay frames with distinct sending and receiving keys derived from the pairing secret and connection ID. Authenticate the frame type and check ordering. Reject malformed public keys and all-zero shared points. |
| Medium | A broad WebSocket destination policy allowed unrelated hosts. | Restrict connections to self and the two assigned TossFox hosts. Verified CSP, HSTS, frame denial, no-referrer, permissions and nosniff headers on the preview. |

## Trust and residual risk

- **Peer identity.** Anyone holding an unused invitation can try to pair. The link secret is in the URL fragment. A derived identifier reaches the server. Invitations expire after ten minutes if unused. Compare the six digits in Devices through a trusted channel before sending sensitive data or remembering a peer. Device names are self-reported. A matching checksum establishes transfer integrity, not the safety or origin of the file.
- **Endpoint trust.** A compromised browser, build or site can access data before encryption. The site serves its own scripts and fonts. The separate HTTP LAN build assumes a trusted network. Never expose it publicly. Saved pairing secrets are stored in browser storage. Forget a lost device on the remaining device. Saved pairings do not provide forward secrecy against later disclosure of that secret for captured web relay sessions.
- **Metadata and storage.** WebRTC can disclose network addresses to the peer. Cloudflare handles IP addresses, timing, room identifiers, traffic sizes and encrypted frames on relay routes. The Worker stores quota counters and connection state, with no file storage service. The receiver may stage unencrypted pieces in IndexedDB. After a crash, cleanup runs on the next staged transfer for pieces older than a day. Clearing site data also removes pairing secrets. Review provider logging and retention before publishing privacy claims.
- **Availability and spending.** One shared Durable Object per deployment reserves relay credit transactionally and denies new grants on failure. Each connection shares 1 GiB across both directions. The shared allowance is 8 GiB per UTC day and 100 GiB per calendar month. It counts reservations including overhead. Direct WebRTC does not consume relay credit. See [operating instructions](DEPLOYMENT.md) for the kill switches. A reconnect starts a new connection allowance but draws on the same shared pool.
- **Remaining abuse risk.** Requests, signaling and compute can accrue usage outside the relay allowance. Origin validation and 60 upgrades per minute per IP per Cloudflare location reduce casual abuse. They do not authenticate clients or guarantee availability. Someone could consume the shared allowance and interrupt legitimate transfers. The app does not set a maximum Cloudflare invoice. Review [account-level limits](https://developers.cloudflare.com/billing/manage/spend-management/) before public promotion. Consider retiring unused TURN keys once the fallback is confirmed.
- **Launch decision.** Suitable for a limited preview. Before launch, review billing and alert settings, retest the intended international route and physical mobile browsers, publish the matching source and notices, and complete the privacy disclosures. The production domain has not been deployed as part of this review.

## Evidence

- npm audit for all dependencies and runtime-only dependencies reported zero known vulnerabilities at review time. Both Worker dry runs passed.
- Guard tests cover UTC daily and monthly boundaries, the optional TURN credential limits, malformed frames, batch consent and sender window bounds. An isolated local Worker with DISABLE_RELAY=true confirmed that direct pairing remained available and both peers saw the refusal when switching to relay.
- The Worker tests exercised origin rejection, expiry boundaries, saved pairing, direct WebRTC and a loopback TURN fixture. Chrome exchanged files with Firefox and Playwright WebKit over WebRTC and the encrypted web relay. WebKit testing does not establish iPhone Safari compatibility.
- A slow simulated WebRTC transfer switched routes and completed byte-for-byte. Delay and loss were applied to the local TURN fixture only. The web relay used loopback in that test. No international speed claim follows from it.
- The deployed workers.dev preview switched direct to relay and back, with verified files of 5,200,000 bytes and 150,000 bytes in opposite directions. Separate LAN tests verified 205 MiB recovery on direct and local relay routes, staging cleanup, batch acceptance, folder integrity, device pairing and cancellation.
