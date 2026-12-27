import { API_BASE } from "../components/news";
import { optimizePhoto } from "./optimizePhoto";
import { fileProblem } from "../../shared/quick-post.js";

export function upload(path, data, progress) {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", API_BASE + path);
    xhr.withCredentials = true;
    xhr.responseType = "json";
    xhr.timeout = 20 * 60 * 1000;
    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable) progress(e.loaded / e.total);
    };
    xhr.upload.onload = () => progress(1);
    xhr.onerror = xhr.ontimeout = xhr.onabort = () => reject(new Error("network"));
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300 && xhr.response?.ok) resolve(xhr.response);
      else reject(new Error(xhr.response?.error || "upload_failed"));
    };
    xhr.send(data);
  });
}

// At most two files are decoded or transmitted at once. Reuse completed uploads on retry.
export async function uploadAlbum(photos, update) {
  let next = 0,
    failure = null;
  const parts = photos.map((item) => (item.sent ? 1 : 0));
  const report = () =>
    update({
      stage: "album",
      done: parts.filter((x) => x === 1).length,
      percent: Math.floor((100 * parts.reduce((a, b) => a + b, 0)) / photos.length),
    });
  report();
  async function work() {
    while (next < photos.length && !failure) {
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
            const response = await upload("/api/admin/post-photo", body, (fraction) => {
              parts[index] = fraction * 0.98;
              report();
            });
            if (response.id !== item.id) throw new Error("upload_failed");
            break;
          } catch (err) {
            if (attempt === 2 || !["network", "upload_failed"].includes(err.message)) throw err;
            await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
          }
        }
        item.sent = photo.size;
        parts[index] = 1;
        report();
      } catch (error) {
        failure = Object.assign(error, { photo: index + 1 });
      }
    }
  }
  await Promise.all([work(), work()]);
  if (failure) throw failure;
}
