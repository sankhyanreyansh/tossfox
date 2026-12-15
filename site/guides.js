// Editorial copy is rendered at build time. Guide pages never open pairing sockets.
export const guides = [
  {
    slug: 'android-to-mac',
    label: 'Android to Mac',
    title: 'Transfer files from Android to Mac',
    intro:
      'Move a camera roll, a PDF or a whole folder from an Android phone to a Mac using the browsers you already have.',
    steps: [
      [
        'Start on your Mac',
        'Open TossFox in Safari or Chrome. Leave the QR code on screen.',
      ],
      [
        'Choose files on Android',
        'Scan the code with your phone’s camera and open the link. Tap <b>Choose files</b>, select the originals from your photo library or file manager, then tap <b>Send</b>.',
      ],
      [
        'Save the files on your Mac',
        'Review the names and sizes. For a batch, expand the list and choose <b>Accept all</b>. Click <b>Save file</b> for each download.',
      ],
    ],
    notes: [
      [
        'Want a single download?',
        'If your Android browser offers <b>Choose folder</b>, select a directory to send it as a ZIP. Otherwise, create a ZIP in a file manager first. On the Mac, double-click the downloaded archive to unpack it.',
      ],
      [
        'Sending the other way',
        'Keep the same pairing. Drag a file from Finder onto the Mac window, then accept and save it on Android.',
      ],
    ],
    related: [2, 3],
  },
  {
    slug: 'iphone-to-windows',
    label: 'iPhone to Windows',
    title: 'Transfer photos and videos from iPhone to Windows',
    intro:
      'Send a video from your iPhone to a Windows PC without waiting for a photo library to sync. Both devices need to stay online.',
    steps: [
      [
        'Open TossFox on the PC',
        'Use Edge or Chrome. On the iPhone, point Camera at the QR code on the PC and open the link in Safari.',
      ],
      [
        'Select a photo or video',
        'Tap <b>Choose files</b> on the iPhone. Pick from your photo library or browse Files, confirm the selection, then send. If the item is stored in iCloud, allow time for it to load.',
      ],
      [
        'Download on Windows',
        'Choose <b>Accept</b>. If a save dialog opens, choose a destination. Otherwise, click <b>Save file</b> after the transfer finishes.',
      ],
    ],
    notes: [
      [
        'Does TossFox compress my video?',
        'TossFox transfers the bytes the browser provides and checks them at the other end. Your photo picker may export a different format. To send a specific file, choose it from Files and check its name and size before sending.',
      ],
      [
        'The download finished but the video won’t play',
        'Check the file extension and try a player that supports the recording format. TossFox does not convert HEVC video or HEIC photos.',
      ],
    ],
    related: [4, 3],
  },
  {
    slug: 'airdrop-alternative',
    label: 'Sharing across platforms',
    title: 'An AirDrop alternative for mixed devices',
    intro:
      'Sharing between a Mac and an Android phone, or an iPhone and a PC? TossFox pairs two open browser tabs. You choose the recipient with a QR code or private link.',
    steps: [
      [
        'Pick the screen to scan',
        'Open TossFox on the laptop or tablet. Scan its QR code with the receiving phone. For two computers, use <b>Copy link</b> and send it privately.',
      ],
      [
        'Check who connected',
        'Open <b>Devices</b> on both sides. Compare the six digits in person or on a call. Device names can be changed, so use the digits to check the pairing.',
      ],
      [
        'Send in either direction',
        'Select a file on either device. The other person reviews it, accepts and saves it. For a short message, choose <b>Send text or link</b> instead.',
      ],
    ],
    notes: [
      [
        'Will I appear in the AirDrop menu?',
        'No. Both people use the TossFox page. It works across networks as long as both browsers stay connected. There is no nearby device list.',
      ],
      [
        'For your own devices',
        'Choose <b>Remember device</b> and confirm on the other screen. Reopen the same site in both browsers to reconnect. On a borrowed computer, keep the pairing temporary.',
      ],
    ],
    related: [0, 1],
  },
  {
    slug: 'qr-code-file-transfer',
    label: 'Pairing with a QR code',
    title: 'Send files with a QR code',
    intro:
      'The QR code pairs two browsers. It contains a private invitation, so you can scan it before you’ve even picked a file.',
    steps: [
      [
        'Display the code',
        'Open TossFox on one device. Leave the tab open while the other person joins. An unused invitation expires after ten minutes.',
      ],
      [
        'Scan or copy',
        'Use the camera on the second device and open the link. If the camera can’t read the code, brighten the first screen or use <b>Copy link</b> instead.',
      ],
      [
        'Check the pairing and send',
        'Once connected, compare the six digits under <b>Devices</b>. Select the files on either side, send them, then accept and save on the other device.',
      ],
    ],
    notes: [
      [
        'Why does the link say it’s expired?',
        'Invitations are single-use. A second tab or a browser inside a messaging app may already have joined. Disconnect and copy a fresh link directly into the browser you intend to use.',
      ],
      [
        'Can I print the QR code?',
        'A printed invitation will expire. For repeated transfers between your own browsers, use <b>Remember device</b> after pairing. Never post a live invitation in a public chat.',
      ],
    ],
    related: [2, 5],
  },
  {
    slug: 'send-large-files',
    label: 'Large files and slow connections',
    title: 'Send large files without a cloud upload',
    intro:
      'Transfer a video or an archive while both people are online. TossFox tries a direct browser connection first and can forward encrypted data through a relay.',
    steps: [
      [
        'Make room on the receiving device',
        'Allow space for temporary data and the final download. Close memory-heavy tabs and keep both screens awake.',
      ],
      [
        'Check the route before sending',
        'Pair the browsers and open <b>Devices</b>. Direct WebRTC has no file size cap in TossFox. The hosted web relay shares 1 GiB per connection across both directions, including overhead. Shared daily and monthly limits also apply.',
      ],
      [
        'Send and save',
        'Accept the offer on the receiving device. If prompted, choose where to write the file. Otherwise wait for <b>Save file</b>. Keep both tabs open until the download is complete.',
      ],
    ],
    notes: [
      [
        'Speed dropped mid-transfer',
        'If you see <b>Try encrypted relay</b>, you’re using WebRTC. Switching can help on some networks. If you see <b>Retry direct connection</b>, the web relay is already in use. Leave both pages open during the switch.',
      ],
      [
        'What if the connection drops?',
        'TossFox can resume after a brief interruption while both tabs are alive. Reloading the page, closing it or letting the browser discard it loses the transfer. For a long break, use Pause and keep the tabs open.',
      ],
    ],
    related: [5, 3],
  },
  {
    slug: 'open-source-file-sharing',
    label: 'Open source and self-hosting',
    title: 'Open-source file sharing between browsers',
    intro:
      'Run TossFox on a trusted local network or host it on Cloudflare for transfers across networks. You can inspect the browser code, server and tests on GitHub.',
    steps: [
      [
        'Choose a deployment',
        'For two devices on your own Wi-Fi, the Node server handles pairing and local fallback. It uses HTTP, so keep it off the public internet. For remote pairing use the HTTPS Worker build.',
      ],
      [
        'Follow the setup guide',
        'The <a href="https://github.com/sankhyanreyansh/tossfox#run-it-locally">repository quick start</a> covers installation and local pairing. The <a href="https://github.com/sankhyanreyansh/tossfox/blob/main/DEPLOYMENT.md">deployment guide</a> covers Workers, Durable Objects and relay budgets.',
      ],
      [
        'Verify a transfer',
        'Use two browser profiles. Send a sample file, compare the downloaded copy and check the connection route in <b>Devices</b>. Test on different networks before sharing a hosted deployment.',
      ],
    ],
    notes: [
      [
        'What does the server see?',
        'The server matches room identifiers and handles connection metadata. On the fallback route it forwards encrypted frames. TossFox has no server-side file store. A direct connection can reveal network addresses to the peer.',
      ],
      [
        'What stays on my device?',
        'Remembered pairings keep a local secret. Large downloads may use temporary browser storage. After a crash, old pieces are cleaned up during a later staged transfer. Read the <a href="https://github.com/sankhyanreyansh/tossfox/blob/main/SECURITY-REVIEW.md">security review</a> before deploying.',
      ],
    ],
    related: [4, 2],
  },
]
