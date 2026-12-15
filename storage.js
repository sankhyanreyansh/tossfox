// On HTTP LAN pages the system save picker is usually unavailable. Write
// large transfers to temporary IndexedDB byte buffers, ordered by part number.
// Only the receiving device owns this storage.
const MiB = 1024 * 1024
const media = { type: 'application/octet-stream' }

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('tossfox-staging', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('parts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transaction(db, run) {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('parts', 'readwrite')
    tx.onabort = () => reject(tx.error)
    const request = run(tx.objectStore('parts'))
    tx.oncomplete = () => resolve(request.result)
  })
}

async function stage(file) {
  const estimate = await navigator.storage?.estimate?.().catch(() => null)
  if (estimate && estimate.quota - estimate.usage < file.size)
    throw new DOMException('Not enough storage', 'QuotaExceededError')
  const db = await openDB()
  const now = Date.now()
  const prefix = [now, crypto.getRandomValues(new Uint32Array(2)).join('-')]
  const range = IDBKeyRange.bound(prefix, [...prefix, Infinity])
  // Clear abandoned uploads left by a crashed browser on the next large transfer.
  await transaction(db, (s) =>
    s.delete(IDBKeyRange.upperBound([now - 86400000])),
  )
  let index = 0,
    cleaned = false
  async function abort() {
    if (cleaned) return
    cleaned = true
    try {
      await transaction(db, (s) => s.delete(range))
    } finally {
      db.close()
    }
  }
  return {
    async write(blob) {
      // WebKit may refuse Blob records in private browsing. In regular
      // browsing, a Blob read from IndexedDB can still point to its backing
      // file after the record is deleted. Store the bytes themselves instead.
      const bytes = await blob.arrayBuffer()
      await transaction(db, (s) => s.add(bytes, [...prefix, index++]))
    },
    async finish() {
      try {
        // Snapshot each buffer before cleanup. Avoid loading the entire
        // file into a single JS array of ArrayBuffers on mobile devices.
        const parts = []
        for (let i = 0; i < index; i++) {
          const bytes = await transaction(db, (s) => s.get([...prefix, i]))
          if (!(bytes instanceof ArrayBuffer))
            throw Error('Missing temporary data')
          parts.push(new Blob([bytes]))
        }
        const result = new Blob(parts, media)
        if (result.size !== file.size) throw Error('Incomplete temporary file')
        return URL.createObjectURL(result)
      } finally {
        await abort()
      }
    },
    abort,
  }
}

export async function destination(file, batch = false) {
  if (!batch && file.size > 200 * MiB && window.showSaveFilePicker) {
    const handle = await window.showSaveFilePicker({ suggestedName: file.name })
    const writer = await handle.createWritable()
    return {
      write: (blob) => writer.write(blob),
      finish: async () => {
        await writer.close()
        return null
      },
      abort: () => writer.abort(),
    }
  }
  if (file.size > 32 * MiB) return stage(file)
  const parts = []
  return {
    write: (blob) => parts.push(blob),
    finish: () => URL.createObjectURL(new Blob(parts, media)),
    abort: async () => {
      parts.length = 0
    },
  }
}
