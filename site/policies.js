const repo = 'https://github.com/sankhyanreyansh/tossfox'
const contact = `<p>Reyansh Sankhyan runs TossFox. For public questions, use <a href="${repo}/issues">GitHub Issues</a>. For private privacy or security concerns, use the <a href="${repo}/security/advisories/new">private reporting form</a> with a GitHub account. Describe the issue without sharing files, pairing links or credentials.</p>`
const page = (title, body) =>
  `<article><h1>${title}</h1><p>Effective December ${title === 'Privacy' ? 17 : 15}, 2026</p>${body}</article>`
export const policies = [
  [
    '/privacy/',
    'Privacy | TossFox',
    'How TossFox handles files, pairing links, connection data and browser storage, and how to remove saved devices.',
    page(
      'Privacy',
      `
<section><h2>What happens to a file?</h2>
<p>TossFox connects two browsers. Files and messages travel over encrypted WebRTC or through a relay that forwards encrypted data. TossFox does not keep a server-side file library. The recipient can keep, copy or forward anything you send. Direct connections can reveal your IP address to the other device.</p>
<h2>What the service processes</h2>
<p>Cloudflare hosts the site, helps browsers connect and operates the fallback relay. It can process IP addresses, request details, connection times, derived room identifiers, traffic sizes and encrypted packets. TossFox uses the connection data to pair devices, deliver transfers, limit abuse and control costs. It requires no account and adds no advertising or analytics trackers.</p>
<h2>How long data lasts</h2>
<p>The invitation secret stays in the link fragment in your browser. Anyone with the full link can try to join. Unused invitations expire after ten minutes. Active connection state lasts for the session. Shared usage counters roll over daily and monthly. Cloudflare may keep separate operational or security logs and process data across countries under its <a href="https://www.cloudflare.com/privacypolicy/">privacy policy</a>. TossFox does not set a fixed deletion period for those logs.</p>
<h2>On your device</h2>
<p>Your browser can save device names and pairing secrets until you forget a device or clear site data. Choose Devices, then Forget on both ends. To resume interrupted transfers, the receiving browser can keep unencrypted file pieces, a file fingerprint, byte counts and a timestamp locally. After you accept a matching offer, the sender can learn how much progress is saved. Both devices verify that portion before continuing. TossFox removes the pieces when it prepares the completed download or you cancel. It clears abandoned pieces older than 24 hours the next time you open TossFox. Clear site data to remove them sooner. Saved downloads remain on your device.</p>
<h2>Your choices and rights</h2>
<p>We process data to provide the service you request and for our legitimate interests in reliability, security and abuse prevention. Depending on your location you may have rights to access, correct, erase, restrict, object to or obtain a copy of personal data, and to complain to a privacy regulator. We may have no record that identifies your transfer. GitHub processes reports under its own privacy policy.</p>
${contact}</section>`,
    ),
  ],
  [
    '/terms/',
    'Terms of use | TossFox',
    'Acceptable use, transfer limits, safety and liability for the free TossFox file transfer service.',
    page(
      'Terms of use',
      `
<section><h2>Using TossFox</h2><p>These terms apply to the hosted TossFox service. By using it you agree to these terms. You keep your rights in your files. Only share content you have permission to send, with people who agree to receive it. See our <a href="/privacy/">privacy notice</a> for how transfers work.</p>
<h2>Acceptable use</h2><p>Do not distribute illegal content or malware, violate privacy or intellectual property rights, harass anyone, intercept transfers, bypass usage limits, automate abusive traffic or use the infrastructure as an unrelated relay. We may limit or suspend access to prevent abuse, protect users or comply with law.</p>
<h2>Check before you send</h2><p>Keep invitations private and compare the verification digits in Devices. A matching code helps verify the connection. It cannot tell you whether a file is safe. We do not scan files for malware. Keep a backup and confirm the recipient saved the file before deleting your original.</p>
<h2>Availability and liability</h2><p>The service is free and provided as available. Transfers may fail or stop when a browser closes, a network changes or a shared quota is reached. We may change or discontinue the service. To the extent permitted by law, we disclaim implied warranties and liability for indirect or consequential loss, including lost profits or data. Nothing here excludes liability or consumer rights that cannot legally be excluded.</p>
<h2>Source and contact</h2><p>The <a href="${repo}">source code</a> is licensed separately under the GNU AGPL v3. Updated terms will appear here with a revised effective date.</p>${contact}</section>`,
    ),
  ],
]
