import {broadcast,currentAlert,subscription} from "./alerts.js";
import {snapshot, suggest, moviePart, expireMovies} from "./newsroom.js";
import { classifyPost, describePost, fileProblem, VIDEO_TYPES, MAX_VIDEO, MAX_TEXT, MAX_PHOTOS, displayPost } from "../shared/quick-post.js";
const SESSION_COOKIE = "__Host-tm_session";
const SESSION_TTL_SECONDS = 60 * 60 * 24 * 30;
// Hosted Workers reject WebCrypto PBKDF2 above 100,000, even when local workerd accepts it.
const PASSWORD_ITERATIONS = 100000;
const PASSWORD_PREFIX = "pbkdf2-sha256-100000+hmac-v1$";

function json(data, status = 200, origin = null, extraHeaders = {}) {
  const headers = new Headers({
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Origin"
  });
  if (origin) {
    headers.set("Access-Control-Allow-Origin", origin);
    headers.set("Access-Control-Allow-Methods", "GET,POST,PATCH,DELETE,OPTIONS");
    headers.set("Access-Control-Allow-Headers", "Content-Type");
    headers.set("Access-Control-Allow-Credentials", "true");
  }
  for (const [key, value] of Object.entries(extraHeaders)) headers.set(key, value);
  return new Response(JSON.stringify(data), { status, headers });
}

function allowedOrigin(value) {
  try {
    const url = new URL(value);
    if (url.origin === "http://localhost:3000" || url.origin === "http://localhost:5173") return true;
    if (url.protocol !== "https:") return false;
    return url.hostname === "tawfiq-media.net" || url.hostname === "www.tawfiq-media.net";
  } catch {
    return false;
  }
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function randomBase64Url(byteLength = 32) {
  return encodeBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

async function sha256(value) {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value));
  return encodeBase64Url(new Uint8Array(digest));
}

async function derivePassword(password, salt, env, storedHash = null) {
  const legacy = Boolean(storedHash && !storedHash.startsWith(PASSWORD_PREFIX));
  if (!legacy && !env.AUTH_PASSWORD_PEPPER_V1) throw new Error("password_key_unavailable");
  const material = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    "PBKDF2",
    false,
    ["deriveBits"]
  );
  const bits = await crypto.subtle.deriveBits({
    name: "PBKDF2",
    hash: "SHA-256",
    salt: decodeBase64Url(salt),
    iterations: legacy ? 210000 : PASSWORD_ITERATIONS
  }, material, 256);
  if (legacy) return encodeBase64Url(new Uint8Array(bits));
  // Keep the post-hash HMAC key outside D1, independent of the one-time setup secret.
  const key = await crypto.subtle.importKey(
    "raw", decodeBase64Url(env.AUTH_PASSWORD_PEPPER_V1),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const tag = await crypto.subtle.sign("HMAC", key, bits);
  return PASSWORD_PREFIX + encodeBase64Url(new Uint8Array(tag));
}

function safeEqual(left, right) {
  if (typeof left !== "string" || typeof right !== "string" || left.length !== right.length) return false;
  let mismatch = 0;
  for (let index = 0; index < left.length; index += 1) mismatch |= left.charCodeAt(index) ^ right.charCodeAt(index);
  return mismatch === 0;
}

function readSessionCookie(request) {
  const cookieHeader = request.headers.get("Cookie") || "";
  for (const part of cookieHeader.split(";")) {
    const item = part.trim();
    if (item.startsWith(SESSION_COOKIE + "=")) return item.slice(SESSION_COOKIE.length + 1);
  }
  return "";
}

function sessionCookie(token) {
  return SESSION_COOKIE + "=" + token + "; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=" + SESSION_TTL_SECONDS;
}

function clearSessionCookie() {
  return SESSION_COOKIE + "=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0";
}

async function getUserRoles(db, userId) {
  const result = await db.prepare(
    "SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? ORDER BY r.code"
  ).bind(userId).all();
  return (result.results || []).map((row) => row.code);
}

async function verifySession(request, env) {
  const token = readSessionCookie(request);
  if (!token || token.length < 32 || token.length > 200) return null;
  const tokenHash = await sha256(token);
  const row = await env.DB.prepare(
    "SELECT s.token_hash, u.id, u.email, u.display_name, u.status, u.must_change_password " +
    "FROM auth_sessions s JOIN users u ON u.id = s.user_id " +
    "WHERE s.token_hash = ? AND s.expires_at > CURRENT_TIMESTAMP LIMIT 1"
  ).bind(tokenHash).first();
  if (!row || row.status !== "active") return null;
  const roles = await getUserRoles(env.DB, row.id);
  return {
    user: { id: row.id, email: row.email, display_name: row.display_name, status: row.status },
    roles,
    mustChangePassword: row.must_change_password === 1,
    tokenHash
  };
}

async function authenticateRoles(request, env, allowedRoles) {
  let session;
  try { session = await verifySession(request, env); }
  catch { return { error: "authentication_unavailable", status: 503 }; }
  if (!session) return { error: "unauthorized", status: 401 };
  if (!session.roles.some((role) => allowedRoles.includes(role))) {
    return { error: "editorial_permission_required", status: 403 };
  }
  return { claims: { sub: session.user.id }, user: session.user, roles: session.roles, session };
}

async function authenticateStaff(request, env) {
  return authenticateRoles(request, env, [
    "publisher", "super_admin", "admin", "chief_editor", "editor", "journalist"
  ]);
}

const ADMIN_PASSWORD_MIN = 10;

function staffNumber(input) {
  if (typeof input !== "string" || input.length > 32) return "";
  const digits = input.replace(/[٠-٩۰-۹]/g, d => String(d.charCodeAt(0) & 15))
    .replace(/[\s()-]/g, "").replace(/^(?:\+|00)222(?=\d{8}$)/, "");
  return /^\d{4,15}$/.test(digits) ? digits : "";
}

function validNewPassword(value, minimum = 12) {
  return typeof value === "string" && value.length >= minimum && value.length <= 128;
}

function trustedAuthRequest(request, corsOrigin) {
  return Boolean(corsOrigin && request.headers.get("Origin") === corsOrigin &&
    /^application\/json\b/i.test(request.headers.get("Content-Type") || ""));
}

function videoProviderFromUrl(value) {
  let url;
  try { url = new URL(value); } catch { return null; }
  if (url.protocol !== "https:") return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  if (host === "youtube.com" || host === "m.youtube.com" || host === "youtu.be") {
    const id = host === "youtu.be"
      ? url.pathname.split("/").filter(Boolean)[0]
      : (url.searchParams.get("v") || url.pathname.split("/").filter(Boolean).pop());
    return { provider: "youtube", externalId: id || null };
  }
  if (host === "facebook.com" || host === "m.facebook.com" || host === "fb.watch") {
    return { provider: "facebook", externalId: url.pathname.split("/").filter(Boolean).pop() || null };
  }
  if (host === "vimeo.com" || host === "player.vimeo.com") {
    return { provider: "vimeo", externalId: url.pathname.split("/").filter(Boolean).pop() || null };
  }
  return null;
}

function safeFileExtension(contentType) {
  return ({
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/gif": "gif",
    "image/avif": "avif"
  })[contentType] || null;
}

function hasValidImageSignature(contentType, bytes) {
  if (contentType === "image/jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  if (contentType === "image/png") {
    return bytes.length >= 8 && bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e &&
      bytes[3] === 0x47 && bytes[4] === 0x0d && bytes[5] === 0x0a && bytes[6] === 0x1a && bytes[7] === 0x0a;
  }
  if (contentType === "image/gif") {
    const header = new TextDecoder().decode(bytes.slice(0, 6));
    return header === "GIF87a" || header === "GIF89a";
  }
  if (contentType === "image/webp") {
    return bytes.length >= 12 && new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" &&
      new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP";
  }
  if (contentType === "image/avif") {
    return bytes.length >= 12 && new TextDecoder().decode(bytes.slice(4, 12)).startsWith("ftypavif");
  }
  return false;
}

function cleanString(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}

async function postAsset(file, poster = false) {
  if (!file || typeof file.slice !== "function" || fileProblem(file)) return null;
  const ext = VIDEO_TYPES.get(file.type);
  const bytes = new Uint8Array(await file.slice(0, 64).arrayBuffer());
  if (ext) {
    if (poster) return null;
    const header = String.fromCharCode(...bytes);
    if (ext === "webm") {
      if (bytes[0] !== 0x1a || bytes[1] !== 0x45 || bytes[2] !== 0xdf || bytes[3] !== 0xa3 || !header.includes("webm")) return null;
    } else if (bytes.length < 16 || header.slice(4, 8) !== "ftyp" ||
        !/^(isom|iso[2-9]|mp4[12]|avc1|M4V |qt  |dash|MSNV|3gp.)$/.test(header.slice(8, 12))) return null;
  } else if (!hasValidImageSignature(file.type, bytes)) return null;
  const id = crypto.randomUUID();
  return { file, id, video: Boolean(ext), key: "editorial/" + id + "." + (ext || safeFileExtension(file.type)) };
}

const uploadId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;

async function collectExpiredPhotos(env) {
  const rows = await env.DB.prepare(
    "DELETE FROM pending_photos WHERE id IN (SELECT id FROM pending_photos WHERE created_at < datetime('now','-24 hours') ORDER BY created_at LIMIT 500) RETURNING object_key"
  ).all();
  if (rows.results.length) await env.MEDIA_BUCKET.delete(rows.results.map(row => row.object_key));
}

async function stagePhoto(request, env, origin, ctx) {
  const fail = (error, status = 400) => json({error}, status, origin);
  if (!origin || !/^multipart\/form-data\s*;/i.test(request.headers.get("Content-Type") || "")) return fail("origin_not_allowed",403);
  const staff = await authenticateRoles(request, env, ["publisher", "super_admin","admin"]);
  if (staff.error) return fail(staff.error,staff.status);
  if (staff.session.mustChangePassword) return fail("password_change_required",403);
  if (Number(request.headers.get("Content-Length")) > 13 * 1024 * 1024) return fail("media_file_too_large",413);
  const form = await request.formData().catch(() => null);
  const id = form?.get("id");
  if (typeof id !== "string" || !uploadId.test(id)) return fail("invalid_attachment");
  const file = form.get("file");
  const item = await postAsset(file,true);
  if (!item) return fail("invalid_attachment");
  if (form.get("first") === "1") ctx?.waitUntil(collectExpiredPhotos(env));
  const prior = () => env.DB.prepare("SELECT object_key FROM pending_photos WHERE id=? AND owner_id=?").bind(id,staff.user.id).first();
  if (await prior()) return json({ok:true,id},200,origin);
  await env.MEDIA_BUCKET.put(item.key,file.stream(),{httpMetadata:{contentType:file.type}});
  try {
    await env.DB.prepare(
      "INSERT INTO pending_photos (id,owner_id,object_key,original_name,content_type,size_bytes) VALUES (?,?,?,?,?,?)"
    ).bind(id,staff.user.id,item.key,cleanString(file.name,180)||id,file.type,file.size).run();
  } catch {
    const winner = await prior();
    if (winner?.object_key !== item.key) await env.MEDIA_BUCKET.delete(item.key);
    if (!winner) return fail("upload_failed",500);
  }
  return json({ok:true,id},201,origin);
}

function attachPhotos(db, ids, articleId, userId) {
  // json_each keeps the statement count and binding count constant for large albums.
  // A missing or foreign id produces NULL and aborts the entire publication transaction.
  const list = JSON.stringify(ids);
  return [
    db.prepare("INSERT INTO media(id,object_key,original_name,content_type,size_bytes,uploaded_by) " +
      "SELECT p.id,p.object_key,p.original_name,p.content_type,p.size_bytes,p.owner_id FROM json_each(?) j " +
      "LEFT JOIN pending_photos p ON p.id=j.value AND p.owner_id=?").bind(list,userId),
    db.prepare("INSERT INTO article_photos(article_id,media_id,position) " +
      "SELECT ?,p.id,j.key FROM json_each(?) j LEFT JOIN pending_photos p ON p.id=j.value AND p.owner_id=?")
      .bind(articleId,list,userId),
    db.prepare("DELETE FROM pending_photos WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))")
      .bind(userId,list)
  ];
}

