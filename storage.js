// Only the receiver keeps file data. The v1 store also contains legacy chunks
// keyed by [timestamp, nonce, index]. New manifests use a string key and their
// chunks use [key, index], so a manifest scan never reads the file contents.
const MiB = 1024 * 1024
const media = { type: 'application/octet-stream' }
const day = 86400000
const random = () => crypto.getRandomValues(new Uint32Array(4)).join('-')
const parts = (key) => IDBKeyRange.bound([key], [key, Infinity])

function openDB() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('tossfox-staging', 1)
    request.onupgradeneeded = () => request.result.createObjectStore('parts')
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
}

function transaction(db, run, mode = 'readwrite') {
  return new Promise((resolve, reject) => {
    const tx = db.transaction('parts', mode)
    tx.onabort = () => reject(tx.error || Error('Storage interrupted'))
    const request = run(tx.objectStore('parts'))
    tx.oncomplete = () => resolve(request?.result)
  })
}

export async function cleanExpired() {
  const db = await openDB()
  try {
    const cutoff = Date.now() - day
    await transaction(db, (s) => {
      s.delete(IDBKeyRange.bound([0], [cutoff]))
      const scan = s.openCursor(IDBKeyRange.upperBound([]))
      scan.onsuccess = () => {
        const entry = scan.result
        if (!entry) return
        if (entry.value.updated < cutoff) {
          s.delete(parts(entry.key))
          entry.delete()
        }
        entry.continue()
      }
    })
  } finally {
    db.close()
  }
}

async function stage(file, key, writer, available) {
  const db = await openDB()
  const owner = random()
  let count = 0,
    offset = 0,
    closed = false
  // Check the owner inside each write transaction. A stale tab cannot
  // append to or erase progress claimed by a newer acceptance.
  function mutate(change, claim = false) {
    return transaction(db, (store) => {
      const read = store.get(key)
      read.onsuccess = () => {
        const previous = read.result
        if (!claim && previous?.owner !== owner)
          return store.transaction.abort()
        try {
          change(store, previous)
        } catch {
          store.transaction.abort()
        }
      }
    })
  }
  function commit(store) {
    store.put({ owner, count, offset, updated: Date.now() }, key)
  }
  try {
    await mutate((store, previous) => {
      if (
        previous &&
        previous.updated >= Date.now() - day &&
        previous.offset <= file.size
      ) {
        count = previous.count
        offset = previous.offset
      } else store.delete(parts(key))
      if (available < file.size - offset + (writer ? file.size : 0))
        throw Error('Not enough storage')
      commit(store)
    }, true)
  } catch (err) {
    db.close()
    throw err
  }
  async function read(i) {
    const bytes = await transaction(
      db,
      (s) => {
        // Read the owner and bytes in the same snapshot, including when
        // exporting to the system picker after the final integrity check.
        const meta = s.get(key)
        meta.onsuccess = () => {
          if (meta.result?.owner !== owner) s.transaction.abort()
        }
        return s.get([key, i])
      },
      'readonly',
    )
    if (!(bytes instanceof ArrayBuffer)) throw Error('Missing temporary data')
    return new Uint8Array(bytes)
  }
  async function release(remove) {
    if (closed) return
    closed = true
    try {
      if (remove || !offset)
        await mutate((s) => {
          s.delete(parts(key))
          s.delete(key)
        })
    } finally {
      db.close()
    }
  }
  return {
    offset,
    async restore(hash) {
      let length = 0
      for (let i = 0; i < count; i++) {
        const bytes = await read(i)
        length += bytes.length
        hash.update(bytes)
      }
      if (length !== offset) throw Error('Incomplete checkpoint')
    },
    async restart() {
      await mutate((store) => {
        count = offset = 0
        store.delete(parts(key))
        commit(store)
      })
    },
    async write(blob) {
      // WebKit Blob records can depend on deleted backing files. Persist
      // plain buffers and advance the checkpoint in the same transaction.
      const bytes = await blob.arrayBuffer()
      await mutate((store) => {
        store.add(bytes, [key, count++])
        offset += bytes.byteLength
        commit(store)
      })
    },
    async finish() {
      try {
        const blobs = []
        let length = 0
        for (let i = 0; i < count; i++) {
          const bytes = await read(i)
          length += bytes.length
          if (writer) await writer.write(bytes)
          else blobs.push(new Blob([bytes]))
        }
        if (length !== file.size) throw Error('Incomplete temporary file')
        if (writer) await writer.close()
        const url = writer ? null : URL.createObjectURL(new Blob(blobs, media))
        await release(true)
        return url
      } catch (error) {
        await writer?.abort().catch(() => {})
        throw error
      }
    },
    async abort(keep = false) {
      await Promise.all([release(!keep), writer?.abort().catch(() => {})])
    },
  }
}

export async function destination(file, batch = false, key) {
  let writer
  if (!batch && file.size > 200 * MiB && window.showSaveFilePicker) {
    const handle = await window.showSaveFilePicker({ suggestedName: file.name })
    writer = await handle.createWritable()
  }
  if (key || (file.size > 32 * MiB && !writer)) {
    const estimate = await navigator.storage?.estimate?.().catch(() => null)
    try {
      return await stage(
        file,
        key || random(),
        writer,
        estimate ? estimate.quota - estimate.usage : Infinity,
      )
    } catch (error) {
      // Preserve the streaming and small-file paths in restricted profiles.
      if (!writer && file.size > 32 * MiB) throw error
    }
  }
  if (writer)
    return {
      write: (blob) => writer.write(blob),
      finish: async () => {
        await writer.close()
        return null
      },
      abort: () => writer.abort(),
    }
  const blobs = []
  return {
    write: (blob) => blobs.push(blob),
    finish: () => URL.createObjectURL(new Blob(blobs, media)),
    abort: async () => {
      blobs.length = 0
    },
  }
}
