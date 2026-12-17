// Keep editorial claims alongside their primary sources and review date.
export const comparisons = [
  {
    slug: 'pairdrop-vs-localsend-vs-tossfox',
    label: 'PairDrop vs LocalSend vs TossFox',
    title: 'PairDrop vs LocalSend vs TossFox',
    intro:
      'Choose LocalSend for offline transfers on a local network, PairDrop for browser discovery and rooms, or TossFox for a private invitation between two browsers.',
    choices: [
      [
        'LocalSend',
        'You can install an app on both devices. They share a local network, even if the internet is down.',
      ],
      [
        'PairDrop',
        'You want a list of available devices in your browser, or a temporary room where several people can find each other.',
      ],
      [
        'TossFox',
        'You want to pick one recipient by scanning a QR code or sending a private invitation. Both tabs can stay online.',
      ],
    ],
    notes: [
      [
        'On a train with no internet',
        'If both devices can communicate on the same local network and already have <a href="https://localsend.org/">LocalSend</a>, open it on both and select the nearby device. A working Wi-Fi icon alone isn’t enough. Some guest networks isolate clients. The hosted TossFox site needs internet access to pair, even when the file can travel directly.',
      ],
      [
        'At a workshop with several laptops',
        'With <a href="https://github.com/schlagmichdoch/PairDrop">PairDrop</a>, participants can see available peers and pick a recipient. A temporary public room also works across networks. Check the recipient before sending. A room helps people find each other, but it won’t hold the file for anyone who arrives tomorrow.',
      ],
      [
        'Moving a photo from a phone to a borrowed Mac',
        'Open TossFox on the Mac, scan the code with the phone and compare the six digits in <b>Devices</b>. Leave <b>Remember device</b> off. Send the photo, save it on the Mac and disconnect. The downloaded copy stays on the Mac, so remove it when you finish if the computer is shared.',
      ],
      [
        'Do both phones need the same Wi-Fi?',
        'For LocalSend, both devices need a common local network. PairDrop and TossFox can connect across networks. If one phone is using mobile data, sending a large video can use a significant part of its data allowance.',
      ],
      [
        'Which one is fastest?',
        'A direct local path is a good starting point for a large folder. For a fair comparison, use the same devices, file and network. Time from acceptance to a usable saved file. Record whether TossFox shows a relay under <b>Devices</b>. A single result on home Wi-Fi tells you little about sending overseas.',
      ],
    ],
    related: [0, 2, 5, 7],
  },
  {
    slug: 'google-drive-vs-tossfox',
    label: 'Google Drive vs TossFox',
    title: 'Google Drive vs TossFox for sharing files',
    intro:
      'Use Google Drive if someone needs to open a file later. Use TossFox when both people are online and you want to send a copy without storing it in a shared drive.',
    choices: [
      [
        'One photo, right now',
        'TossFox lets the recipient accept and save a copy while both browsers are open.',
      ],
      [
        'A folder for a group',
        'Drive gives people a shared location they can revisit after you close your laptop.',
      ],
      [
        'A document that will change',
        'Drive lets you manage access to the shared item. A TossFox transfer gives the recipient an independent copy.',
      ],
    ],
    notes: [
      [
        'Can I send a link and go offline?',
        'With Drive, finish the <a href="https://support.google.com/drive/answer/2424368?hl=en">upload</a> and check that your recipient has access. You can then close your browser. A TossFox link invites someone to a live session. It expires if unused after ten minutes. Closing the sender tab ends the session.',
      ],
      [
        'Which works better for wedding photos?',
        'For guests who will download photos over the next week, share a Drive folder and check the <a href="https://support.google.com/drive/answer/2494822?hl=en">folder permissions</a>. For a photographer handing one original video to a guest standing nearby, a TossFox QR code can save an upload. Printing that QR code on invitations won’t work.',
      ],
      [
        'Is a direct transfer always faster?',
        'Consider a 500 MB file and a 10 Mbps internet upload. Uploading the file takes at least 400 seconds, about 6 minutes 40 seconds, before accounting for overhead. A direct local connection sustaining 100 Mbps could move it in 40 seconds. Those are calculations, not measured speeds. Across the internet the same upload bottleneck can affect both tools. If the file is already in Drive, sharing its link avoids a new upload.',
      ],
      [
        'What happens to a large video?',
        'Drive uploads consume storage. TossFox has no application size limit on direct transfers, but browser storage and available disk space still matter. The hosted web relay shares 1 GiB per connection across both directions including overhead. Check the route before starting a long transfer.',
      ],
      [
        'Can I revoke access?',
        'Drive lets you change who can open the shared item. That won’t erase copies people have already downloaded. TossFox has no hosted copy to revoke. Verify who connected before you send anything sensitive.',
      ],
    ],
    related: [4, 1, 3, 6],
  },
]
