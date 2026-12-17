<div align="center">
  <img src="public/fox.svg" width="76" alt="">
  <h1>TossFox</h1>
  <p><strong>Send files between two browsers with a QR code.</strong><br>
  No account, app install, or shared drive required.</p>
  <p>
    <a href="#run-it-locally">Quick start</a> &nbsp;·&nbsp;
    <a href="#watch-a-transfer">Demo</a> &nbsp;·&nbsp;
    <a href="#how-it-works">Architecture</a> &nbsp;·&nbsp;
    <a href="#host-it-on-cloudflare">Self-hosting</a> &nbsp;·&nbsp;
    <a href="LICENSE">AGPL-3.0</a>
  </p>
  <img src="docs/pair.png" width="920" alt="TossFox pairing screen with a file drop area and an example QR code">
</div>

**[Open TossFox](https://tossfox.com/)** · [Transfer guides](https://tossfox.com/guides/) · [Privacy](https://tossfox.com/privacy/)

## Run it locally

You need [Node.js](https://nodejs.org/) 22.12 or later and two devices on the same trusted Wi-Fi network.

```sh
git clone https://github.com/sankhyanreyansh/tossfox.git
cd tossfox
npm ci
npm start
```

1. Open [localhost:3030](http://localhost:3030) on the computer running the server.
2. Scan **your own screen's QR code** with the phone camera, or open the copied link on the second device.
3. Drop a file on either screen. Choose **Send file** on one device, then **Accept** and **Save file** on the other.

Keep the HTTP server on a trusted LAN. [Troubleshooting](docs/local.md)

## Watch a transfer

<p align="center">
  <a href="https://github.com/sankhyanreyansh/tossfox/raw/refs/heads/main/docs/transfer.mp4"><img src="docs/transfer.webp" width="800" alt="TossFox pairs a Mac and an Android phone by QR code. Sunset.jpg is sent from the Mac, accepted on the phone and saved. Download the video with sound."></a>
</p>

*26-second demo based on a real transfer. The devices, scan and progress are animated.*

Send files, folders (as ZIPs), pasted screenshots or text. Choose **Remember device** on both ends to reconnect automatically.

**Closed a tab?** Reopen TossFox in the same browsers within 24 hours. Pair again if needed, then send and accept the same file. TossFox verifies saved progress and transfers the remaining bytes. Cancel clears progress.

## How it works

```mermaid
flowchart LR
    A["Browser A"] <-->|"Encrypted signaling"| S["Pairing server"]
    S <-->|"Encrypted signaling"| B["Browser B"]
    A <==>|"Direct WebRTC"| B
    A <-.->|"Encrypted frames"| R["Fallback relay"]
    R <-.->|"Encrypted frames"| B
```

- **Pairing** uses a secret in the link fragment. Compare the six digits in **Devices** before sharing sensitive files. Direct WebRTC can reveal your IP to the peer.
- **Speed** adapts to delivery rate and latency. The hosted app can try the encrypted relay on slow connections. Override the route in **Devices**.
- **Recovery** replays missing messages after short outages. The receiver can save 512 KiB checkpoints in local browser storage and verifies SHA-256 before delivery. Both tabs must be open for data to move. No server stores your file.
- **Limits** depend on device storage and browser support. The hosted web relay shares 1 GiB per connection including overhead, 8 GiB per UTC day and 100 GiB per month.

[Security and storage details](SECURITY-REVIEW.md)

## Host it on Cloudflare

The hosted build uses Workers for static assets and WebSocket upgrades, and Durable Objects for pairing and relay accounting. Paid TURN credential issuance is off by default.

1. Install dependencies with `npm ci`. Run `npm run edge` to test the Worker at `https://127.0.0.1:8787` using a local development certificate.
2. Choose your Worker name in [wrangler.jsonc](wrangler.jsonc). Replace the TossFox WebSocket hosts in [cloud/_headers](cloud/_headers) with your own `wss://` origin. Keep the rest of the security policy intact.
3. Run `npx wrangler login`, check the account with `npx wrangler whoami`, then run `npm run check` for a build and two deployment dry runs.
4. Run `npm run preview` to publish to your public Workers subdomain. Visit `/health`, then test pairing from another network.

**Custom domain:** The release configuration in [build.js](build.js) targets TossFox's own domain and Worker name. Change both before using `npm run deploy`. For your own preview, update the preview social image origin in [site/render.js](site/render.js). Review [deployment and spending controls](DEPLOYMENT.md) before opening access.

## Development

| Command | What it checks |
| --- | --- |
| `node --test cloud/guards.test.js` | Batch consent, relay quotas and transfer windows |
| `npm run check` | Browser bundle and Worker configurations |
| `npm test` | Two-browser transfers with the local server running |
| `node resume.test.mjs` | Restart recovery and byte counts with the local server running |
| `npm run test:edge` | Pairing, reconnection and WebRTC routes with the local Worker running |

[Contributing](CONTRIBUTING.md) · [Reporting a vulnerability](SECURITY.md) · [GNU AGPL v3 only](LICENSE)
