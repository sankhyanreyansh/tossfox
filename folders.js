import { makeZip, predictLength } from 'client-zip'

export function folder(entries) {
  if (!entries.length) throw Error('Select a folder containing files.')
  const root = entries[0].name.split('/')[0]
  for (const entry of entries) {
    if (
      entry.name
        .split('/')
        .some((p) => !p || p === '.' || p === '..' || /[\\:\0]/.test(p)) ||
      entry.name.split('/')[0] !== root
    )
      throw Error('Unsupported folder path.')
  }
  return {
    name: root + '.zip',
    size: Number(predictLength(entries)),
    count: entries.length,
    stream: () => makeZip(entries),
  }
}
async function walk(dir, path, entries) {
  const reader = dir.createReader()
  while (true) {
    const children = await new Promise((resolve, reject) =>
      reader.readEntries(resolve, reject),
    )
    if (!children.length) break
    for (const child of children) {
      const name = path + '/' + child.name
      if (child.isDirectory) await walk(child, name, entries)
      else
        entries.push({
          name,
          input: await new Promise((resolve, reject) =>
            child.file(resolve, reject),
          ),
        })
    }
  }
}
export async function dropped(data) {
  const items = Array.from(data.items)
    .filter((i) => i.kind === 'file')
    .map((i) => i.webkitGetAsEntry?.())
  if (!items.some((i) => i?.isDirectory)) return Array.from(data.files)
  const files = []
  for (const entry of items) {
    if (!entry) throw Error('Could not read this folder.')
    if (entry.isFile)
      files.push(
        await new Promise((resolve, reject) => entry.file(resolve, reject)),
      )
    else {
      const entries = []
      await walk(entry, entry.name, entries)
      files.push(folder(entries))
    }
  }
  return files
}

// Coalesce short ZIP headers and file contents so acknowledgement boundaries
// stay aligned even for directories containing many small files.
export async function* chunks(file) {
  const block = 512 * 1024
  const reader = file.stream().getReader()
  let bytes = new Uint8Array(block),
    offset = 0
  try {
    while (true) {
      const { value, done } = await reader.read()
      if (done) break
      let start = 0
      while (start < value.length) {
        const count = Math.min(value.length - start, block - offset)
        bytes.set(value.subarray(start, start + count), offset)
        offset += count
        start += count
        if (offset === block) {
          yield bytes
          offset = 0
          bytes = new Uint8Array(block)
        }
      }
    }
    if (offset) yield bytes.subarray(0, offset)
  } finally {
    await reader.cancel().catch(() => {})
  }
}
