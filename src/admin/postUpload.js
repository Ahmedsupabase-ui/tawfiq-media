import { API_BASE } from "../components/news";
import { optimizePhoto } from "./optimizePhoto";
import { fileProblem } from "../../shared/quick-post.js";

export function upload(path, data, progress, signal) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", API_BASE + path);
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.timeout = 5 * 60 * 1000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(e.loaded / e.total);
    };
    xhr.upload.onload = () => progress(1);
    xhr.onerror =
      xhr.ontimeout =
      xhr.onabort =
        () => reject(new Error("network"));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response?.ok)
        resolve(xhr.response);
      else reject(new Error(xhr.response?.error || (xhr.status >= 500 ? "network" : "upload_failed")));
    };
    const abort = () => xhr.abort();
    if (signal?.aborted) return reject(new Error("paused"));
    signal?.addEventListener("abort", abort, { once: true });
    xhr.onloadend = () => signal?.removeEventListener("abort", abort);
    xhr.onabort = () => reject(new Error("paused"));
    try { xhr.send(data); } catch { signal?.removeEventListener("abort", abort); reject(new Error("network")); }
  });
}

// Retrying a part or final publish uses the same id. Never advance the
// checkpoint until the server acknowledges it.
export async function retryUpload(path, data, progress, signal, waiting = () => {}) {
  for (let attempt = 0; ; attempt++) {
    if (signal?.aborted) throw new Error("paused");
    try { return await upload(path, data, progress, signal); }
    catch (error) {
      if (signal?.aborted || attempt >= 4 || !["network","upload_failed"].includes(error.message)) throw error;
      waiting();
      await new Promise((resolve, reject) => {
        const stop = () => { clearTimeout(timer); reject(new Error("paused")); };
        const timer = setTimeout(() => {
          signal?.removeEventListener("abort", stop);
          resolve();
        }, Math.min(8000, 800 * 2 ** attempt));
        signal?.addEventListener("abort", stop, {once:true});
      });
    }
  }
}

// At most two files are decoded or transmitted at once. Reuse completed uploads on retry.
export async function uploadAlbum(photos, update, signal, checkpoint) {
  let next = 0,
    failure = null;
  const parts = photos.map((item) => (item.sent ? 1 : 0));
  const report = () =>
    update({
      stage: "album",
      done: parts.filter((x) => x === 1).length,
      percent: Math.floor(
        (100 * parts.reduce((a, b) => a + b, 0)) / photos.length,
      ),
    });
  report();
  async function work() {
    while (next < photos.length && !failure && !signal.aborted) {
      const index = next++,
        item = photos[index];
      if (item.sent) continue;
      try {
        const photo = await optimizePhoto(item.file);
        const issue = fileProblem(photo);
        if (issue) throw new Error(issue);
        const body = new FormData();
        body.set("id", item.id);
        body.set("file", photo);
        if (!index) body.set("first", "1");
        for (let attempt = 0; attempt < 3; attempt++) {
          try {
            const response = await upload(
              "/api/admin/post-photo",
              body,
              (fraction) => {
                parts[index] = fraction * 0.98;
                report();
              },
              signal,
            );
            if (response.id !== item.id) throw new Error("upload_failed");
            break;
          } catch (err) {
            if (
              attempt === 2 ||
              !["network", "upload_failed"].includes(err.message)
            )
              throw err;
            await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          }
        }
        item.sent = photo.size;
        checkpoint();
        parts[index] = 1;
        report();
      } catch (error) {
        failure = Object.assign(error, { photo: index + 1 });
      }
    }
  }
  await Promise.all([work(), work()]);
  if (failure) throw failure;
  if (signal.aborted) throw new Error("paused");
}

export const chunkSize = 5 * 1024 * 1024;
export async function uploadMovie(file, id, update, signal, start, waiting) {
  const total = Math.ceil(file.size / chunkSize);
  let part = start || 1;
  let noProgress = 0;
  while (part <= total) {
    const body = new FormData();
    body.set("id", id);
    body.set("part", String(part));
    body.set("size", String(file.size));
    const offset = (part - 1) * chunkSize;
    const piece = file.slice(offset, offset + chunkSize, file.type);
    body.set("file", piece, file.name);
    const result = await retryUpload(
      "/api/admin/movie-part",
      body,
      (fraction) =>
        update(
          Math.floor((100 * (offset + piece.size * fraction)) / file.size),
          part,
        ),
      signal,
      waiting,
    );
    if (
      !Number.isInteger(result.next) ||
      result.next < 1 ||
      result.next > total + 1
    )
      throw new Error("upload_failed");
    if (result.next <= part && ++noProgress > 3) throw new Error("restart_movie");
    if (result.next > part) noProgress = 0;
    part = result.next;
    update(
      Math.floor(
        (100 * Math.min(file.size, (part - 1) * chunkSize)) / file.size,
      ),
      part,
    );
  }
}