async function quickPublish(request, env, origin) {
  const fail = (error, status = 400) => json({ error }, status, origin);
  if (!origin || !/^multipart\/form-data\s*;/i.test(request.headers.get("Content-Type") || "")) return fail("origin_not_allowed", 403);
  const staff = await authenticateRoles(request, env, ["publisher", "super_admin", "admin"]);
  if (staff.error) return fail(staff.error, staff.status);
  if (staff.session.mustChangePassword) return fail("password_change_required", 403);
  // Bound memory before parsing multipart. Only a small, optional JPEG poster may accompany video.
  const length = Number(request.headers.get("Content-Length"));
  if (length > MAX_VIDEO + 2 * 1024 * 1024) return fail("video_too_large", 413);
  const form = await request.formData().catch(() => null);
  const raw = form?.get("text");
  const text = typeof raw === "string" ? raw.replace(/\r\n?/g, "\n").trim() : "";
  const id = form?.get("requestId");
  if (!text || text.length > MAX_TEXT || typeof id !== "string" || !uploadId.test(id)) return fail("invalid_post");
  if (form.getAll("file").length > 1 || form.getAll("poster").length > 1) return fail("invalid_attachment");
  const movieId=form.get("movieId");
  const previous = () => env.DB.prepare("SELECT slug FROM articles WHERE id=? AND created_by=? AND status='published'").bind(id, staff.user.id).first();
  if(movieId && await previous()) return json({ok:true,slug:"post-"+id},200,origin);
  const staged=movieId && typeof movieId==="string" && uploadId.test(movieId) ?
    await env.DB.prepare("SELECT * FROM movie_uploads WHERE id=? AND owner=? AND ready=1").bind(movieId,staff.user.id).first():null;
  if(movieId && (!staged || form.has("file"))) return fail("restart_movie",409);
  const file = staged ? {size:staged.size,type:staged.mime,name:staged.name} : form.get("file");
  const poster = form.get("poster");
  const ids = form.getAll("photos");
  if (ids.length > MAX_PHOTOS || ids.some(x=>typeof x !== "string" || !uploadId.test(x)) ||
      new Set(ids).size !== ids.length || (ids.length && (poster || (file && !VIDEO_TYPES.has(file.type))))) return fail("invalid_attachment");
  if (file !== null && fileProblem(file)) return fail(fileProblem(file));
  const asset = staged ? {id:movieId,key:staged.object_key,video:true,file,staged:true} : file ? await postAsset(file) : null;
  if (file !== null && !asset) return fail("invalid_attachment");
  if (poster !== null && (!asset?.video || poster.type !== "image/jpeg" || poster.size > 1024 * 1024)) return fail("invalid_attachment");
  const cover = asset?.video ? await postAsset(poster, true) : asset;
  if (poster && !cover) return fail("invalid_attachment");
  const auto=describePost(text);
  const title=cleanString(form.get("title"),240)||auto.title;
  const excerpt=cleanString(form.get("excerpt"),500)||auto.excerpt;
  const inferred=auto.category;
  const frTitle=cleanString(form.get("titleFr"),240), frBody=cleanString(form.get("bodyFr"),MAX_TEXT);
  if(Boolean(frTitle)!==Boolean(frBody))return fail("invalid_post");
  const selected = cleanString(form.get("category"),80);
  const category = selected || inferred;
  const slug = "post-" + id;
  const existing = await previous();
  if (existing) return json({ ok:true, slug:existing.slug }, 200, origin);
  const section = await env.DB.prepare(
    "SELECT id,slug FROM categories WHERE is_active=1 AND slug IN (?, 'national') ORDER BY CASE WHEN slug=? THEN 0 ELSE 1 END LIMIT 1"
  ).bind(category, category).first();
  if (selected && section?.slug !== selected) return fail("invalid_category");
  if (ids.length) {
    const available = await env.DB.prepare("SELECT COUNT(*) n FROM pending_photos WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))")
      .bind(staff.user.id,JSON.stringify(ids)).first();
    if (available.n !== ids.length) return fail("photos_expired",409);
  }
  const assets = asset?.video ? [asset, cover].filter(Boolean) : [cover].filter(Boolean);
  const statements = assets.map(item => env.DB.prepare(
    "INSERT INTO media (id,object_key,original_name,content_type,size_bytes,uploaded_by) VALUES (?,?,?,?,?,?)"
  ).bind(item.id,item.key,cleanString(item.file.name,180) || item.id,item.file.type,item.file.size,staff.user.id));
  statements.push(
    env.DB.prepare("INSERT INTO articles (id,slug,category_id,status,cover_media_id,created_by,updated_by,published_at) VALUES (?,?,?,'published',?,?,?,CURRENT_TIMESTAMP)")
      .bind(id,slug,section?.id || null,ids[0] || cover?.id || null,staff.user.id,staff.user.id),
    env.DB.prepare("INSERT INTO article_translations (article_id,language,title,excerpt,body) VALUES (?,'ar',?,?,?)")
      .bind(id,title,excerpt || null,text),
    env.DB.prepare("INSERT INTO audit_logs (actor_user_id,action,entity_type,entity_id,details_json) VALUES (?,'article_status_changed','article',?,?)")
      .bind(staff.user.id,id,JSON.stringify({ status:"published", method:"quick_post" }))
  );
  if (ids.length) statements.push(...attachPhotos(env.DB,ids,id,staff.user.id));
  if (staged) {
    statements[0]=env.DB.prepare("INSERT INTO media(id,object_key,original_name,content_type,size_bytes,uploaded_by) VALUES(?,(SELECT object_key FROM movie_uploads WHERE id=? AND owner=? AND ready=1),?,?,?,?)")
      .bind(movieId,movieId,staff.user.id,staged.name,staged.mime,staged.size,staff.user.id);
    statements.push(env.DB.prepare("DELETE FROM movie_uploads WHERE id=? AND owner=?").bind(movieId,staff.user.id));
  }
  if(form.get("breaking")==="1")statements.push(
    env.DB.prepare("UPDATE articles SET is_breaking=1 WHERE id=?").bind(id),
    env.DB.prepare("INSERT INTO alert_queue(article_id) VALUES(?)").bind(id)
  );
  if(frTitle) statements.push(env.DB.prepare("INSERT INTO article_translations (article_id,language,title,excerpt,body) VALUES (?,'fr',?,?,?)").bind(id,frTitle,cleanString(form.get("excerptFr"),500)||null,frBody));
  const thumb=form.get("thumb"), coverId=ids[0] || cover?.id;
  if(coverId && thumb?.type==="image/jpeg" && thumb.size<=32768 && await postAsset(thumb,true)){
    statements.push(env.DB.prepare("INSERT INTO cover_previews(media_id,jpeg) VALUES (?,?)").bind(coverId,await thumb.arrayBuffer()));
  }
  if (asset?.video) statements.push(
    env.DB.prepare("INSERT INTO videos (id,article_id,provider,external_url,title) SELECT ?,?,'other',?,? FROM media WHERE id=?")
      .bind(crypto.randomUUID(),id,"/api/media/" + asset.id,title,asset.id)
  );

  // Use different object keys per attempt. A retried request can never overwrite the winning upload.
  try {
    for (const item of assets) {
      if(!item.staged) await env.MEDIA_BUCKET.put(item.key, item.file.stream(), { httpMetadata: { contentType: item.file.type } });
    }
    await env.DB.batch(statements);
  } catch {
    // A timeout can occur after a successful commit. Check ownership before removing any blobs.
    const row = await env.DB.prepare("SELECT created_by, slug, status FROM articles WHERE id=?").bind(id).first();
    for (const item of assets) {
      if(item.staged) continue;
      if (!row || !(await env.DB.prepare("SELECT id FROM media WHERE id=?").bind(item.id).first())) {
        await env.MEDIA_BUCKET.delete(item.key).catch(() => {});
      }
    }
    if (row?.created_by === staff.user.id && row.slug === slug && row.status === "published") return json({ ok:true, slug }, 200, origin);
    return fail("post_failed", 500);
  }
  return json({ ok:true, slug }, 201, origin);
}

async function copyFacebookVideo(env, videoUrl, postId) {
  let parsed;
  try { parsed = new URL(videoUrl); } catch { return null; }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== "https:" || !(host === "fbcdn.net" || host.endsWith(".fbcdn.net"))) return null;
  const response = await fetch(parsed.toString(), { headers: { Accept: "video/mp4,video/*" } });
  if (!response.ok || !response.body) return null;
  const contentType = (response.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  if (contentType !== "video/mp4") {
    await response.body.cancel().catch(() => {});
    return null;
  }
  const sizeBytes = Number(response.headers.get("Content-Length") || 0);
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0 || sizeBytes > 80 * 1024 * 1024) {
    await response.body.cancel().catch(() => {});
    return null;
  }
  const id = crypto.randomUUID();
  const objectKey = "editorial/facebook-video-" + id + ".mp4";
  try {
    await env.MEDIA_BUCKET.put(objectKey, response.body, {
      httpMetadata: { contentType, contentDisposition: "inline" }
    });
  } catch {
    await env.MEDIA_BUCKET.delete(objectKey).catch(() => {});
    return null;
  }
  return {
    id, objectKey, contentType, sizeBytes,
    originalName: "facebook-video-" + cleanString(postId, 80) + ".mp4"
  };
}

function isValidSlug(value) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120;
}




function encodeBase64Url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

async function getFacebookEncryptionKey(env) {
  if (!env.FACEBOOK_CREDENTIALS_ENCRYPTION_KEY) throw new Error("facebook_encryption_key_missing");
  const raw = Uint8Array.from(atob(env.FACEBOOK_CREDENTIALS_ENCRYPTION_KEY), (character) => character.charCodeAt(0));
  if (raw.length !== 32) throw new Error("facebook_encryption_key_invalid");
  return crypto.subtle.importKey("raw", raw, { name: "AES-GCM" }, false, ["encrypt", "decrypt"]);
}

async function encryptFacebookCredential(env, value) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await getFacebookEncryptionKey(env);
  const encrypted = await crypto.subtle.encrypt(
    { name: "AES-GCM", iv }, key, new TextEncoder().encode(value)
  );
  return { cipher: encodeBase64Url(new Uint8Array(encrypted)), iv: encodeBase64Url(iv) };
}

async function decryptFacebookCredential(env, cipher, iv) {
  if (!cipher || !iv) throw new Error("facebook_credential_missing");
  const key = await getFacebookEncryptionKey(env);
  const decrypted = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: decodeBase64Url(iv) }, key, decodeBase64Url(cipher)
  );
  return new TextDecoder().decode(decrypted);
}

async function facebookWebhookVerifyToken(env) {
  const raw = Uint8Array.from(atob(env.FACEBOOK_CREDENTIALS_ENCRYPTION_KEY || ""), (character) => character.charCodeAt(0));
  if (raw.length !== 32) throw new Error("facebook_encryption_key_invalid");
  const key = await crypto.subtle.importKey("raw", raw, { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode("tawfiq-media-facebook-webhook-verify")));
  return encodeBase64Url(signature);
}

async function facebookGraph(env, path, params, method = "GET", accessToken = "") {
  const version = cleanString(env.META_GRAPH_VERSION || "v27.0", 20);
  const url = new URL("https://graph.facebook.com/" + version + "/" + path.replace(/^\/+/, ""));
  const values = new URLSearchParams();
  for (const [key, value] of Object.entries(params || {})) {
    if (value !== undefined && value !== null) values.set(key, String(value));
  }
  if (accessToken) values.set("access_token", accessToken);
  const response = await fetch(
    method === "GET" ? url.toString() + (values.size ? "?" + values.toString() : "") : url.toString(),
    {
      method,
      headers: method === "GET" ? { Accept: "application/json" } : {
        Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded"
      },
      body: method === "GET" ? undefined : values.toString()
    }
  );
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.error) {
    const error = new Error("facebook_graph_request_failed");
    error.metaCode = data.error?.code || null;
    throw error;
  }
  return data;
}

function escapeFacebookHtml(value) {
  return String(value || "").replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

async function verifyMetaWebhookSignature(rawBody, signature, secret) {
  if (!secret || !signature || !/^sha256=[a-f0-9]{64}$/i.test(signature)) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"]
  );
  const digest = new Uint8Array(await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(rawBody)
  ));
  const expected = "sha256=" + Array.from(digest, (byte) => byte.toString(16).padStart(2, "0")).join("");
  let mismatch = 0;
  const normalizedSignature = signature.toLowerCase();
  for (let index = 0; index < expected.length; index += 1) {
    mismatch |= expected.charCodeAt(index) ^ normalizedSignature.charCodeAt(index);
  }
  return mismatch === 0;
}

