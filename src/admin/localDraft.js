// Files stay on this device. Text edits and checkpoints never rewrite large blobs.
let connection;
function open() {
  return (connection ||= new Promise((resolve, reject) => {
    const request = indexedDB.open("tawfiq-composer", 1);
    request.onupgradeneeded = () => request.result.createObjectStore("drafts");
    request.onerror = () => { connection = undefined; reject(request.error); };
    request.onblocked = () => { connection = undefined; reject(new Error("storage_blocked")); };
    request.onsuccess = () => {
      const db = request.result;
      db.onversionchange = () => {db.close(); connection = undefined;};
      resolve(db);
    };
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
  const fallbackKey = "tm-draft-text:" + user;
  const fallback = () => {
    try {return JSON.parse(localStorage.getItem(fallbackKey) || "null");}
    catch {return null;}
  };
  const recover = (entry) => entry && {
    ...entry, photos: [], movie: null, movieId: "", transfer: {},
    requestId: entry.requestId || "", partial: !!(entry.attachments || entry.partial)
  };
  const unpack = value => value?.blob instanceof Blob
    ? new File([value.blob],value.name,{type:value.blob.type,lastModified:value.lastModified})
    : value;
  const pack = file => ({blob:new Blob([file],{type:file.type}),name:file.name,lastModified:file.lastModified});

  return {
    async load() {
      const backup = fallback();
      try {
        let record = await get(key);
        if (!record) return recover(backup);
        if ((backup?.savedAt || 0) > (record.savedAt || 0)) {
          // A background/close event can persist the small metadata backup
          // before IndexedDB finishes. Reuse already saved blobs if the
          // selection has not changed; never silently discard media.
          if (!Array.isArray(backup.attachmentIds) ||
              JSON.stringify(backup.attachmentIds) !== JSON.stringify(record.ids))
            return recover(backup);
          record = {...record,...backup,ids:record.ids,sent:record.sent,transfer:record.transfer};
        }
        const files = await Promise.all(record.ids.map(async id => unpack(await get(prefix + id))));
        if (record.transfer?.hasFile) {
          const transferId = record.transfer.id;
          record.transfer.encoded = unpack(await get(prefix + transferId));
          if (record.transfer.encoded) stored.add(transferId);
          else record.transfer = {};
        }
        if (files.some(f => !f)) return recover({...record,attachments:true});
        record.ids.forEach(id => stored.add(id));
        const movie = record.movieId ? files.pop() : null;
        return {...record,movie,photos:files.map((file,i)=>({id:record.ids[i],file,sent:record.sent[i]}))};
      } catch (error) {
        if (backup) return recover(backup);
        throw error;
      }
    },
    async save(data) {
      const { photos, movie, ...rest } = data;
      rest.savedAt = Date.now();
      let textSaved = false;
      try {
        const {transfer: _transfer, ...metadata} = rest;
        void _transfer;
        localStorage.setItem(fallbackKey, JSON.stringify({...metadata,attachments:photos.length+Boolean(movie)+Boolean(rest.partial),attachmentIds:[...photos.map(p=>p.id),...(movie?[data.movieId]:[])]}));
        textSaved = true;
      } catch { /* IndexedDB may still work */ }

      const items = movie
        ? [...photos, { file: movie, id: data.movieId }]
        : photos;
      const ids = items.map((x) => x.id);
      const keep = new Set(ids);
      const { encoded, ...transfer } = rest.transfer || {};
      if (encoded) {
        keep.add(transfer.id);
        items.push({ file: encoded, id: transfer.id });
      }
      rest.transfer = { ...transfer, hasFile: !!encoded };
      try { await access("readwrite", (s) => {
        for (const item of items)
          if (!stored.has(item.id)) s.put(pack(item.file), prefix + item.id);
        for (const id of stored) if (!keep.has(id)) s.delete(prefix + id);
        s.put({ ...rest, ids, sent: photos.map((x) => x.sent || 0) }, key);
      }); } catch (error) {
        if (textSaved) return {partial:true};
        throw error;
      }
      stored.clear();
      keep.forEach((id) => stored.add(id));
    },
    clear() {
      stored.clear();
      try { localStorage.removeItem(fallbackKey); } catch { /* optional */ }
      return access("readwrite", s => s.delete(IDBKeyRange.bound(prefix,prefix+"\uffff")));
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
