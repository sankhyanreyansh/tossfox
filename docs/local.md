# Local network guide

Pair two browsers and send files in either direction. The Cloudflare build supports direct WebRTC with STUN and an encrypted, metered web relay. Open **Devices** to see the route and switch during a slow transfer. The hosted web relay shares 1 GiB per connection across both directions, including overhead, with daily and monthly limits. Direct transfers have no application size limit. Paid TURN issuance defaults to off. The local Node build works on trusted Wi-Fi.

See [deployment and testing](../DEPLOYMENT.md) for the cloud build. The instructions below are for the LAN server.

## Run locally

Use Node.js 22.12 or newer. Run `npm ci`, then `npm start`. Open http://localhost:3030 on the laptop. Scan the code using the phone camera, or open the copied link on the other device. Select files, send, accept each file, and choose **Save file**. Keep both pages in the foreground.

While paired, use **Send text or link** for messages up to 6,000 characters, or paste a screenshot directly onto the page. The sender can pause and resume a live file transfer. Either party can cancel the current file without unpairing. The next queued file will still be offered.

- Allow incoming connections to Node if macOS prompts. Both devices must be able to reach the laptop on TCP port 3030. Guest Wi-Fi may isolate devices.
- The server listens on all IPv4 interfaces. To change the address printed in QR codes or the listening port, set LAN_IP or PORT before starting. Restart after network or source changes.
- A link pairs one guest. Disconnecting invalidates it. If you've received files, save them before starting a new pairing.

## Devices and reconnecting

Open **Devices** on each device to change its own name. Pair by QR once, choose **Remember device**, and confirm **Remember** on the other screen. Bookmark the page on each device after pairing, when the invitation fragment has disappeared. Open those pages again to connect automatically. The first available saved peer connects. Only one peer is active at a time. Use one tab per device.

Each browser stores a shared pairing secret and the device name locally after approval. **Disconnect** ends the current session. **Devices → Forget** removes a saved pairing locally and asks a connected peer to remove it too. If the peer was offline, remove its entry there as well. Clearing browser data, using another browser or changing the site address can require another QR scan.

Brief network drops are recoverable even for a one-time pairing. Keep both tabs alive and return to the same Wi-Fi. The peers exchange session IDs and ordered message counts, replay unacknowledged frames and verify the completed file. After a reload or browser restart, reopen the same site in both original browser profiles within 24 hours. Use a fresh QR code for one-time pairings. Send and accept the same file again. The receiver checks saved blocks against the sender’s SHA-256 digest and continues at the verified offset. For batches, reselect only unfinished items. Cancel discards progress.

## Folders and batches

Use **Choose folder** where supported or drag a folder onto the page in a desktop browser. Each folder streams as an uncompressed ZIP containing its files and relative paths. Extract it after saving. Empty directories are omitted.

For multiple files, expand the file count to review the names and sizes. **Accept all** applies to the listed files in order, and each has its own **Save file** action. Approval resets if the next offer differs from the list. Batches larger than 4,096 items or 512 KiB of metadata fall back to individual acceptance. Use folder transfer for a single download.

## Scope

This is a LAN preview. Use non-sensitive test files. The page is served via HTTP, so a network attacker can modify the delivered code. Anyone with the link can attempt to pair. Do not expose this server to the internet.

The URL fragment holds a random invitation secret. The server matches WebSockets by a derived room ID. Clients encrypt signaling and fallback data with TweetNaCl. WebRTC uses a reliable ordered data channel with local ICE candidates. If unavailable, the server forwards encrypted frames in memory. No cloud services, external STUN servers, or server-side file storage are required.

Each transfer uses 16 KiB frames, an adaptive 512 KiB to 4 MiB acknowledgement window and SHA-256 verification. Files larger than 512 KiB can use receiver-side IndexedDB checkpoints. For individually accepted files over 200 MiB with a system save picker, the receiver copies verified data to the chosen destination. With insufficient staging space it can stream directly there without checkpoints. Other downloads use a Blob. Without browser storage, files up to 32 MiB can still transfer in memory. There is no fixed file size ceiling in TossFox. Storage quota, export memory, and browser download limits still apply. Leave room for both temporary data and the final download.

TossFox removes staged data after export, cancellation or an intentional disconnect. After a tab crash, leftover pieces older than a day are cleared on the next staged transfer. Clearing site data also removes them. Device labels can be changed by the other user. Confirm who scanned the code before remembering a device.

## Test

With Chrome and unzip installed and the server running on the default port, run `npm test`. The tests decode a screenshot of the rendered QR, connect isolated Chrome profiles, and exercise the default route, forced direct path and forced relay. The direct test disables mDNS address masking only in the disposable test browser.

The suite includes Android user-agent detection, text delivery, pause and cancellation, device naming, remembered pairing, forgetting, ZIP extraction, batch approval, a 205 MiB download comparison across a simulated network interruption, and a staging cleanup check. Use `LARGE_RELAY=1 npm test` to repeat that download over the relay. Chrome mobile emulation does not establish physical phone compatibility.

## License

[GNU AGPL version 3](LICENSE) (AGPL-3.0-only). The cloud build includes third-party notices at /licenses.txt.
