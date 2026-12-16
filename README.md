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

Keep both tabs open until the file is saved. The local server uses HTTP and listens on your network. Keep it off the public internet. If the phone can't connect, check [LAN setup and troubleshooting](docs/local.md).

## Watch a transfer

Scan the Mac’s QR code with an Android phone, drag in a photo, then accept and save it on the phone.

<p align="center">
  <a href="https://github.com/sankhyanreyansh/tossfox/raw/refs/heads/main/docs/transfer.mp4"><img src="docs/transfer.webp" width="800" alt="TossFox pairs a Mac and an Android phone by QR code. Sunset.jpg is sent from the Mac, accepted on the phone and saved. Download the video with sound."></a>
</p>

[Download the demo with sound](https://github.com/sankhyanreyansh/tossfox/raw/refs/heads/main/docs/transfer.mp4) · MP4 · 26 seconds · 1080p60 · 9.7 MB

*Based on a real transfer between WebKit on macOS and Chrome in Android emulation. The devices, scan and progress are animated.*

| To send… | Use… |
| --- | --- |
| A folder | **Choose folder** or drag a directory onto the page. The receiver gets a ZIP with relative paths preserved. |
| A screenshot | Paste it directly onto the page after pairing. |
| A link or a short note | **Send text or link**. The receiver can copy up to 6,000 characters. |
| Files to the same device tomorrow | **Remember device** on one screen, then confirm on the other. Open the same site in both browsers to reconnect. |

## How it works

```mermaid
flowchart LR
    A["Browser A"] <-->|"Encrypted signaling"| S["Pairing server"]
    S <-->|"Encrypted signaling"| B["Browser B"]
    A <==>|"Direct WebRTC"| B
    A <-.->|"Encrypted frames"| R["Fallback relay"]
    R <-.->|"Encrypted frames"| B
```

**Pairing.** An invitation carries a random secret in its URL fragment. The browsers derive a room ID from that secret. The server matches two connections using the ID. Compare the six digits in **Devices** with the other person before sharing sensitive files.

**Transfer.** The browsers try a WebRTC data channel first. If that fails, the server forwards encrypted data over WebSockets. On the hosted build, open **Devices** to see the route or switch during a slow transfer. Direct connections can reveal each peer's IP address to the other.

**Recovery.** Each browser tracks acknowledged data. After a brief interruption the sender replays the missing portion. The receiver checks the completed file against the sender's SHA-256 digest. Refreshing or closing a tab loses the active transfer.

### Where does the file go?

The receiver prepares the download locally. TossFox has no server-side file store. Both people need to be online at the same time.

- **Direct transfers** have no application size limit. Available storage, memory and browser download limits still apply.
- **The hosted web relay** allows 1 GiB per connection across both directions, including overhead. Default shared budgets are 8 GiB per UTC day and 100 GiB per calendar month.
- **Browser storage** stages files over 32 MiB in IndexedDB unless the browser can write directly to a chosen file. Remembered devices store a pairing secret locally. Use **Devices → Forget** on shared computers.

See the [security review](SECURITY-REVIEW.md) for the trust model, cleanup behavior and remaining risks.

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
| `npm run test:edge` | Pairing, reconnection and WebRTC routes with the local Worker running |

[Contributing](CONTRIBUTING.md) · [Reporting a vulnerability](SECURITY.md) · [GNU AGPL v3 only](LICENSE)
