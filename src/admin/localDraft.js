// Files stay on this device. Text edits and checkpoints never rewrite large blobs.
let connection;
function open() {
  return (connection ||= new Promise((resolve, reject) => {
    const request = indexedDB.open("tawfiq-composer", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve(request.result);
  }));
}
async function access(mode, operation) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("drafts", mode);
    const request = operation(tx.objectStore("drafts"));
    tx.oncomplete = () => resolve(request?.result);
    tx.onabort = () => reject(tx.error);
  });
}
export function draftStore(user) {
  const prefix = user + ":";
  const key = prefix + "current";
  const get = (k) => access("readonly", (s) => s.get(k));
  const stored = new Set();
  const range = IDBKeyRange.bound(prefix, prefix + "\uffff");
  return {
    async load() {
      const record = await get(key);
      if (!record) return null;
      const files = await Promise.all(record.ids.map((id) => get(prefix + id)));
      if (record.transfer?.hasFile) {
        const transferId = record.transfer.id;
        record.transfer.encoded = await get(prefix + transferId);
        if (record.transfer.encoded) stored.add(transferId);
        else record.transfer = {};
      }
      if (files.some((f) => !f)) throw new Error("missing_file");
      record.ids.forEach((id) => stored.add(id));
      const movie = record.movieId ? files.pop() : null;
      return {
        ...record,
        movie,
        photos: files.map((file, i) => ({
          id: record.ids[i],
          file,
          sent: record.sent[i],
        })),
      };
    },
    async save(data) {
      const { photos, movie, ...rest } = data;
      const items = movie
        ? [...photos, { file: movie, id: data.movieId }]
        : photos;
      const ids = items.map((x) => x.id);
      const keep = new Set(ids);
      const { encoded, ...transfer } = rest.transfer;
      if (encoded) {
        keep.add(transfer.id);
        items.push({ file: encoded, id: transfer.id });
      }
      rest.transfer = { ...transfer, hasFile: !!encoded };
      await access("readwrite", (s) => {
        for (const item of items)
          if (!stored.has(item.id)) s.put(item.file, prefix + item.id);
        for (const id of stored) if (!keep.has(id)) s.delete(prefix + id);
        s.put({ ...rest, ids, sent: photos.map((x) => x.sent || 0) }, key);
      });
      stored.clear();
      keep.forEach((id) => stored.add(id));
    },
    clear() {
      stored.clear();
      return access("readwrite", (s) => s.delete(range));
    },
  };
}

export async function fingerprint(file) {
  const bytes = await file.arrayBuffer();
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
  return Array.from(hash, (b) => b.toString(16).padStart(2, "0")).join("");
}
export async function thumbnail(file) {
  if (!file || file.size < 45000 || !window.createImageBitmap) return null;
  let image;
  try {
    image = await createImageBitmap(file);
    const canvas = document.createElement("canvas");
    const scale = Math.min(1, 400 / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise((ok) =>
      canvas.toBlob(ok, "image/jpeg", 0.68),
    );
    return blob?.size <= 32768 ? blob : null;
  } catch {
    return null;
  } finally {
    image?.close();
  }
}