function safeFacebookPostUrl(value) {
  try {
    const parsed = new URL(value);
    const host = parsed.hostname.toLowerCase();
    if (parsed.protocol !== "https:" ||
        !(host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.watch")) {
      return "";
    }
    return parsed.toString();
  } catch {
    return "";
  }
}


async function copyFacebookCoverImage(env, imageUrl, postId) {
  let parsed;
  try { parsed = new URL(imageUrl); } catch { return null; }
  const host = parsed.hostname.toLowerCase();
  if (parsed.protocol !== "https:" || !(host === "fbcdn.net" || host.endsWith(".fbcdn.net"))) {
    return null;
  }
  const response = await fetch(parsed.toString(), { headers: { Accept: "image/*" } });
  if (!response.ok) return null;
  const contentType = (response.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  const extension = safeFileExtension(contentType);
  if (!extension) return null;
  const declaredLength = Number(response.headers.get("Content-Length") || 0);
  if (declaredLength > 12 * 1024 * 1024) return null;
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (bytes.length <= 0 || bytes.length > 12 * 1024 * 1024 || !hasValidImageSignature(contentType, bytes)) {
    return null;
  }
  const id = crypto.randomUUID();
  const objectKey = "editorial/facebook-" + id + "." + extension;
  await env.MEDIA_BUCKET.put(objectKey, bytes, {
    httpMetadata: { contentType }
  });
  return {
    id,
    objectKey,
    contentType,
    sizeBytes: bytes.length,
    originalName: "facebook-" + cleanString(postId, 80) + "." + extension
  };
}

async function importFacebookPost(env, pageId, postId, pageAccessToken) {
  const reservation = await env.DB.prepare(
    "INSERT OR IGNORE INTO social_imports (id, platform, page_id, external_post_id, status) VALUES (?, 'facebook', ?, ?, 'processing')"
  ).bind(crypto.randomUUID(), pageId, postId).run();

  if ((reservation.meta?.changes || 0) === 0) {
    const existing = await env.DB.prepare(
      "SELECT status FROM social_imports WHERE platform='facebook' AND external_post_id=? LIMIT 1"
    ).bind(postId).first();
    if (!existing || existing.status !== "failed") return { imported: false, reason: "already_seen" };
    const retry = await env.DB.prepare(
      "UPDATE social_imports SET status='processing', error_code=NULL, updated_at=CURRENT_TIMESTAMP WHERE platform='facebook' AND external_post_id=? AND status='failed'"
    ).bind(postId).run();
    if ((retry.meta?.changes || 0) === 0) return { imported: false, reason: "already_processing" };
  }

  const uploadedObjectKeys = [];
  try {
    const version = cleanString(env.META_GRAPH_VERSION || "v27.0", 20);
    const graphUrl = new URL("https://graph.facebook.com/" + version + "/" + encodeURIComponent(postId));
    graphUrl.searchParams.set(
      "fields",
      "id,message,created_time,permalink_url,is_published,full_picture,source,attachments{media_type,type,url}"
    );
    graphUrl.searchParams.set("access_token", pageAccessToken);
    const graphResponse = await fetch(graphUrl.toString(), {
      headers: { Accept: "application/json" }
    });
    const post = await graphResponse.json().catch(() => ({}));
    if (!graphResponse.ok || post.error) throw new Error("facebook_graph_fetch_failed");

    if (post.is_published === false) {
      await env.DB.prepare(
        "UPDATE social_imports SET status='skipped', updated_at=CURRENT_TIMESTAMP WHERE platform='facebook' AND external_post_id=?"
      ).bind(postId).run();
      return { imported: false, reason: "not_published" };
    }

    const message = cleanString(post.message, 60000);
    const lines = message.split(/\n{2,}/).map((part) => part.trim()).filter(Boolean);
    const title = (lines[0] || "منشور جديد من صفحة فيسبوك").replace(/\s+/g, " ").slice(0, 150);
    const excerpt = message.replace(/\s+/g, " ").slice(0, 450) || null;
    const bodyParts = [...lines];
    const postUrl = safeFacebookPostUrl(post.permalink_url);
    if (postUrl) bodyParts.push("المصدر على فيسبوك: " + postUrl);
    if (!bodyParts.length) bodyParts.push("منشور جديد من صفحة فيسبوك الرسمية.");

    const articleId = crypto.randomUUID();
    const categoryId = classifyPost(message);
    const slug = ("facebook-" + postId.replace(/[^a-zA-Z0-9]+/g, "-").toLowerCase()).slice(0, 110);
    const publishedAt = post.created_time && Number.isFinite(Date.parse(post.created_time))
      ? new Date(post.created_time).toISOString().slice(0, 19).replace("T", " ")
      : new Date().toISOString().slice(0, 19).replace("T", " ");
    let coverMedia = null;
    if (post.full_picture) {
      try {
        coverMedia = await copyFacebookCoverImage(env, post.full_picture, postId);
        if (coverMedia?.objectKey) uploadedObjectKeys.push(coverMedia.objectKey);
      } catch {
        coverMedia = null;
      }
    }

    const attachments = post.attachments?.data || [];
    const hasVideo = Boolean(post.source) || attachments.some((attachment) =>
      /video|reel/i.test(String(attachment.media_type || attachment.type || ""))
    );
    let videoMedia = null;
    if (hasVideo && post.source) {
      try {
        videoMedia = await copyFacebookVideo(env, post.source, postId);
        if (videoMedia?.objectKey) uploadedObjectKeys.push(videoMedia.objectKey);
      } catch {
        videoMedia = null;
      }
    }

    const statements = [
      env.DB.prepare(
        "INSERT INTO articles (id, slug, category_id, status, is_breaking, is_featured, published_at, cover_media_id) VALUES (?, ?, ?, 'published', 0, 0, ?, ?)"
      ).bind(articleId, slug, categoryId, publishedAt, coverMedia?.id || null),
      env.DB.prepare(
        "INSERT INTO article_translations (article_id, language, title, excerpt, body) VALUES (?, 'ar', ?, ?, ?)"
      ).bind(articleId, title, excerpt, bodyParts.join("\n\n")),
      env.DB.prepare(
        "UPDATE social_imports SET article_id=?, external_url=?, status='imported', error_code=NULL, updated_at=CURRENT_TIMESTAMP WHERE platform='facebook' AND external_post_id=?"
      ).bind(articleId, postUrl || null, postId),
      env.DB.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (NULL, 'facebook_post_imported', 'article', ?, ?)"
      ).bind(articleId, JSON.stringify({ pageId, postId, source: postUrl || null }))
    ];

    if (coverMedia) {
      statements.push(
        env.DB.prepare(
          "INSERT INTO media (id, object_key, original_name, content_type, size_bytes, alt_ar, alt_fr) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).bind(coverMedia.id, coverMedia.objectKey, coverMedia.originalName, coverMedia.contentType, coverMedia.sizeBytes, title, title)
      );
    }

    if (videoMedia) {
      statements.push(
        env.DB.prepare(
          "INSERT INTO media (id, object_key, original_name, content_type, size_bytes, alt_ar, alt_fr) VALUES (?, ?, ?, ?, ?, ?, ?)"
        ).bind(videoMedia.id, videoMedia.objectKey, videoMedia.originalName, videoMedia.contentType, videoMedia.sizeBytes, title, title)
      );
    }
    if (hasVideo && (videoMedia || postUrl)) {
      statements.push(
        env.DB.prepare(
          "INSERT INTO videos (id, article_id, provider, external_url, external_id, title) VALUES (?, ?, 'facebook', ?, ?, ?)"
        ).bind(crypto.randomUUID(), articleId, videoMedia ? ("/api/media/" + videoMedia.id) : postUrl, postId, title)
      );
    }
    await env.DB.batch(statements);
    return { imported: true, articleId };
  } catch (error) {
    await Promise.all(uploadedObjectKeys.map((objectKey) => env.MEDIA_BUCKET.delete(objectKey).catch(() => {})));
    await env.DB.prepare(
      "UPDATE social_imports SET status='failed', error_code='facebook_import_failed', updated_at=CURRENT_TIMESTAMP WHERE platform='facebook' AND external_post_id=?"
    ).bind(postId).run().catch(() => {});
    throw error;
  }
}

export default {
  async scheduled(event,env) {
    if(event.cron==="*/2 * * * *")return broadcast(env.DB);
    await Promise.all([collectExpiredPhotos(env),expireMovies(env)]);
  },
  async fetch(request, env, ctx) {
    const pathname = new URL(request.url).pathname;
    if (!pathname.startsWith("/api/auth/") && pathname !== "/api/admin/team/users") {
      return handleRequest(request, env, ctx);
    }
    try {
      return await handleRequest(request, env, ctx);
    } catch (error) {
      const origin = request.headers.get("Origin");
      // Never log request bodies, cookies, salts or database errors.
      console.error("authentication_unavailable", error?.name, error?.message === "password_key_unavailable" ? "key" : "request");
      return json({ error: "authentication_unavailable" }, 503, allowedOrigin(origin) ? origin : null);
    }
  }
};

async function handleRequest(request, env, ctx) {
    const url = new URL(request.url);
    const requestOrigin = request.headers.get("Origin");
    const corsOrigin = requestOrigin && allowedOrigin(requestOrigin) ? requestOrigin : null;

    if (request.method === "OPTIONS") {
      if (!corsOrigin) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": corsOrigin,
          "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
          "Access-Control-Allow-Headers": "Content-Type",
          "Access-Control-Allow-Credentials": "true",
          "Access-Control-Max-Age": "86400",
          Vary: "Origin"
        }
      });
    }
    const isMetaCallback = url.pathname === "/api/integrations/facebook/callback" && request.method === "GET";
    const isMetaWebhook = url.pathname === "/api/integrations/facebook/webhook";
    if (requestOrigin && !corsOrigin && !isMetaCallback && !isMetaWebhook) return json({ error: "origin_not_allowed" }, 403);


    if (url.pathname === "/api/admin/integrations/facebook/status" && request.method === "GET") {
      const staff = await authenticateRoles(request, env, ["super_admin"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const integration = await env.DB.prepare(
        "SELECT page_id, page_name, status, connected_at, last_sync_at, updated_at, app_id FROM social_integrations WHERE platform='facebook' LIMIT 1"
      ).first();
      let verificationToken = "";
      try { verificationToken = await facebookWebhookVerifyToken(env); } catch {}
      return json({
        configured: Boolean(integration?.app_id),
        appId: integration?.app_id || "",
        connected: integration?.status === "connected",
        page: integration ? {
          id: integration.page_id, name: integration.page_name,
          connectedAt: integration.connected_at, lastSyncAt: integration.last_sync_at
        } : null,
        callbackUrl: "https://api.tawfiq-media.net/api/integrations/facebook/webhook",
        verificationToken
      }, 200, corsOrigin);
    }

    if (url.pathname === "/api/admin/integrations/facebook/configure" && request.method === "POST") {
      const staff = await authenticateRoles(request, env, ["super_admin"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const payload = await request.json().catch(() => null);
      const appId = cleanString(payload?.appId, 32);
      const appSecret = cleanString(payload?.appSecret, 160);
      if (!/^\d{5,24}$/.test(appId) || appSecret.length < 24 || appSecret.length > 160) {
        return json({ error: "facebook_app_credentials_invalid" }, 400, corsOrigin);
      }
      try {
        const encryptedSecret = await encryptFacebookCredential(env, appSecret);
        await env.DB.prepare(
          "INSERT INTO social_integrations (platform, app_id, app_secret_cipher, app_secret_iv, status) VALUES ('facebook', ?, ?, ?, 'not_connected') " +
          "ON CONFLICT(platform) DO UPDATE SET app_id=excluded.app_id, app_secret_cipher=excluded.app_secret_cipher, app_secret_iv=excluded.app_secret_iv, page_id=NULL, page_name=NULL, page_token_cipher=NULL, page_token_iv=NULL, status='not_connected', connected_at=NULL, updated_at=CURRENT_TIMESTAMP"
        ).bind(appId, encryptedSecret.cipher, encryptedSecret.iv).run();
        return json({ ok: true }, 200, corsOrigin);
      } catch {
        return json({ error: "facebook_credentials_save_failed" }, 500, corsOrigin);
      }
    }

    if (url.pathname === "/api/admin/integrations/facebook/connect" && request.method === "POST") {
      const staff = await authenticateRoles(request, env, ["super_admin"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const credentials = await env.DB.prepare(
        "SELECT app_id FROM social_integrations WHERE platform='facebook' LIMIT 1"
      ).first();
      if (!credentials?.app_id) return json({ error: "facebook_app_not_configured" }, 400, corsOrigin);
      const stateBytes = crypto.getRandomValues(new Uint8Array(32));
      const state = encodeBase64Url(stateBytes);
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state));
      const stateHash = encodeBase64Url(new Uint8Array(hash));
      await env.DB.prepare(
        "INSERT INTO social_oauth_states (state_hash, actor_user_id, expires_at) VALUES (?, ?, datetime('now', '+10 minutes'))"
      ).bind(stateHash, staff.user.id).run();
      const redirectUri = "https://api.tawfiq-media.net/api/integrations/facebook/callback";
      const oauthUrl = new URL("https://www.facebook.com/v27.0/dialog/oauth");
      oauthUrl.searchParams.set("client_id", credentials.app_id);
      oauthUrl.searchParams.set("redirect_uri", redirectUri);
      oauthUrl.searchParams.set("response_type", "code");
      oauthUrl.searchParams.set("state", state);
      oauthUrl.searchParams.set("scope", "pages_show_list,pages_read_engagement,pages_read_user_content,pages_manage_metadata");
      oauthUrl.searchParams.set("auth_type", "rerequest");
      return json({ url: oauthUrl.toString() }, 200, corsOrigin);
    }

    if (url.pathname === "/api/integrations/facebook/callback" && request.method === "GET") {
      const state = cleanString(url.searchParams.get("state"), 256);
      const code = cleanString(url.searchParams.get("code"), 4096);
      if (!state || !code) {
        return Response.redirect("https://tawfiq-media.net/admin?facebook=authorization_failed", 302);
      }
      const hash = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(state));
      const stateHash = encodeBase64Url(new Uint8Array(hash));
      const oauthState = await env.DB.prepare(
        "SELECT state_hash, actor_user_id FROM social_oauth_states WHERE state_hash=? AND expires_at > CURRENT_TIMESTAMP LIMIT 1"
      ).bind(stateHash).first();
      await env.DB.prepare("DELETE FROM social_oauth_states WHERE state_hash=?").bind(stateHash).run();
      if (!oauthState) return Response.redirect("https://tawfiq-media.net/admin?facebook=authorization_expired", 302);
      const authorizingUser = await env.DB.prepare(
        "SELECT id, status FROM users WHERE id=? LIMIT 1"
      ).bind(oauthState.actor_user_id).first();
      const authorizingRoles = authorizingUser?.status === "active"
        ? await getUserRoles(env.DB, authorizingUser.id)
        : [];
      if (!authorizingRoles.includes("super_admin")) {
        return Response.redirect("https://tawfiq-media.net/admin?facebook=authorization_failed", 302);
      }

      try {
        const integration = await env.DB.prepare(
          "SELECT app_id, app_secret_cipher, app_secret_iv FROM social_integrations WHERE platform='facebook' LIMIT 1"
        ).first();
        if (!integration?.app_id || !integration.app_secret_cipher) throw new Error("facebook_app_not_configured");
        const appSecret = await decryptFacebookCredential(env, integration.app_secret_cipher, integration.app_secret_iv);
        const redirectUri = "https://api.tawfiq-media.net/api/integrations/facebook/callback";
        const shortToken = await facebookGraph(env, "oauth/access_token", {
          client_id: integration.app_id, client_secret: appSecret,
          redirect_uri: redirectUri, code
        });
        const longToken = await facebookGraph(env, "oauth/access_token", {
          grant_type: "fb_exchange_token", client_id: integration.app_id,
          client_secret: appSecret, fb_exchange_token: shortToken.access_token
        });
        const pageList = await facebookGraph(env, "me/accounts", {
          fields: "id,name,access_token,tasks", limit: 100
        }, "GET", longToken.access_token);
        const targetPage = (pageList.data || []).find((page) => String(page.id) === "61568465128849");
        if (!targetPage?.access_token) {
          return Response.redirect("https://tawfiq-media.net/admin?facebook=page_not_found", 302);
        }
        const tasks = targetPage.tasks || [];
        if (!tasks.some((task) => ["CREATE_CONTENT", "MANAGE", "MODERATE"].includes(task))) {
          return Response.redirect("https://tawfiq-media.net/admin?facebook=page_permission_required", 302);
        }
        await facebookGraph(env, encodeURIComponent(targetPage.id) + "/subscribed_apps", {
          subscribed_fields: "feed"
        }, "POST", targetPage.access_token);
        const encryptedToken = await encryptFacebookCredential(env, targetPage.access_token);
        await env.DB.prepare(
          "UPDATE social_integrations SET page_id=?, page_name=?, page_token_cipher=?, page_token_iv=?, status='connected', connected_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE platform='facebook'"
        ).bind(
          String(targetPage.id), cleanString(targetPage.name, 180),
          encryptedToken.cipher, encryptedToken.iv
        ).run();
        return Response.redirect("https://tawfiq-media.net/admin?facebook=connected", 302);
      } catch {
        return Response.redirect("https://tawfiq-media.net/admin?facebook=connection_failed", 302);
      }
    }


    if (url.pathname === "/api/integrations/facebook/webhook" && request.method === "GET") {
      const mode = url.searchParams.get("hub.mode");
      const token = url.searchParams.get("hub.verify_token");
      const challenge = url.searchParams.get("hub.challenge");
      let expected = "";
      try { expected = await facebookWebhookVerifyToken(env); } catch {}
      if (!expected) return new Response("Facebook webhook is not configured", { status: 503 });
      if (mode === "subscribe" && token === expected && challenge !== null) {
        return new Response(challenge, {
          status: 200,
          headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }
        });
      }
      return new Response("Forbidden", { status: 403 });
    }

    if (url.pathname === "/api/integrations/facebook/webhook" && request.method === "POST") {
      const integration = await env.DB.prepare(
        "SELECT page_id, app_secret_cipher, app_secret_iv, page_token_cipher, page_token_iv, status FROM social_integrations WHERE platform='facebook' LIMIT 1"
      ).first();
      if (!integration || integration.status !== "connected" || !integration.page_token_cipher) {
        return json({ error: "facebook_integration_not_configured" }, 503);
      }
      const rawBody = await request.text();
      let appSecret = "";
      let pageAccessToken = "";
      try {
        appSecret = await decryptFacebookCredential(env, integration.app_secret_cipher, integration.app_secret_iv);
        pageAccessToken = await decryptFacebookCredential(env, integration.page_token_cipher, integration.page_token_iv);
      } catch {
        return json({ error: "facebook_credentials_unavailable" }, 503);
      }
      const signature = request.headers.get("X-Hub-Signature-256") || "";
      const validSignature = await verifyMetaWebhookSignature(rawBody, signature, appSecret);
      if (!validSignature) return json({ error: "invalid_webhook_signature" }, 401);
      let payload;
      try { payload = JSON.parse(rawBody); } catch { payload = null; }
      if (!payload || payload.object !== "page" || !Array.isArray(payload.entry)) {
        return json({ error: "invalid_facebook_webhook_payload" }, 400);
      }
      try {
        for (const entry of payload.entry) {
          if (String(entry.id) !== String(integration.page_id)) continue;
          for (const change of (entry.changes || [])) {
            const value = change.value || {};
            if (change.field !== "feed" || value.item !== "post" || value.verb !== "add") continue;
            const postId = cleanString(value.post_id || "", 160);
            if (!postId) continue;
            const result = await importFacebookPost(env, String(integration.page_id), postId, pageAccessToken);
            if (result.imported) {
              await env.DB.prepare(
                "UPDATE social_integrations SET last_sync_at=CURRENT_TIMESTAMP, updated_at=CURRENT_TIMESTAMP WHERE platform='facebook'"
              ).run();
            }
          }
        }
        return json({ ok: true, received: true }, 200);
      } catch {
        return json({ error: "facebook_post_import_failed" }, 503);
      }
    }


    const impression = url.pathname.match(/^\/api\/public\/ads\/([a-zA-Z0-9-]+)\/impression$/);
    if (impression && request.method === "POST") {
      if (!trustedAuthRequest(request, corsOrigin)) return json({ error: "origin_not_allowed" }, 403, corsOrigin);
      await env.DB.prepare("UPDATE ads SET impressions_count=impressions_count+1 WHERE id=? AND status='active' AND (starts_at IS NULL OR datetime(starts_at)<=CURRENT_TIMESTAMP) AND (ends_at IS NULL OR datetime(ends_at)>=CURRENT_TIMESTAMP)")
        .bind(impression[1]).run();
      return json({ok:true}, 200, corsOrigin);
    }
    const adClickMatch=url.pathname.match(new RegExp("^/api/public/ads/([a-zA-Z0-9-]+)/click$"));
    if(adClickMatch&&request.method==="GET"){
      const ad=await env.DB.prepare("SELECT id,target_url FROM ads WHERE id=? AND status='active' AND (starts_at IS NULL OR datetime(starts_at)<=CURRENT_TIMESTAMP) AND (ends_at IS NULL OR datetime(ends_at)>=CURRENT_TIMESTAMP) LIMIT 1").bind(adClickMatch[1]).first();
      if(!ad)return new Response("Advertisement not available",{status:404});
      let target;try{target=new URL(ad.target_url);}catch{return new Response("Invalid destination",{status:400});}
      if(target.protocol!=="https:")return new Response("Invalid destination",{status:400});
      await env.DB.prepare("UPDATE ads SET clicks_count=clicks_count+1 WHERE id=?").bind(ad.id).run();
      return Response.redirect(target.toString(),302);
    }
    if(url.pathname==="/api/public/ads"&&request.method==="GET"){
      const placement=cleanString(url.searchParams.get("placement"),40),valid=["home_top","home_mid","news_top","article_bottom","footer"];
      if(placement&&!valid.includes(placement))return json({ads:[]},200,corsOrigin);
      const result=await env.DB.prepare("SELECT a.id,a.name,a.placement,a.alt_ar,a.alt_fr,m.id AS media_id FROM ads a JOIN media m ON m.id=a.media_id WHERE a.status='active' AND (a.starts_at IS NULL OR datetime(a.starts_at)<=CURRENT_TIMESTAMP) AND (a.ends_at IS NULL OR datetime(a.ends_at)>=CURRENT_TIMESTAMP) AND (?='' OR a.placement=?) ORDER BY a.sort_order,a.created_at DESC LIMIT 8").bind(placement,placement).all();
      const rows=result.results||[];
      return json({ads:rows.map(x=>({id:x.id,name:x.name,placement:x.placement,alt_ar:x.alt_ar,alt_fr:x.alt_fr,image_url:"/api/media/"+x.media_id,click_url:"/api/public/ads/"+x.id+"/click"}))},200,corsOrigin);
    }
    if(url.pathname==="/api/admin/ads"&&request.method==="GET"){
      const staff=await authenticateRoles(request,env,["super_admin","admin"]);if(staff.error)return json({error:staff.error},staff.status,corsOrigin);
      const result=await env.DB.prepare("SELECT a.id,a.name,a.media_id,a.target_url,a.placement,a.alt_ar,a.alt_fr,a.status,a.starts_at,a.ends_at,a.sort_order,a.impressions_count,a.clicks_count,a.created_at,a.updated_at,m.original_name FROM ads a LEFT JOIN media m ON m.id=a.media_id ORDER BY a.created_at DESC LIMIT 200").all();
      return json({ads:(result.results||[]).map(a=>({...a,image_url:a.media_id?"/api/media/"+a.media_id:null}))},200,corsOrigin);
    }
    if(url.pathname==="/api/admin/ads"&&request.method==="POST"){
      const staff=await authenticateRoles(request,env,["super_admin","admin"]);if(staff.error)return json({error:staff.error},staff.status,corsOrigin);
      const p=await request.json().catch(()=>null),name=cleanString(p?.name,180),mediaId=cleanString(p?.mediaId,80),targetUrl=cleanString(p?.targetUrl,1200),placement=cleanString(p?.placement,40);
      const altAr=cleanString(p?.altAr,240),altFr=cleanString(p?.altFr,240),status=p?.status==="active"?"active":"paused",sortOrder=Math.max(0,Math.min(9999,Number(p?.sortOrder)||100));
      const valid=["home_top","home_mid","news_top","article_bottom","footer"];let target;try{target=new URL(targetUrl);}catch{target=null;}
      if(!name||!mediaId||!target||target.protocol!=="https:")return json({error:!mediaId?"ad_media_required":"ad_target_invalid"},400,corsOrigin);
      if(!valid.includes(placement))return json({error:"ad_placement_invalid"},400,corsOrigin);
      const media=await env.DB.prepare("SELECT id FROM media WHERE id=? AND content_type LIKE 'image/%' LIMIT 1").bind(mediaId).first();if(!media)return json({error:"ad_media_required"},400,corsOrigin);
      const parseDate=v=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?"invalid":d.toISOString().slice(0,19).replace("T"," ");};
      const starts=parseDate(p?.startsAt),ends=parseDate(p?.endsAt);if(starts==="invalid"||ends==="invalid"||(starts&&ends&&new Date(starts)>new Date(ends)))return json({error:"ad_dates_invalid"},400,corsOrigin);
      await env.DB.prepare("INSERT INTO ads (id,name,media_id,target_url,placement,alt_ar,alt_fr,status,starts_at,ends_at,sort_order,created_by) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)").bind(crypto.randomUUID(),name,mediaId,target.toString(),placement,altAr||null,altFr||null,status,starts,ends,sortOrder,staff.user.id).run();
      return json({ok:true},201,corsOrigin);
    }
    const adminAdMatch=url.pathname.match(new RegExp("^/api/admin/ads/([a-zA-Z0-9-]+)$"));
    if(adminAdMatch&&request.method==="PATCH"){
      const staff=await authenticateRoles(request,env,["super_admin","admin"]);if(staff.error)return json({error:staff.error},staff.status,corsOrigin);
      const p=await request.json().catch(()=>null),name=cleanString(p?.name,180),mediaId=cleanString(p?.mediaId,80),targetUrl=cleanString(p?.targetUrl,1200),placement=cleanString(p?.placement,40);
      const altAr=cleanString(p?.altAr,240),altFr=cleanString(p?.altFr,240),status=p?.status==="active"?"active":"paused",sortOrder=Math.max(0,Math.min(9999,Number(p?.sortOrder)||100));
      const valid=["home_top","home_mid","news_top","article_bottom","footer"];let target;try{target=new URL(targetUrl);}catch{target=null;}
      if(!name||!mediaId||!target||target.protocol!=="https:")return json({error:!mediaId?"ad_media_required":"ad_target_invalid"},400,corsOrigin);
      if(!valid.includes(placement))return json({error:"ad_placement_invalid"},400,corsOrigin);
      const media=await env.DB.prepare("SELECT id FROM media WHERE id=? AND content_type LIKE 'image/%' LIMIT 1").bind(mediaId).first();if(!media)return json({error:"ad_media_required"},400,corsOrigin);
      const parseDate=v=>{if(!v)return null;const d=new Date(v);return Number.isNaN(d.getTime())?"invalid":d.toISOString().slice(0,19).replace("T"," ");};
      const starts=parseDate(p?.startsAt),ends=parseDate(p?.endsAt);if(starts==="invalid"||ends==="invalid"||(starts&&ends&&new Date(starts)>new Date(ends)))return json({error:"ad_dates_invalid"},400,corsOrigin);
      const updated=await env.DB.prepare("UPDATE ads SET name=?,media_id=?,target_url=?,placement=?,alt_ar=?,alt_fr=?,status=?,starts_at=?,ends_at=?,sort_order=?,updated_at=CURRENT_TIMESTAMP WHERE id=?").bind(name,mediaId,target.toString(),placement,altAr||null,altFr||null,status,starts,ends,sortOrder,adminAdMatch[1]).run();
      if((updated.meta?.changes||0)!==1)return json({error:"ad_not_found"},404,corsOrigin);return json({ok:true},200,corsOrigin);
    }
    if(adminAdMatch&&request.method==="DELETE"){
      const staff=await authenticateRoles(request,env,["super_admin","admin"]);if(staff.error)return json({error:staff.error},staff.status,corsOrigin);
      const deleted=await env.DB.prepare("DELETE FROM ads WHERE id=?").bind(adminAdMatch[1]).run();if((deleted.meta?.changes||0)!==1)return json({error:"ad_not_found"},404,corsOrigin);return json({ok:true},200,corsOrigin);
    }
    if(url.pathname==="/api/public/alerts"&&request.method==="POST"){
      if(!trustedAuthRequest(request,corsOrigin))return json({error:"origin_not_allowed"},403,corsOrigin);
      return subscription(env.DB,await request.json().catch(()=>null),(data,status=200)=>json(data,status,corsOrigin));
    }
    if(url.pathname==="/api/public/alert"&&request.method==="GET"){
      return json({article:await currentAlert(env.DB,url.searchParams.get("language")==="fr"?"fr":"ar")},200,corsOrigin);
    }
    if(url.pathname==="/api/public/news-map"&&request.method==="GET"){
      const rows=await env.DB.prepare("SELECT a.slug,a.published_at,t.title FROM articles a JOIN article_translations t ON t.article_id=a.id AND t.language='ar' WHERE a.status='published' AND a.published_at BETWEEN datetime('now','-48 hours') AND CURRENT_TIMESTAMP ORDER BY a.published_at DESC LIMIT 1000").all();
      return json({articles:rows.results},200,corsOrigin);
    }
    if(url.pathname==="/api/public/analytics/share"&&request.method==="POST"){
      if(!trustedAuthRequest(request,corsOrigin))return json({error:"origin_not_allowed"},403,corsOrigin);
      const slug=cleanString((await request.json().catch(()=>null))?.slug,120);
      if(!isValidSlug(slug))return json({error:"invalid_slug"},400,corsOrigin);
      await env.DB.prepare("INSERT INTO daily_shares(day,article_id) SELECT date('now'),id FROM articles WHERE slug=? AND status='published' ON CONFLICT(day,article_id) DO UPDATE SET clicks=clicks+1").bind(slug).run();
      return json({ok:true},202,corsOrigin);
    }
    if(url.pathname==="/api/public/analytics/view"&&request.method==="POST"){
      if(!trustedAuthRequest(request,corsOrigin))return json({error:"origin_not_allowed"},403,corsOrigin);
      const p=await request.json().catch(()=>null),page=cleanString(p?.page,200),language=p?.language==="fr"?"fr":"ar";
      if(!page.startsWith("/")||page.startsWith("/admin")||page.includes(".."))return json({error:"invalid_page"},400,corsOrigin);
      await env.DB.prepare("INSERT INTO page_views (view_date,page_path,language,views) VALUES (date('now'),?,?,1) ON CONFLICT(view_date,page_path,language) DO UPDATE SET views=views+1").bind(page,language).run();
      return json({ok:true},202,corsOrigin);
    }
    if(url.pathname==="/api/admin/analytics/overview"&&request.method==="GET"){
      const staff=await authenticateRoles(request,env,["super_admin","admin","chief_editor"]);if(staff.error)return json({error:staff.error},staff.status,corsOrigin);
      const [shared,summary,top,daily]=await Promise.all([
       env.DB.prepare("SELECT a.slug,t.title,SUM(s.clicks) clicks FROM daily_shares s JOIN articles a ON a.id=s.article_id JOIN article_translations t ON t.article_id=a.id AND t.language='ar' WHERE day>=date('now','-29 days') AND a.status='published' GROUP BY a.id ORDER BY clicks DESC LIMIT 10").all(),
       env.DB.prepare("SELECT COALESCE(SUM(views),0) total_views,COALESCE(SUM(CASE WHEN view_date=date('now') THEN views ELSE 0 END),0) today_views,COUNT(DISTINCT page_path) pages_viewed FROM page_views WHERE view_date>=date('now','-29 days')").first(),
       env.DB.prepare("SELECT page_path,SUM(views) views FROM page_views WHERE view_date>=date('now','-29 days') GROUP BY page_path ORDER BY views DESC LIMIT 10").all(),
       env.DB.prepare("SELECT view_date,SUM(views) views FROM page_views WHERE view_date>=date('now','-29 days') GROUP BY view_date ORDER BY view_date DESC LIMIT 30").all()
      ]);
      return json({shared:shared.results,summary:{totalViews:summary?.total_views||0,todayViews:summary?.today_views||0,pagesViewed:summary?.pages_viewed||0},topPages:top.results||[],daily:(daily.results||[]).reverse()},200,corsOrigin);
    }
    if(url.pathname==="/api/admin/integrations/facebook/imports"&&request.method==="GET"){
      const staff=await authenticateRoles(request,env,["super_admin"]);if(staff.error)return json({error:staff.error},staff.status,corsOrigin);
      const result=await env.DB.prepare("SELECT s.id,s.external_post_id,s.external_url,s.status,s.error_code,s.created_at,s.updated_at,COALESCE(ar.title,fr.title,'') article_title FROM social_imports s LEFT JOIN articles a ON a.id=s.article_id LEFT JOIN article_translations ar ON ar.article_id=a.id AND ar.language='ar' LEFT JOIN article_translations fr ON fr.article_id=a.id AND fr.language='fr' WHERE s.platform='facebook' ORDER BY s.created_at DESC LIMIT 30").all();
      const summary=await env.DB.prepare("SELECT COUNT(*) AS total,COALESCE(SUM(status='imported'),0) AS imported,COALESCE(SUM(status='failed'),0) AS failed, MAX(CASE WHEN status='imported' THEN updated_at END) AS last_success FROM social_imports WHERE platform='facebook'").first();
      return json({imports:result.results||[],summary},200,corsOrigin);
    }

    if (url.pathname === "/health" && request.method === "GET") {
      try {
        const row = await env.DB.prepare("SELECT 1 AS ok").first();
        return json({
          ok: row?.ok === 1,
          service: "tawfiq-media-api",
          database: "connected",
          mediaStorage: "configured",
          authentication: "cloudflare_d1_sessions",
          timestamp: new Date().toISOString()
        }, 200, corsOrigin);
      } catch {
        return json({ ok: false, service: "tawfiq-media-api", error: "database_unavailable" }, 503, corsOrigin);
      }
    }

    if (url.pathname === "/api/admin/status" && request.method === "GET") {
      const [result, pending] = await Promise.all([
        env.DB.prepare("SELECT setting_value FROM system_settings WHERE setting_key = 'admin_initialized'").first(),
        env.DB.prepare(
          "SELECT COUNT(*) AS total FROM users u " +
          "JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id " +
          "WHERE u.status = 'active' AND r.code = 'super_admin' " +
          "AND (u.password_hash IS NULL OR u.password_salt IS NULL)"
        ).first()
      ]);
      return json({
        initialized: result?.setting_value === "true",
        passwordSetupRequired: (pending?.total || 0) > 0,
        authentication: "cloudflare"
      }, 200, corsOrigin);
    }

    if (url.pathname === "/api/auth/activate" && request.method === "POST") {
      if (!trustedAuthRequest(request, corsOrigin)) return json({ error: "origin_not_allowed" }, 403, corsOrigin);
      if (!env.AUTH_SETUP_SECRET) return json({ error: "activation_unavailable" }, 503, corsOrigin);
      const payload = await request.json().catch(() => null);
      const setupSecret = typeof payload?.setupSecret === "string" ? payload.setupSecret : "";
      const newPassword = typeof payload?.newPassword === "string" ? payload.newPassword : "";
      if (!safeEqual(setupSecret, env.AUTH_SETUP_SECRET)) return json({ error: "invalid_activation_code" }, 401, corsOrigin);
      if (!validNewPassword(newPassword, ADMIN_PASSWORD_MIN)) return json({ error: "password_too_weak" }, 400, corsOrigin);

      const admins = await env.DB.prepare(
        "SELECT u.id, u.email, u.display_name FROM users u " +
        "JOIN user_roles ur ON ur.user_id = u.id JOIN roles r ON r.id = ur.role_id " +
        "WHERE u.status = 'active' AND r.code = 'super_admin' " +
        "AND (u.password_hash IS NULL OR u.password_salt IS NULL) LIMIT 2"
      ).all();
      if ((admins.results || []).length !== 1) return json({ error: "admin_activation_not_available" }, 409, corsOrigin);
      const admin = admins.results[0];
      const salt = randomBase64Url(16);
      const passwordHash = await derivePassword(newPassword, salt, env);
      const updated = await env.DB.prepare(
        "UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 0, auth_provider_id = NULL, updated_at = CURRENT_TIMESTAMP " +
        "WHERE id = ? AND (password_hash IS NULL OR password_salt IS NULL)"
      ).bind(passwordHash, salt, admin.id).run();
      if (!updated?.meta || updated.meta.changes !== 1) return json({ error: "admin_activation_not_available" }, 409, corsOrigin);

      const token = randomBase64Url(32);
      const tokenHash = await sha256(token);
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const ipHash = await sha256("tawfiq-media-auth-v1:" + ip);
      await env.DB.prepare(
        "INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, ip_hash, user_agent) " +
        "VALUES (?, ?, ?, datetime('now', '+30 days'), ?, ?)"
      ).bind(crypto.randomUUID(), admin.id, tokenHash, ipHash, cleanString(request.headers.get("User-Agent"), 300) || null).run();
      await env.DB.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) " +
        "VALUES (?, 'staff_account_activated', 'user', ?, ?)"
      ).bind(admin.id, admin.id, JSON.stringify({ method: "cloudflare_password" })).run();
      const roles = await getUserRoles(env.DB, admin.id);
      return json({
        authenticated: true,
        mustChangePassword: false,
        user: { id: admin.id, email: admin.email, display_name: admin.display_name, status: "active", roles }
      }, 200, corsOrigin, { "Set-Cookie": sessionCookie(token) });
    }

    if (url.pathname === "/api/auth/login" && request.method === "POST") {
      if (!trustedAuthRequest(request, corsOrigin)) return json({ error: "origin_not_allowed" }, 403, corsOrigin);
      const payload = await request.json().catch(() => null);
      const number = staffNumber(payload?.number ?? payload?.email);
      const email = cleanString(payload?.email, 254).toLowerCase();
      const password = typeof payload?.password === "string" ? payload.password : "";
      if ((!number && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) || !password || password.length > 128) {
        return json({ error: "invalid_credentials" }, 401, corsOrigin);
      }

      const identifierHash = await sha256(number || email);
      const ip = request.headers.get("CF-Connecting-IP") || "unknown";
      const ipHash = await sha256("tawfiq-media-auth-v1:" + ip);
      const attempts = await env.DB.prepare(
        "SELECT COUNT(*) AS total FROM auth_login_attempts " +
        "WHERE (ip_hash = ? OR identifier_hash = ?) AND created_at > datetime('now', '-15 minutes')"
      ).bind(ipHash, identifierHash).first();
      if ((attempts?.total || 0) >= 15) {
        return json({ error: "too_many_attempts" }, 429, corsOrigin, { "Retry-After": "900" });
      }

      const user = await env.DB.prepare(
        "SELECT id, email, display_name, status, password_hash, password_salt, must_change_password " +
        (number ? "FROM users WHERE id = (SELECT user_id FROM staff_numbers WHERE number = ?)" :
          "FROM users WHERE email = ? LIMIT 1")
      ).bind(number || email).first();
      const salt = user?.password_salt || "dGF3ZmlxLW1lZGlhLXVua25vd24tc2FsdA";
      const candidate = await derivePassword(password, salt, env, user?.password_hash);
      const valid = user && user.status === "active" && user.password_hash && safeEqual(candidate, user.password_hash);
      if (!valid) {
        await env.DB.prepare(
          "INSERT INTO auth_login_attempts (id, identifier_hash, ip_hash) VALUES (?, ?, ?)"
        ).bind(crypto.randomUUID(), identifierHash, ipHash).run();
        return json({ error: "invalid_credentials" }, 401, corsOrigin);
      }

      const token = randomBase64Url(32);
      const tokenHash = await sha256(token);
      const sessionId = crypto.randomUUID();
      const userAgent = cleanString(request.headers.get("User-Agent"), 300);
      await env.DB.prepare(
        "INSERT INTO auth_sessions (id, user_id, token_hash, expires_at, ip_hash, user_agent) " +
        "VALUES (?, ?, ?, datetime('now', '+30 days'), ?, ?)"
      ).bind(sessionId, user.id, tokenHash, ipHash, userAgent || null).run();
      await env.DB.prepare(
        "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) " +
        "VALUES (?, 'staff_login', 'user', ?, ?)"
      ).bind(user.id, user.id, JSON.stringify({ method: "password" })).run();
      const roles = await getUserRoles(env.DB, user.id);
      return json({
        authenticated: true,
        mustChangePassword: user.must_change_password === 1,
        user: { id: user.id, email: user.email, display_name: user.display_name, status: user.status, roles }
      }, 200, corsOrigin, { "Set-Cookie": sessionCookie(token) });
    }

    if (url.pathname === "/api/auth/logout" && request.method === "POST") {
      if (!trustedAuthRequest(request, corsOrigin)) return json({ error: "origin_not_allowed" }, 403, corsOrigin);
      const token = readSessionCookie(request);
      if (token) {
        const tokenHash = await sha256(token);
        await env.DB.prepare("DELETE FROM auth_sessions WHERE token_hash = ?").bind(tokenHash).run();
      }
      return json({ ok: true }, 200, corsOrigin, { "Set-Cookie": clearSessionCookie() });
    }

    if (url.pathname === "/api/auth/password" && request.method === "POST") {
      if (!trustedAuthRequest(request, corsOrigin)) return json({ error: "origin_not_allowed" }, 403, corsOrigin);
      let session;
      try { session = await verifySession(request, env); }
      catch { return json({ error: "authentication_unavailable" }, 503, corsOrigin); }
      if (!session) return json({ error: "unauthorized" }, 401, corsOrigin);
      const payload = await request.json().catch(() => null);
      const currentPassword = typeof payload?.currentPassword === "string" ? payload.currentPassword : "";
      const newPassword = typeof payload?.newPassword === "string" ? payload.newPassword : "";
      if (!validNewPassword(newPassword, session.roles.some(r => ["super_admin","publisher"].includes(r)) ? ADMIN_PASSWORD_MIN : 12)) return json({ error: "password_too_weak" }, 400, corsOrigin);
      const current = await env.DB.prepare(
        "SELECT password_hash, password_salt FROM users WHERE id = ? LIMIT 1"
      ).bind(session.user.id).first();
      if (!current?.password_hash || !safeEqual(await derivePassword(currentPassword, current.password_salt, env, current.password_hash), current.password_hash)) {
        return json({ error: "current_password_incorrect" }, 401, corsOrigin);
      }
      const salt = randomBase64Url(16);
      const passwordHash = await derivePassword(newPassword, salt, env);
      await env.DB.batch([
        env.DB.prepare(
          "UPDATE users SET password_hash = ?, password_salt = ?, must_change_password = 0, updated_at = CURRENT_TIMESTAMP WHERE id = ?"
        ).bind(passwordHash, salt, session.user.id),
        env.DB.prepare(
          "DELETE FROM auth_sessions WHERE user_id = ? AND token_hash <> ?"
        ).bind(session.user.id, session.tokenHash),
        env.DB.prepare(
          "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'staff_password_changed', 'user', ?, ?)"
        ).bind(session.user.id, session.user.id, JSON.stringify({ method: "password" }))
      ]);
      return json({ ok: true, mustChangePassword: false }, 200, corsOrigin);
    }

    if (url.pathname === "/api/auth/me" && request.method === "GET") {
      try {
        const session = await verifySession(request, env);
        if (!session) return json({ authenticated: false }, 401, corsOrigin);
        return json({
          authenticated: true,
          mustChangePassword: session.mustChangePassword,
          user: { ...session.user, roles: session.roles }
        }, 200, corsOrigin);
      } catch {
        return json({ error: "authentication_unavailable" }, 503, corsOrigin);
      }
    }


    if(url.pathname==="/api/admin/movie-part" && request.method==="POST"){
      const send=(data,status=200)=>json(data,status,corsOrigin);
      if(!corsOrigin || !request.headers.get("Content-Type")?.startsWith("multipart/form-data;"))return send({error:"origin_not_allowed"},403);
      const staff=await authenticateRoles(request,env,["publisher", "super_admin","admin"]);
      if(staff.error || staff.session.mustChangePassword)return send({error:staff.error||"password_change_required"},staff.status||403);
      try{return await moviePart(env,request,staff.user.id,send,postAsset)}
      catch{return send({error:"upload_failed"},503)}
    }
    if(url.pathname==="/api/admin/suggest" && request.method==="POST"){
      const send=(data,status=200)=>json(data,status,corsOrigin);
      if(!trustedAuthRequest(request,corsOrigin))return send({error:"origin_not_allowed"},403);
      const staff=await authenticateRoles(request,env,["publisher", "super_admin","admin","chief_editor"]);
      if(staff.error || staff.session.mustChangePassword)return send({error:staff.error||"password_change_required"},staff.status||403);
      return suggest(env,await request.json().catch(()=>null),send);
    }
    if (url.pathname === "/api/admin/post-photo" && request.method === "POST") {
      try { return await stagePhoto(request, env, corsOrigin, ctx); }
      catch { return json({error:"upload_failed"},500,corsOrigin); }
    }
    if (url.pathname === "/api/admin/quick-post" && request.method === "POST") {
      try { return await quickPublish(request, env, corsOrigin); }
      catch { return json({error:"post_failed"},500,corsOrigin); }
    }

    const adminArticlePath = url.pathname.match(/^\/api\/admin\/articles\/([^/]+)$/);
    const adminStatusPath = url.pathname.match(/^\/api\/admin\/articles\/([^/]+)\/status$/);
    const adminArticleId = adminArticlePath
      ? decodeURIComponent(adminArticlePath[1])
      : (adminStatusPath ? decodeURIComponent(adminStatusPath[1]) : null);
    const isArticleStatusPath = Boolean(adminStatusPath);
    const adminVideoPath = url.pathname.match(/^\/api\/admin\/videos\/([^/]+)$/);
    const adminMediaPath = url.pathname.match(/^\/api\/admin\/media\/([^/]+)$/);
    const adminTeamUserPath = url.pathname.match(/^\/api\/admin\/team\/users\/([^/]+)$/);
    const adminTeamRolesPath = url.pathname.match(/^\/api\/admin\/team\/users\/([^/]+)\/roles$/);
    const adminAuthorPath = url.pathname.match(/^\/api\/admin\/authors\/([^/]+)$/);
    const publicMediaPath = url.pathname.match(/^\/api\/media\/([^/]+)$/);

    if (publicMediaPath && request.method === "GET") {
      if(url.searchParams.get("size")==="small"){
        const row=await env.DB.prepare("SELECT jpeg FROM cover_previews WHERE media_id=?").bind(publicMediaPath[1]).first();
        if(row) return new Response(new Uint8Array(row.jpeg),{headers:{"Content-Type":"image/jpeg","Cache-Control":"public,max-age=604800","X-Content-Type-Options":"nosniff"}});
      }
      const media = await env.DB.prepare(
        "SELECT object_key, content_type FROM media WHERE id = ? LIMIT 1"
      ).bind(decodeURIComponent(publicMediaPath[1])).first();
      if (!media) return json({ error: "media_not_found" }, 404, corsOrigin);
      let object;
      try {
        object = await env.MEDIA_BUCKET.get(media.object_key, {
          range: request.headers.has("If-Range") ? undefined : request.headers
        });
      } catch (error) {
        if (error instanceof Error && error.message.endsWith("(10039)")) {
          const head = await env.MEDIA_BUCKET.head(media.object_key);
          if (!head) return json({ error: "media_file_not_found" }, 404, corsOrigin);
          return new Response("Range Not Satisfiable", {
            status: 416,
            headers: { "Content-Range": "bytes */" + head.size, "Accept-Ranges": "bytes" }
          });
        }
        throw error;
      }
      if (!object) return json({ error: "media_file_not_found" }, 404, corsOrigin);
      const headers = new Headers({
        "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800",
        "X-Content-Type-Options": "nosniff",
        "Content-Disposition": "inline",
        "Accept-Ranges": "bytes"
      });
      object.writeHttpMetadata(headers);
      if (object.httpEtag) headers.set("ETag", object.httpEtag);
      const range = object.range;
      if (range && typeof range.offset === "number" && typeof range.length === "number" &&
          range.length > 0 && range.length < object.size) {
        const end = range.offset + range.length - 1;
        headers.set("Content-Range", "bytes " + range.offset + "-" + end + "/" + object.size);
        return new Response(object.body, { status: 206, headers });
      }
      return new Response(object.body, { status: 200, headers });
    }

    if (url.pathname === "/api/admin/media" && request.method === "GET") {
      const staff = await authenticateRoles(request, env, ["publisher", "super_admin", "admin", "media_manager", "chief_editor"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const result = await env.DB.prepare(
        "SELECT id, original_name, content_type, size_bytes, alt_ar, alt_fr, uploaded_by, created_at FROM media ORDER BY created_at DESC LIMIT 200"
      ).all();
      return json({
        media: (result.results || []).map((item) => ({ ...item, url: "/api/media/" + item.id }))
      }, 200, corsOrigin);
    }

    if (url.pathname === "/api/admin/media" && request.method === "POST") {
      const staff = await authenticateRoles(request, env, ["publisher", "super_admin", "admin", "media_manager"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const form = await request.formData().catch(() => null);
      const file = form && form.get("file");
      if (!file || typeof file.arrayBuffer !== "function") {
        return json({ error: "media_file_required" }, 400, corsOrigin);
      }
      const extension = safeFileExtension(file.type);
      if (!extension) return json({ error: "unsupported_media_type" }, 415, corsOrigin);
      if (file.size <= 0 || file.size > 12 * 1024 * 1024) {
        return json({ error: "media_file_too_large" }, 413, corsOrigin);
      }
      const id = crypto.randomUUID();
      const objectKey = "editorial/" + id + "." + extension;
      const originalName = cleanString(file.name || ("image." + extension), 180);
      const altAr = cleanString(form.get("altAr"), 240) || null;
      const altFr = cleanString(form.get("altFr"), 240) || null;
      const fileBytes = new Uint8Array(await file.arrayBuffer());
      if (!hasValidImageSignature(file.type, fileBytes)) {
        return json({ error: "invalid_image_content" }, 415, corsOrigin);
      }
      try {
        await env.MEDIA_BUCKET.put(objectKey, fileBytes, {
          httpMetadata: { contentType: file.type }
        });
        await env.DB.batch([
          env.DB.prepare(
            "INSERT INTO media (id, object_key, original_name, content_type, size_bytes, alt_ar, alt_fr, uploaded_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?)"
          ).bind(id, objectKey, originalName, file.type, file.size, altAr, altFr, staff.user.id),
          env.DB.prepare(
            "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'media_uploaded', 'media', ?, ?)"
          ).bind(staff.user.id, id, JSON.stringify({ originalName, sizeBytes: file.size }))
        ]);
      } catch {
        await env.MEDIA_BUCKET.delete(objectKey).catch(() => {});
        return json({ error: "media_upload_failed" }, 500, corsOrigin);
      }
      return json({
        ok: true,
        media: { id, original_name: originalName, content_type: file.type, size_bytes: file.size, alt_ar: altAr, alt_fr: altFr, url: "/api/media/" + id }
      }, 201, corsOrigin);
    }

    if (adminMediaPath && request.method === "DELETE") {
      const staff = await authenticateRoles(request, env, ["super_admin", "admin", "media_manager"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const id = decodeURIComponent(adminMediaPath[1]);
      const media = await env.DB.prepare("SELECT id, object_key, original_name FROM media WHERE id = ? LIMIT 1").bind(id).first();
      if (!media) return json({ error: "media_not_found" }, 404, corsOrigin);
      const usage = await env.DB.prepare(
        "SELECT (SELECT COUNT(*) FROM articles WHERE cover_media_id = ?) AS article_usage, (SELECT COUNT(*) FROM authors WHERE avatar_media_id = ?) AS author_usage, " +
        "(SELECT COUNT(*) FROM videos WHERE external_url = ?) AS video_usage, " +
        "(SELECT COUNT(*) FROM article_photos WHERE media_id=?) AS album_usage, (SELECT COUNT(*) FROM ads WHERE media_id=?) AS ad_usage"
      ).bind(id, id, "/api/media/" + id,id,id).first();
      if (usage?.ad_usage || usage?.album_usage || usage?.video_usage || (usage?.article_usage || 0) > 0 || (usage?.author_usage || 0) > 0) {
        return json({ error: "media_in_use" }, 409, corsOrigin);
      }
      try {
        await env.MEDIA_BUCKET.delete(media.object_key);
        await env.DB.batch([
          env.DB.prepare("DELETE FROM media WHERE id = ?").bind(id),
          env.DB.prepare(
            "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'media_deleted', 'media', ?, ?)"
          ).bind(staff.user.id, id, JSON.stringify({ originalName: media.original_name }))
        ]);
      } catch {
        return json({ error: "media_delete_failed" }, 500, corsOrigin);
      }
      return json({ ok: true, id }, 200, corsOrigin);
    }

    if (url.pathname === "/api/admin/videos" && request.method === "GET") {
      const staff = await authenticateRoles(request, env, ["publisher", "super_admin", "admin", "chief_editor", "editor", "journalist"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const [videos, articles] = await Promise.all([
        env.DB.prepare(
          "SELECT v.id, v.article_id, v.provider, v.external_url, v.external_id, v.title, v.sort_order, v.created_at, COALESCE(ar.title, fr.title, a.slug) AS article_title, a.slug AS article_slug " +
          "FROM videos v JOIN articles a ON a.id = v.article_id " +
          "LEFT JOIN article_translations ar ON ar.article_id = a.id AND ar.language = 'ar' " +
          "LEFT JOIN article_translations fr ON fr.article_id = a.id AND fr.language = 'fr' " +
          "ORDER BY v.sort_order, v.created_at DESC LIMIT 200"
        ).all(),
        env.DB.prepare(
          "SELECT a.id, a.slug, a.status, COALESCE(ar.title, fr.title, a.slug) AS title " +
          "FROM articles a LEFT JOIN article_translations ar ON ar.article_id = a.id AND ar.language='ar' " +
          "LEFT JOIN article_translations fr ON fr.article_id = a.id AND fr.language='fr' " +
          "ORDER BY a.created_at DESC LIMIT 200"
        ).all()
      ]);
      return json({ videos: videos.results || [], articles: articles.results || [] }, 200, corsOrigin);
    }

    if (url.pathname === "/api/admin/videos" && request.method === "POST") {
      const staff = await authenticateRoles(request, env, ["publisher", "super_admin", "admin", "chief_editor", "editor", "journalist"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const payload = await request.json().catch(() => null);
      const articleId = cleanString(payload?.articleId, 80);
      const externalUrl = cleanString(payload?.externalUrl, 1000);
      const title = cleanString(payload?.title, 240) || null;
      const article = await env.DB.prepare("SELECT id FROM articles WHERE id = ? LIMIT 1").bind(articleId).first();
      if (!article) return json({ error: "video_article_required" }, 400, corsOrigin);
      const parsed = videoProviderFromUrl(externalUrl);
      if (!parsed) return json({ error: "invalid_video_url" }, 400, corsOrigin);
      const id = crypto.randomUUID();
      await env.DB.batch([
        env.DB.prepare(
          "INSERT INTO videos (id, article_id, provider, external_url, external_id, title) VALUES (?, ?, ?, ?, ?, ?)"
        ).bind(id, articleId, parsed.provider, externalUrl, parsed.externalId, title),
        env.DB.prepare(
          "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'video_created', 'video', ?, ?)"
        ).bind(staff.user.id, id, JSON.stringify({ articleId, provider: parsed.provider }))
      ]);
      return json({ ok: true, id, provider: parsed.provider }, 201, corsOrigin);
    }

    if (adminVideoPath && request.method === "PATCH") {
      const staff = await authenticateRoles(request, env, ["publisher", "super_admin", "admin", "chief_editor", "editor", "journalist"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const id = decodeURIComponent(adminVideoPath[1]);
      const current = await env.DB.prepare("SELECT id,external_url,provider,external_id FROM videos WHERE id = ? LIMIT 1").bind(id).first();
      if (!current) return json({ error: "video_not_found" }, 404, corsOrigin);
      const payload = await request.json().catch(() => null);
      const articleId = cleanString(payload?.articleId, 80);
      const externalUrl = cleanString(payload?.externalUrl, 1000);
      const title = cleanString(payload?.title, 240) || null;
      const article = await env.DB.prepare("SELECT id FROM articles WHERE id = ? LIMIT 1").bind(articleId).first();
      if (!article) return json({ error: "video_article_required" }, 400, corsOrigin);
      const parsed = externalUrl.startsWith("/api/media/") && externalUrl === current.external_url
        ? { provider: current.provider, externalId: current.external_id }
        : videoProviderFromUrl(externalUrl);
      if (!parsed) return json({ error: "invalid_video_url" }, 400, corsOrigin);
      await env.DB.batch([
        env.DB.prepare("UPDATE videos SET article_id=?, provider=?, external_url=?, external_id=?, title=? WHERE id=?")
          .bind(articleId, parsed.provider, externalUrl, parsed.externalId, title, id),
        env.DB.prepare(
          "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'video_updated', 'video', ?, ?)"
        ).bind(staff.user.id, id, JSON.stringify({ articleId, provider: parsed.provider }))
      ]);
      return json({ ok: true, id, provider: parsed.provider }, 200, corsOrigin);
    }

    if (adminVideoPath && request.method === "DELETE") {
      const staff = await authenticateRoles(request, env, ["super_admin", "admin", "chief_editor"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const id = decodeURIComponent(adminVideoPath[1]);
      const current = await env.DB.prepare("SELECT id, title FROM videos WHERE id = ? LIMIT 1").bind(id).first();
      if (!current) return json({ error: "video_not_found" }, 404, corsOrigin);
      await env.DB.batch([
        env.DB.prepare("DELETE FROM videos WHERE id = ?").bind(id),
        env.DB.prepare(
          "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'video_deleted', 'video', ?, ?)"
        ).bind(staff.user.id, id, JSON.stringify({ title: current.title }))
      ]);
      return json({ ok: true, id }, 200, corsOrigin);
    }


    if (url.pathname === "/api/admin/authors" && request.method === "GET") {
      const staff = await authenticateRoles(request, env, ["super_admin", "admin", "chief_editor"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const result = await env.DB.prepare(
        "SELECT id, display_name, position_ar, position_fr, bio, avatar_media_id, is_active, sort_order, created_at FROM authors ORDER BY sort_order, created_at, display_name COLLATE NOCASE"
      ).all();
      return json({ authors: result.results || [] }, 200, corsOrigin);
    }

    if (url.pathname === "/api/admin/authors" && request.method === "POST") {
      const staff = await authenticateRoles(request, env, ["super_admin", "admin", "chief_editor"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const payload = await request.json().catch(() => null);
      const displayName = cleanString(payload?.displayName, 180);
      const positionAr = cleanString(payload?.positionAr, 180);
      const positionFr = cleanString(payload?.positionFr, 180);
      const bio = cleanString(payload?.bio, 1000);
      const avatarMediaId = cleanString(payload?.avatarMediaId, 80) || null;
      const sortOrderRaw = Number.parseInt(payload?.sortOrder ?? "1000", 10);
      const sortOrder = Number.isFinite(sortOrderRaw) ? Math.min(Math.max(sortOrderRaw, 0), 9999) : 1000;
      const isActive = payload?.isActive === false ? 0 : 1;
      if (!displayName) return json({ error: "author_name_required" }, 400, corsOrigin);
      if (avatarMediaId) {
        const media = await env.DB.prepare("SELECT id FROM media WHERE id = ? LIMIT 1").bind(avatarMediaId).first();
        if (!media) return json({ error: "author_avatar_not_found" }, 400, corsOrigin);
      }
      const id = crypto.randomUUID();
      try {
        await env.DB.batch([
          env.DB.prepare("INSERT INTO authors (id, display_name, position_ar, position_fr, bio, avatar_media_id, is_active, sort_order) VALUES (?, ?, ?, ?, ?, ?, ?, ?)")
            .bind(id, displayName, positionAr || null, positionFr || null, bio || null, avatarMediaId, isActive, sortOrder),
          env.DB.prepare("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'author_created', 'author', ?, ?)")
            .bind(staff.user.id, id, JSON.stringify({ displayName, isActive, sortOrder }))
        ]);
      } catch {
        return json({ error: "author_create_failed" }, 500, corsOrigin);
      }
      return json({ ok: true, id }, 201, corsOrigin);
    }

    if (adminAuthorPath && request.method === "PATCH") {
      const staff = await authenticateRoles(request, env, ["super_admin", "admin", "chief_editor"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const id = decodeURIComponent(adminAuthorPath[1]);
      const current = await env.DB.prepare("SELECT id FROM authors WHERE id = ? LIMIT 1").bind(id).first();
      if (!current) return json({ error: "author_not_found" }, 404, corsOrigin);
      const payload = await request.json().catch(() => null);
      const displayName = cleanString(payload?.displayName, 180);
      const positionAr = cleanString(payload?.positionAr, 180);
      const positionFr = cleanString(payload?.positionFr, 180);
      const bio = cleanString(payload?.bio, 1000);
      const avatarMediaId = cleanString(payload?.avatarMediaId, 80) || null;
      const sortOrderRaw = Number.parseInt(payload?.sortOrder ?? "1000", 10);
      const sortOrder = Number.isFinite(sortOrderRaw) ? Math.min(Math.max(sortOrderRaw, 0), 9999) : 1000;
      const isActive = payload?.isActive === false ? 0 : 1;
      if (!displayName) return json({ error: "author_name_required" }, 400, corsOrigin);
      if (avatarMediaId) {
        const media = await env.DB.prepare("SELECT id FROM media WHERE id = ? LIMIT 1").bind(avatarMediaId).first();
        if (!media) return json({ error: "author_avatar_not_found" }, 400, corsOrigin);
      }
      try {
        await env.DB.batch([
          env.DB.prepare("UPDATE authors SET display_name=?, position_ar=?, position_fr=?, bio=?, avatar_media_id=?, is_active=?, sort_order=? WHERE id=?")
            .bind(displayName, positionAr || null, positionFr || null, bio || null, avatarMediaId, isActive, sortOrder, id),
          env.DB.prepare("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'author_updated', 'author', ?, ?)")
            .bind(staff.user.id, id, JSON.stringify({ displayName, isActive, sortOrder }))
        ]);
      } catch {
        return json({ error: "author_update_failed" }, 500, corsOrigin);
      }
      return json({ ok: true, id }, 200, corsOrigin);
    }


    if (url.pathname === "/api/admin/team/users" && request.method === "POST") {
      const staff = await authenticateRoles(request, env, ["super_admin"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const payload = await request.json().catch(() => null);
      if (!trustedAuthRequest(request, corsOrigin)) return json({ error: "origin_not_allowed" }, 403, corsOrigin);
      if (payload && Object.hasOwn(payload, "number")) {
        const number = staffNumber(payload.number);
        if (!number) return json({ error: "invalid_number" }, 400, corsOrigin);
        if (!validNewPassword(payload.password, ADMIN_PASSWORD_MIN) || !payload.password.trim()) {
          return json({ error: "password_too_weak" }, 400, corsOrigin);
        }
        const existing = () => env.DB.prepare("SELECT user_id FROM staff_numbers WHERE number=?").bind(number).first();
        if (await existing()) return json({ error: "number_taken" }, 409, corsOrigin);
        const role = await env.DB.prepare("SELECT id FROM roles WHERE code='publisher'").first();
        if (!role) return json({ error: "invalid_role" }, 503, corsOrigin);
        const id = crypto.randomUUID();
        const displayName = "ناشر · " + number.slice(-4);
        const salt = randomBase64Url(16);
        const hash = await derivePassword(payload.password, salt, env);
        try {
          await env.DB.batch([
            env.DB.prepare("INSERT INTO users (id, display_name, status, password_hash, password_salt, must_change_password) VALUES (?, ?, 'active', ?, ?, 0)")
              .bind(id, displayName, hash, salt),
            env.DB.prepare("INSERT INTO staff_numbers (number, user_id) VALUES (?, ?)").bind(number, id),
            env.DB.prepare("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)").bind(id, role.id),
            env.DB.prepare("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'team_user_created', 'user', ?, ?)")
              .bind(staff.user.id, id, JSON.stringify({ roleCode: "publisher" }))
          ]);
        } catch {
          if (await existing()) return json({ error: "number_taken" }, 409, corsOrigin);
          return json({ error: "team_user_create_failed" }, 500, corsOrigin);
        }
        return json({ ok: true, user: { id, number, display_name: displayName, roles: ["publisher"] } }, 201, corsOrigin);
      }
      const email = cleanString(payload?.email, 254).toLowerCase();
      const displayName = cleanString(payload?.displayName, 120);
      const roleCode = cleanString(payload?.roleCode, 40);
      const temporaryPassword = typeof payload?.temporaryPassword === "string" ? payload.temporaryPassword : "";
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !displayName) {
        return json({ error: "invalid_team_user" }, 400, corsOrigin);
      }
      if (!["admin", "chief_editor", "editor", "journalist", "media_manager"].includes(roleCode)) {
        return json({ error: "invalid_role" }, 400, corsOrigin);
      }
      if (!validNewPassword(temporaryPassword)) return json({ error: "password_too_weak" }, 400, corsOrigin);
      const existing = await env.DB.prepare("SELECT id FROM users WHERE email = ? LIMIT 1").bind(email).first();
      if (existing) return json({ error: "email_already_registered" }, 409, corsOrigin);
      const role = await env.DB.prepare("SELECT id FROM roles WHERE code = ? LIMIT 1").bind(roleCode).first();
      if (!role) return json({ error: "invalid_role" }, 404, corsOrigin);
      const id = crypto.randomUUID();
      const salt = randomBase64Url(16);
      const passwordHash = await derivePassword(temporaryPassword, salt, env);
      try {
        await env.DB.batch([
          env.DB.prepare("INSERT INTO users (id, email, display_name, status, password_hash, password_salt, must_change_password) VALUES (?, ?, ?, 'active', ?, ?, 1)")
            .bind(id, email, displayName, passwordHash, salt),
          env.DB.prepare("INSERT INTO user_roles (user_id, role_id) VALUES (?, ?)").bind(id, role.id),
          env.DB.prepare("INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'team_user_created', 'user', ?, ?)")
            .bind(staff.user.id, id, JSON.stringify({ email, roleCode }))
        ]);
      } catch {
        return json({ error: "team_user_create_failed" }, 500, corsOrigin);
      }
      return json({
        ok: true,
        user: { id, email, display_name: displayName, status: "active", roles: [roleCode], mustChangePassword: true }
      }, 201, corsOrigin);
    }

    if (url.pathname === "/api/admin/team" && request.method === "GET") {
      const staff = await authenticateRoles(request, env, ["super_admin"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const [users, roles] = await Promise.all([
        env.DB.prepare(
          "SELECT u.id, u.email, u.display_name, u.status, u.created_at, (SELECT number FROM staff_numbers WHERE user_id=u.id) AS number, GROUP_CONCAT(r.code, ',') AS role_codes " +
          "FROM users u LEFT JOIN user_roles ur ON ur.user_id=u.id LEFT JOIN roles r ON r.id=ur.role_id " +
          "GROUP BY u.id ORDER BY u.created_at DESC"
        ).all(),
        env.DB.prepare("SELECT code, name FROM roles ORDER BY id").all()
      ]);
      return json({ users: users.results || [], roles: roles.results || [] }, 200, corsOrigin);
    }

    if (adminTeamUserPath && request.method === "PATCH") {
      const staff = await authenticateRoles(request, env, ["super_admin"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const id = decodeURIComponent(adminTeamUserPath[1]);
      if (id === staff.user.id) return json({ error: "cannot_change_own_status" }, 403, corsOrigin);
      const payload = await request.json().catch(() => null);
      const status = payload?.status;
      if (!["active", "suspended"].includes(status)) return json({ error: "invalid_user_status" }, 400, corsOrigin);
      const member = await env.DB.prepare("SELECT id FROM users WHERE id = ? LIMIT 1").bind(id).first();
      if (!member) return json({ error: "team_member_not_found" }, 404, corsOrigin);
      await env.DB.batch([
        ...(status === "suspended" ? [env.DB.prepare("DELETE FROM auth_sessions WHERE user_id=?").bind(id)] : []),
        env.DB.prepare("UPDATE users SET status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?").bind(status, id),
        env.DB.prepare(
          "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'team_member_status_changed', 'user', ?, ?)"
        ).bind(staff.user.id, id, JSON.stringify({ status }))
      ]);
      return json({ ok: true, id, status }, 200, corsOrigin);
    }

    if (adminTeamRolesPath && request.method === "POST") {
      const staff = await authenticateRoles(request, env, ["super_admin"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const id = decodeURIComponent(adminTeamRolesPath[1]);
      const payload = await request.json().catch(() => null);
      const roleCode = cleanString(payload?.roleCode, 40);
      const enabled = payload?.enabled === true;
      if (!roleCode) return json({ error: "invalid_role" }, 400, corsOrigin);
      if (roleCode === "publisher" || await env.DB.prepare("SELECT 1 FROM staff_numbers WHERE user_id=?").bind(id).first()) {
        return json({ error: "fixed_publisher_role" }, 403, corsOrigin);
      }
      if (id === staff.user.id && roleCode === "super_admin" && !enabled) {
        return json({ error: "cannot_remove_own_super_admin" }, 403, corsOrigin);
      }
      const role = await env.DB.prepare("SELECT id FROM roles WHERE code = ? LIMIT 1").bind(roleCode).first();
      const member = await env.DB.prepare("SELECT id FROM users WHERE id = ? LIMIT 1").bind(id).first();
      if (!role || !member) return json({ error: "invalid_role_or_user" }, 404, corsOrigin);
      if (!enabled && roleCode === "super_admin") {
        const count = await env.DB.prepare(
          "SELECT COUNT(*) AS total FROM users u JOIN user_roles ur ON ur.user_id=u.id JOIN roles r ON r.id=ur.role_id WHERE u.status='active' AND r.code='super_admin'"
        ).first();
        if ((count?.total || 0) <= 1) return json({ error: "last_super_admin" }, 409, corsOrigin);
      }
      await env.DB.batch([
        enabled
          ? env.DB.prepare("INSERT OR IGNORE INTO user_roles (user_id, role_id) VALUES (?, ?)").bind(id, role.id)
          : env.DB.prepare("DELETE FROM user_roles WHERE user_id = ? AND role_id = ?").bind(id, role.id),
        env.DB.prepare(
          "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'team_member_role_changed', 'user', ?, ?)"
        ).bind(staff.user.id, id, JSON.stringify({ roleCode, enabled }))
      ]);
      return json({ ok: true, id, roleCode, enabled }, 200, corsOrigin);
    }

    if(url.pathname==="/api/admin/versions" && request.method==="GET"){
      const staff=await authenticateStaff(request,env);
      if(staff.error)return json({error:staff.error},staff.status,corsOrigin);
      const article=url.searchParams.get("article");
      const version=url.searchParams.get("version");
      if(version){
        const row=await env.DB.prepare("SELECT document FROM editorial_snapshots WHERE article_id=? AND id=?").bind(article,version).first();
        return row?json({document:JSON.parse(row.document)},200,corsOrigin):json({error:"missing"},404,corsOrigin);
      }
      const rows=await env.DB.prepare("SELECT s.id,s.saved_at,u.display_name,json_extract(s.document,'$.titleAr') title FROM editorial_snapshots s LEFT JOIN users u ON s.editor=u.id WHERE s.article_id=? ORDER BY s.id DESC LIMIT 20").bind(article).all();
      return json({versions:rows.results},200,corsOrigin);
    }
    if(url.pathname==="/api/admin/trash" && ["GET","POST"].includes(request.method)){
      const staff=await authenticateRoles(request,env,["super_admin"]);
      if(staff.error)return json({error:staff.error},staff.status,corsOrigin);
      if(request.method==="GET"){
        const rows=await env.DB.prepare("SELECT x.article_id id,t.title,x.removed_at FROM article_trash x LEFT JOIN article_translations t ON t.article_id=x.article_id AND t.language='ar' ORDER BY removed_at DESC LIMIT 100").all();
        return json({items:rows.results},200,corsOrigin);
      }
      if(!trustedAuthRequest(request,corsOrigin))return json({error:"origin_not_allowed"},403,corsOrigin);
      const id=cleanString((await request.json().catch(()=>null))?.id,80);
      await env.DB.batch([
        env.DB.prepare("UPDATE articles SET status='draft',updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=? AND id IN (SELECT article_id FROM article_trash)").bind(staff.user.id,id),
        env.DB.prepare("INSERT INTO audit_logs(actor_user_id,action,entity_type,entity_id) SELECT ?,'article_restored','article',article_id FROM article_trash WHERE article_id=?").bind(staff.user.id,id),
        env.DB.prepare("DELETE FROM article_trash WHERE article_id=?").bind(id)
      ]);
      return json({ok:true},200,corsOrigin);
    }
    if (adminArticleId && request.method === "DELETE" && !isArticleStatusPath) {
      const staff = await authenticateRoles(request, env, ["publisher", "super_admin"]);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const id = adminArticleId;
      const article = await env.DB.prepare(
        "SELECT id, slug, COALESCE((SELECT title FROM article_translations WHERE article_id=articles.id AND language='ar' LIMIT 1), slug) AS title FROM articles WHERE id=? LIMIT 1"
      ).bind(id).first();
      if (!article) return json({ error: "article_not_found" }, 404, corsOrigin);
      try {
        await env.DB.batch([
          env.DB.prepare(
            "INSERT INTO audit_logs (actor_user_id, action, entity_type, entity_id, details_json) VALUES (?, 'article_trashed', 'article', ?, ?)"
          ).bind(staff.user.id, id, JSON.stringify({ slug: article.slug, title: article.title })),
          env.DB.prepare("INSERT OR IGNORE INTO article_trash(article_id) VALUES(?)").bind(id),
          env.DB.prepare("UPDATE articles SET status='archived',updated_at=CURRENT_TIMESTAMP,updated_by=? WHERE id=?").bind(staff.user.id,id)
        ]);
      } catch {
        return json({ error: "article_delete_failed" }, 500, corsOrigin);
      }
      return json({ ok: true, id, title: article.title }, 200, corsOrigin);
    }

    if (url.pathname === "/api/public/team" && request.method === "GET") {
      const language = url.searchParams.get("language") === "fr" ? "fr" : "ar";
      const result = await env.DB.prepare(
        "SELECT id, display_name, bio, position_ar, position_fr, avatar_media_id FROM authors WHERE is_active = 1 ORDER BY sort_order, created_at, display_name COLLATE NOCASE"
      ).all();
      const members = (result.results || []).map((member) => ({
        id: member.id,
        display_name: member.display_name,
        position: language === "fr" ? (member.position_fr || member.position_ar || "") : (member.position_ar || ""),
        bio: member.bio || "",
        avatar_url: member.avatar_media_id
          ? new URL("/api/media/" + encodeURIComponent(member.avatar_media_id), request.url).toString()
          : null
      }));
      return json({ members }, 200, corsOrigin);
    }

    if (url.pathname === "/api/public/videos" && request.method === "GET") {
      const language = url.searchParams.get("language") === "fr" ? "fr" : "ar";
      const result = await env.DB.prepare(
        "SELECT v.id, v.provider, v.external_url, v.external_id, v.title, v.created_at, a.slug AS article_slug, a.cover_media_id, " +
        "COALESCE(selected.title, fallback.title) AS article_title " +
        "FROM videos v JOIN articles a ON a.id=v.article_id AND a.status='published' " +
        "LEFT JOIN article_translations selected ON selected.article_id=a.id AND selected.language=? " +
        "LEFT JOIN article_translations fallback ON fallback.article_id=a.id AND fallback.language='ar' " +
        "ORDER BY v.sort_order, v.created_at DESC LIMIT 50"
      ).bind(language).all();
      const videos = (result.results || []).map((video) => {
        const isLocal = String(video.external_url || "").startsWith("/api/media/");
        return {
          ...video,
          article_title:video.article_title?.replace(/^#/, ""),
          cover_image_url: video.cover_media_id?new URL("/api/media/"+encodeURIComponent(video.cover_media_id),request.url).toString():null,
          is_local: isLocal,
          video_url: isLocal ? new URL(video.external_url, request.url).toString() : null
        };
      });
      return json({ videos }, 200, corsOrigin);
    }




    // Sitemap includes published articles only, with bounded pages for larger archives.
    if (url.pathname === "/api/public/sitemap" && request.method === "GET") {
      const page = Number(url.searchParams.get("page") || "0");
      if (!Number.isSafeInteger(page) || page < 0 || page > 100000) return json({error:"invalid_page"},400,corsOrigin);
      const where = " WHERE a.status='published' AND EXISTS (SELECT 1 FROM article_translations t WHERE t.article_id=a.id AND t.language IN ('ar','fr'))";
      if (page === 0) {
        const row = await env.DB.prepare("SELECT COUNT(*) AS total FROM articles a"+where).first();
        return json({total:row?.total||0,pageSize:1000},200,corsOrigin);
      }
      const rows = await env.DB.prepare("SELECT a.slug,a.updated_at,a.published_at FROM articles a"+where+" ORDER BY a.id LIMIT 1000 OFFSET ?").bind((page-1)*1000).all();
      return json({articles:rows.results||[]},200,corsOrigin);
    }

    // Counts are queried directly instead of using a truncated editorial list.
    if (url.pathname === "/api/admin/editorial/overview" && request.method === "GET") {
      const staff = await authenticateStaff(request,env);
      if (staff.error) return json({error:staff.error},staff.status,corsOrigin);
      const usage=await env.DB.prepare("SELECT COALESCE((SELECT SUM(size_bytes) FROM media),0)+COALESCE((SELECT SUM(size_bytes) FROM pending_photos),0)+COALESCE((SELECT SUM(size) FROM movie_uploads),0) AS bytes").first();
      const row = await env.DB.prepare("SELECT COUNT(*) AS total, COALESCE(SUM(status='published'),0) AS published, COALESCE(SUM(status='draft'),0) AS drafts, COALESCE(SUM(status='in_review'),0) AS review FROM articles WHERE id NOT IN (SELECT article_id FROM article_trash)").first();
      return json({counts:{...row,bytes:usage.bytes}},200,corsOrigin);
    }
    if (url.pathname === "/api/admin/editorial/audit" && request.method === "GET") {
      const staff = await authenticateRoles(request,env,["super_admin"]);
      if (staff.error) return json({error:staff.error},staff.status,corsOrigin);
      // Do not return user identities, IPs, arbitrary details_json or secrets.
      const logs = await env.DB.prepare("SELECT action,entity_type,created_at FROM audit_logs ORDER BY created_at DESC LIMIT 50").all();
      return json({logs:logs.results||[]},200,corsOrigin);
    }

    // Public archive filtering: parameterized, published-only and independent of pagination.
    const publicArticlePath = url.pathname.match(/^\/api\/public\/articles(?:\/([^/]+))?$/);
    if (publicArticlePath && request.method === "GET") {
      const language = url.searchParams.get("language") === "fr" ? "fr" : "ar";
      const slug = publicArticlePath[1] ? decodeURIComponent(publicArticlePath[1]) : null;
      const categorySlug = url.searchParams.get("category");
      if (slug) {
        const article = await env.DB.prepare(
          "SELECT a.id,a.slug,a.is_breaking,a.is_featured,a.published_at,a.updated_at,a.cover_media_id,au.display_name AS author_name," +
          "COALESCE(CASE WHEN ?='fr' THEN m.alt_fr ELSE m.alt_ar END,m.alt_ar,m.alt_fr) AS cover_alt," +
          "COALESCE(selected.seo_title,fallback.seo_title) AS seo_title,COALESCE(selected.seo_description,fallback.seo_description) AS seo_description," +
          "c.slug AS category_slug,c.name_ar AS category_ar,c.name_fr AS category_fr," +
          "COALESCE(selected.title,fallback.title) AS title," +
          "COALESCE(selected.excerpt,fallback.excerpt) AS excerpt," +
          "COALESCE(selected.body,fallback.body) AS body," +
          "COALESCE(selected.language,fallback.language) AS content_language " +
          "FROM articles a LEFT JOIN categories c ON c.id=a.category_id LEFT JOIN authors au ON au.id=a.author_id LEFT JOIN media m ON m.id=a.cover_media_id " +
          "LEFT JOIN article_translations selected ON selected.article_id=a.id AND selected.language=? " +
          "LEFT JOIN article_translations fallback ON fallback.article_id=a.id AND fallback.language='ar' " +
          "WHERE a.status='published' AND a.slug=? " +
          "AND (selected.article_id IS NOT NULL OR fallback.article_id IS NOT NULL) LIMIT 1"
        ).bind(language,language,slug).first();
        if (!article) return json({error:"article_not_found"},404,corsOrigin);
        const coverImageUrl = article.cover_media_id
          ? new URL("/api/media/" + encodeURIComponent(article.cover_media_id), request.url).toString()
          : null;
        const videoResult = await env.DB.prepare(
          "SELECT id, provider, external_url, external_id, title, created_at FROM videos WHERE article_id=? ORDER BY sort_order, created_at"
        ).bind(article.id).all();
        const videos = (videoResult.results || []).map((video) => {
          const isLocal = String(video.external_url || "").startsWith("/api/media/");
          return {
            ...video,
            is_local: isLocal,
            video_url: isLocal ? new URL(video.external_url, request.url).toString() : null
          };
        });
        const photos = await env.DB.prepare("SELECT media_id FROM article_photos WHERE article_id=? ORDER BY position").bind(article.id).all();
        const gallery = photos.results.map(row => new URL("/api/media/" + row.media_id, request.url).toString());
        return json({article:{...displayPost(article),cover_image_url:coverImageUrl,videos,gallery}},200,corsOrigin);
      }
      const rawLimit=Number.parseInt(url.searchParams.get("limit")||"12",10);
      const limit=Number.isFinite(rawLimit)?Math.min(Math.max(rawLimit,1),50):12;
      const rawOffset=Number.parseInt(url.searchParams.get("offset")||"0",10);
      const offset=Number.isFinite(rawOffset)?Math.min(Math.max(rawOffset,0),1000000):0;
      const filters=[];
      const bindings=[language];
      if(categorySlug){filters.push("c.slug = ?");bindings.push(categorySlug)}
      const from=url.searchParams.get("from"),to=url.searchParams.get("to");
      if(from && !/^\d{4}-\d{2}-\d{2}$/.test(from) || to && !/^\d{4}-\d{2}-\d{2}$/.test(to))return json({error:"invalid_date"},400,corsOrigin);
      if(from){filters.push("date(a.published_at)>=?");bindings.push(from)}
      if(to){filters.push("date(a.published_at)<=?");bindings.push(to)}
      const type=url.searchParams.get("type");
      if(type==="video")filters.push("EXISTS (SELECT 1 FROM videos v WHERE v.article_id=a.id)");
      if(type==="article")filters.push("NOT EXISTS (SELECT 1 FROM videos v WHERE v.article_id=a.id)");
      const q=String(url.searchParams.get("q")||"").trim().slice(0,150);
      const accents={"أ":"ا","إ":"ا","آ":"ا","ٱ":"ا","ى":"ي","ؤ":"و","ئ":"ي","ـ":"","َ":"","ً":"","ُ":"","ٌ":"","ِ":"","ٍ":"","ْ":"","ّ":"","ٰ":"","é":"e","è":"e","ê":"e","ë":"e","à":"a","â":"a","î":"i","ï":"i","ô":"o","ù":"u","û":"u","ü":"u","ç":"c","œ":"oe"};
      const normalize=value=>Array.from(value.normalize("NFC").toLowerCase(),char=>accents[char]??char).join("");
      let searchCte="";
      if(q){
        // D1 caps expression depth at 100. Materialized stages avoid nested
        // normalization exceeding that limit and reuse the normalized text for every term.
        const replacements=Object.entries(accents).flatMap(([a,b])=>a.toUpperCase()!==a?[[a,b],[a.toUpperCase(),b]]:[[a,b]]);
        const stages=["search_stage_0 AS MATERIALIZED (SELECT t.article_id,lower(COALESCE(t.title,'') || ' ' || COALESCE(t.excerpt,'') || ' ' || COALESCE(t.body,'')) AS normalized FROM article_translations t JOIN articles p ON p.id=t.article_id AND p.status='published')"];
        let source="search_stage_0";
        for(let i=0;i<replacements.length;i+=8){
          let expr="normalized";
          for(const [a,b] of replacements.slice(i,i+8))expr="replace("+expr+",'"+a+"','"+b+"')";
          const next="search_stage_"+(i/8+1);
          stages.push(next+" AS MATERIALIZED (SELECT article_id,"+expr+" AS normalized FROM "+source+")");
          source=next;
        }
        searchCte="WITH "+stages.join(",")+" ";
        for(const term of normalize(q).split(/\s+/).filter(Boolean).slice(0,8)){
          filters.push("EXISTS (SELECT 1 FROM "+source+" t WHERE t.article_id=a.id AND t.normalized LIKE ? ESCAPE '!')");
          bindings.push("%"+term.replace(/[!%_]/g,char=>"!"+char)+"%");
        }
      }
      const sort=url.searchParams.get("sort");
      const popular=sort==="popular";
      const views=popular?"COALESCE((SELECT SUM(p.views) FROM page_views p WHERE p.page_path='/article/'||a.slug AND p.view_date>=date('now','-29 days')),0)":"0";
      if(popular)filters.push(views+">0");
      const ordering=popular?"views DESC,a.published_at DESC,a.id DESC":sort==="latest"||q?"a.published_at DESC,a.id DESC":"a.is_breaking DESC,a.is_featured DESC,a.published_at DESC,a.id DESC";
      const sql=searchCte+
        "SELECT a.id,a.slug,a.is_breaking,a.is_featured,a.published_at,a.cover_media_id,"+
        "c.slug AS category_slug,c.name_ar AS category_ar,c.name_fr AS category_fr,"+
        "COALESCE(selected.title,fallback.title) AS title,"+
        "COALESCE(selected.excerpt,fallback.excerpt) AS excerpt,"+
        "COALESCE(selected.language,fallback.language) AS content_language,"+
        "CASE WHEN a.slug='post-'||a.id AND substr(COALESCE(selected.title,fallback.title),1,1)='#' " +
        "THEN substr(COALESCE(selected.body,fallback.body),1,600) END AS legacy_intro," +
        "(SELECT COUNT(*) FROM article_photos g WHERE g.article_id=a.id) AS photo_count,"+
        "EXISTS(SELECT 1 FROM cover_previews cp WHERE cp.media_id=a.cover_media_id) AS has_thumb,"+
        "(SELECT group_concat(media_id) FROM (SELECT media_id FROM article_photos WHERE article_id=a.id AND position BETWEEN 1 AND 3 ORDER BY position)) AS tiles,"+
        "(SELECT COUNT(*) FROM videos v WHERE v.article_id=a.id) AS video_count,"+views+" AS views "+
        "FROM articles a LEFT JOIN categories c ON c.id=a.category_id "+
        "LEFT JOIN article_translations selected ON selected.article_id=a.id AND selected.language=? "+
        "LEFT JOIN article_translations fallback ON fallback.article_id=a.id AND fallback.language='ar' "+
        "WHERE a.status='published' AND (selected.article_id IS NOT NULL OR fallback.article_id IS NOT NULL)"+
        (filters.length?" AND "+filters.join(" AND "):"")+
        " ORDER BY "+ordering+" LIMIT ? OFFSET ?";
      const result=await env.DB.prepare(sql).bind(...bindings,limit+1,offset).all();
      const rows=result.results||[];
      const hasMore=rows.length>limit;
      const articles=rows.slice(0,limit).map((article)=>({
        ...displayPost(article),
        preview_images:article.tiles?.split(",").map(id=>new URL("/api/media/"+encodeURIComponent(id),request.url).toString()),
        cover_image_url:article.cover_media_id
          ? new URL("/api/media/" + encodeURIComponent(article.cover_media_id),request.url).toString()
          : null
      }));
      return json({articles,hasMore},200,corsOrigin);
    }

    if (url.pathname === "/api/admin/article" && request.method === "GET") {
      const staff = await authenticateStaff(request,env);
      if (staff.error) return json({error:staff.error},staff.status,corsOrigin);
      const id=url.searchParams.get("id");
      if (!id) return json({error:"article_id_required"},400,corsOrigin);
      const article=await env.DB.prepare(
        "SELECT id,slug,status,category_id,is_breaking,is_featured,cover_media_id FROM articles WHERE id=? LIMIT 1"
      ).bind(id).first();
      if (!article) return json({error:"article_not_found"},404,corsOrigin);
      const translations=await env.DB.prepare(
        "SELECT language,title,excerpt,body,seo_title,seo_description FROM article_translations WHERE article_id=? ORDER BY language"
      ).bind(id).all();
      return json({article,translations:translations.results||[]},200,corsOrigin);
    }

    if (url.pathname === "/api/admin/categories" && request.method === "GET") {
      const staff = await authenticateStaff(request, env);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const result = await env.DB.prepare(
        "SELECT id, slug, name_ar, name_fr FROM categories WHERE is_active = 1 ORDER BY sort_order, name_ar"
      ).all();
      return json({ categories: result.results || [] }, 200, corsOrigin);
    }

    if (url.pathname === "/api/admin/articles" && request.method === "GET") {
      const staff = await authenticateStaff(request, env);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const status = url.searchParams.get("status");
      const allowed = ["draft", "in_review", "approved", "scheduled", "published", "archived"];
      const filters=["a.id NOT IN (SELECT article_id FROM article_trash)"],values=[];
      if (allowed.includes(status)) { filters.push("a.status=?"); values.push(status); }
      const q=String(url.searchParams.get("q")||"").trim().slice(0,150);
      if(q){ filters.push("EXISTS (SELECT 1 FROM article_translations t WHERE t.article_id=a.id AND t.title LIKE ? ESCAPE '!')"); values.push("%"+q.replace(/[!%_]/g,c=>"!"+c)+"%"); }
      const offset=Math.max(0,Math.min(1000000,parseInt(url.searchParams.get("offset")||"0",10)||0));
      const where=filters.length?"WHERE "+filters.join(" AND "):"";
      const sql = "SELECT a.id, a.slug, a.status, a.category_id, a.is_breaking, a.is_featured, a.cover_media_id, a.created_at, a.updated_at, a.published_at, " +
        "c.name_ar AS category_ar, c.name_fr AS category_fr, " +
        "(SELECT title FROM article_translations t WHERE t.article_id=a.id AND t.language='ar' LIMIT 1) AS title_ar, " +
        "(SELECT title FROM article_translations t WHERE t.article_id=a.id AND t.language='fr' LIMIT 1) AS title_fr " +
        "FROM articles a LEFT JOIN categories c ON c.id=a.category_id " + where +
        " ORDER BY COALESCE(a.published_at,a.created_at) DESC,a.id DESC LIMIT 101 OFFSET ?";
      const result=await env.DB.prepare(sql).bind(...values,offset).all();
      const rows=result.results||[];
      return json({articles:rows.slice(0,100),hasMore:rows.length>100},200,corsOrigin);
    }

    if (adminArticleId && request.method === "GET" && !isArticleStatusPath) {
      const staff = await authenticateStaff(request, env);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const article = await env.DB.prepare(
        "SELECT id, slug, status, category_id, is_breaking, is_featured, cover_media_id FROM articles WHERE id=? LIMIT 1"
      ).bind(adminArticleId).first();
      if (!article) return json({ error: "article_not_found" }, 404, corsOrigin);
      const translations = await env.DB.prepare(
        "SELECT language,title,excerpt,body,seo_title,seo_description FROM article_translations WHERE article_id=? ORDER BY language"
      ).bind(adminArticleId).all();
      return json({ article, translations: translations.results || [] }, 200, corsOrigin);
    }

    if (url.pathname === "/api/admin/articles" && request.method === "POST") {
      const staff = await authenticateStaff(request, env);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const payload = await request.json().catch(() => null);
      if (!payload || typeof payload !== "object") return json({ error: "invalid_request" }, 400, corsOrigin);
      const titleAr = cleanString(payload.titleAr, 240);
      const bodyAr = cleanString(payload.bodyAr, 100000);
      const titleFr = cleanString(payload.titleFr, 240);
      const bodyFr = cleanString(payload.bodyFr, 100000);
      const excerptAr = cleanString(payload.excerptAr, 500);
      const excerptFr = cleanString(payload.excerptFr, 500);
      if (!titleAr || !bodyAr) return json({ error: "arabic_title_and_body_required" }, 400, corsOrigin);
      if ((titleFr && !bodyFr) || (!titleFr && bodyFr)) return json({ error: "french_title_and_body_required_together" }, 400, corsOrigin);
      const id = crypto.randomUUID();
      const rawSlug = cleanString(payload.slug, 120).toLowerCase();
      const slug = rawSlug || ("article-" + id.slice(0,8));
      if (!isValidSlug(slug)) return json({ error: "invalid_slug" }, 400, corsOrigin);
      const categoryId = cleanString(payload.categoryId, 80) || null;
      if (categoryId) {
        const category = await env.DB.prepare("SELECT id FROM categories WHERE id=? AND is_active=1 LIMIT 1").bind(categoryId).first();
        if (!category) return json({ error: "invalid_category" }, 400, corsOrigin);
      }
      const coverMediaId = cleanString(payload.coverMediaId, 80) || null;
      if (coverMediaId) {
        const cover = await env.DB.prepare("SELECT id FROM media WHERE id = ? AND content_type LIKE 'image/%' LIMIT 1").bind(coverMediaId).first();
        if (!cover) return json({ error: "invalid_cover_media" }, 400, corsOrigin);
      }
      const statements = [
        env.DB.prepare("INSERT INTO articles (id,slug,category_id,status,is_breaking,is_featured,cover_media_id,created_by,updated_by) VALUES (?,?,?,'draft',?,?,?,?,?)")
          .bind(id,slug,categoryId,payload.isBreaking?1:0,payload.isFeatured?1:0,coverMediaId,staff.user.id,staff.user.id),
        env.DB.prepare("INSERT INTO article_translations (article_id,language,title,excerpt,body) VALUES (?,'ar',?,?,?)")
          .bind(id,titleAr,excerptAr||null,bodyAr)
      ];
      if (titleFr && bodyFr) statements.push(
        env.DB.prepare("INSERT INTO article_translations (article_id,language,title,excerpt,body) VALUES (?,'fr',?,?,?)")
          .bind(id,titleFr,excerptFr||null,bodyFr)
      );
      statements.push(
        env.DB.prepare("INSERT INTO audit_logs (actor_user_id,action,entity_type,entity_id,details_json) VALUES (?,'article_created','article',?,?)")
          .bind(staff.user.id,id,JSON.stringify({slug,titleAr}))
      );
      try { await env.DB.batch(statements); }
      catch { return json({ error: "article_create_failed" }, 500, corsOrigin); }
      return json({ ok:true,id,slug,status:"draft" },201,corsOrigin);
    }

    if (adminArticleId && request.method === "PATCH" && !isArticleStatusPath) {
      const staff = await authenticateStaff(request, env);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const existing = await env.DB.prepare("SELECT id,slug,category_id,cover_media_id FROM articles WHERE id=? AND id NOT IN (SELECT article_id FROM article_trash) LIMIT 1").bind(adminArticleId).first();
      if (!existing) return json({ error: "article_not_found" },404,corsOrigin);
      const payload = await request.json().catch(() => null);
      if (!payload || typeof payload !== "object") return json({ error: "invalid_request" },400,corsOrigin);
      const titleAr=cleanString(payload.titleAr,240), bodyAr=cleanString(payload.bodyAr,100000);
      const titleFr=cleanString(payload.titleFr,240), bodyFr=cleanString(payload.bodyFr,100000);
      const excerptAr=cleanString(payload.excerptAr,500), excerptFr=cleanString(payload.excerptFr,500);
      if (!titleAr || !bodyAr) return json({ error: "arabic_title_and_body_required" },400,corsOrigin);
      if ((titleFr && !bodyFr) || (!titleFr && bodyFr)) return json({ error: "french_title_and_body_required_together" },400,corsOrigin);
      const slug=cleanString(payload.slug,120).toLowerCase() || existing.slug;
      if (!isValidSlug(slug)) return json({ error: "invalid_slug" },400,corsOrigin);
      const categoryId=payload.categoryId===undefined?existing.category_id:(cleanString(payload.categoryId,80)||null);
      if (categoryId) {
        const category=await env.DB.prepare("SELECT id FROM categories WHERE id=? AND is_active=1 LIMIT 1").bind(categoryId).first();
        if (!category) return json({ error:"invalid_category" },400,corsOrigin);
      }
      const coverMediaId = payload.coverMediaId === undefined ? existing.cover_media_id : (cleanString(payload.coverMediaId, 80) || null);
      if (coverMediaId) {
        const cover = await env.DB.prepare("SELECT id FROM media WHERE id = ? AND content_type LIKE 'image/%' LIMIT 1").bind(coverMediaId).first();
        if (!cover) return json({ error: "invalid_cover_media" }, 400, corsOrigin);
      }
      const statements=[...snapshot(env.DB,adminArticleId,staff.user.id),
        env.DB.prepare("UPDATE articles SET slug=?,category_id=?,is_breaking=?,is_featured=?,cover_media_id=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
          .bind(slug,categoryId,payload.isBreaking?1:0,payload.isFeatured?1:0,coverMediaId,staff.user.id,adminArticleId),
        env.DB.prepare("INSERT INTO article_translations (article_id,language,title,excerpt,body) VALUES (?,'ar',?,?,?) ON CONFLICT(article_id,language) DO UPDATE SET title=excluded.title,excerpt=excluded.excerpt,body=excluded.body,updated_at=CURRENT_TIMESTAMP")
          .bind(adminArticleId,titleAr,excerptAr||null,bodyAr)
      ];
      if (titleFr && bodyFr) statements.push(
        env.DB.prepare("INSERT INTO article_translations (article_id,language,title,excerpt,body) VALUES (?,'fr',?,?,?) ON CONFLICT(article_id,language) DO UPDATE SET title=excluded.title,excerpt=excluded.excerpt,body=excluded.body,updated_at=CURRENT_TIMESTAMP")
          .bind(adminArticleId,titleFr,excerptFr||null,bodyFr)
      );
      else statements.push(env.DB.prepare("DELETE FROM article_translations WHERE article_id=? AND language='fr'").bind(adminArticleId));
      statements.push(env.DB.prepare("INSERT INTO audit_logs (actor_user_id,action,entity_type,entity_id,details_json) VALUES (?,'article_updated','article',?,?)")
        .bind(staff.user.id,adminArticleId,JSON.stringify({slug,titleAr})));
      if(payload.isBreaking && staff.roles.some(r=>["publisher", "super_admin","admin","chief_editor"].includes(r))){
        statements.push(env.DB.prepare("INSERT OR IGNORE INTO alert_queue(article_id) SELECT id FROM articles WHERE id=? AND is_breaking=1 AND status='published' AND published_at>datetime('now','-1 day')").bind(adminArticleId));
      }
      try { await env.DB.batch(statements); }
      catch { return json({ error:"article_update_failed" },500,corsOrigin); }
      return json({ ok:true,id:adminArticleId,slug },200,corsOrigin);
    }

    if (adminArticleId && isArticleStatusPath && request.method === "POST") {
      const staff = await authenticateStaff(request, env);
      if (staff.error) return json({ error:staff.error },staff.status,corsOrigin);
      const payload = await request.json().catch(() => null);
      const nextStatus = payload && payload.status;
      if (!["draft","in_review","published","archived"].includes(nextStatus)) return json({ error:"invalid_status" },400,corsOrigin);
      const senior = ["publisher", "super_admin","admin","chief_editor"];
      if ((nextStatus==="published" || nextStatus==="archived") && !staff.roles.some((role)=>senior.includes(role))) {
        return json({ error:"senior_editor_permission_required" },403,corsOrigin);
      }
      const exists = await env.DB.prepare("SELECT id FROM articles WHERE id=? AND id NOT IN (SELECT article_id FROM article_trash) LIMIT 1").bind(adminArticleId).first();
      if (!exists) return json({ error:"article_not_found" },404,corsOrigin);
      await env.DB.batch([
        env.DB.prepare("UPDATE articles SET status=?,published_at=CASE WHEN ?='published' THEN COALESCE(published_at,CURRENT_TIMESTAMP) ELSE NULL END,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=? AND id NOT IN (SELECT article_id FROM article_trash)")
          .bind(nextStatus,nextStatus,staff.user.id,adminArticleId),
        env.DB.prepare("INSERT OR IGNORE INTO alert_queue(article_id) SELECT id FROM articles WHERE id=? AND is_breaking=1 AND status='published'").bind(adminArticleId),
        env.DB.prepare("INSERT INTO audit_logs (actor_user_id,action,entity_type,entity_id,details_json) VALUES (?,'article_status_changed','article',?,?)")
          .bind(staff.user.id,adminArticleId,JSON.stringify({status:nextStatus}))
      ]);
      return json({ok:true,id:adminArticleId,status:nextStatus},200,corsOrigin);
    }

    return json({ error: "not_found" }, 404, corsOrigin);
}
