import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { createHash, randomUUID } from "node:crypto";
import worker from "../api/worker.js";
import { describePost, displayPost, fileProblem, MAX_VIDEO } from "../shared/quick-post.js";

const legacy=displayPost({id:"a",slug:"post-a",title:"#مهرجان…",legacy_intro:"#مهرجان الثقافة\nأنشطة المهرجان\n#تابعونا"});
assert.equal(legacy.title,"مهرجان الثقافة");
assert.equal(legacy.excerpt,"أنشطة المهرجان");
assert.ok(!("legacy_intro" in legacy));
const db = new DatabaseSync(":memory:");
const token = randomUUID();
db.exec(`
  CREATE TABLE users(id TEXT, email TEXT, display_name TEXT, status TEXT, must_change_password INTEGER);
  CREATE TABLE roles(id INTEGER, code TEXT);
  CREATE TABLE user_roles(user_id TEXT, role_id INTEGER);
  CREATE TABLE auth_sessions(token_hash TEXT, user_id TEXT, expires_at TEXT);
  CREATE TABLE categories(id TEXT, slug TEXT, is_active INTEGER);
  CREATE TABLE articles(id TEXT PRIMARY KEY, slug TEXT UNIQUE, category_id TEXT, status TEXT,
    cover_media_id TEXT, created_by TEXT, updated_by TEXT, published_at TEXT);
  CREATE TABLE article_translations(article_id TEXT, language TEXT, title TEXT, excerpt TEXT, body TEXT);
  CREATE TABLE audit_logs(actor_user_id TEXT, action TEXT, entity_type TEXT, entity_id TEXT, details_json TEXT);
  CREATE TABLE media(id TEXT PRIMARY KEY, object_key TEXT, original_name TEXT, content_type TEXT, size_bytes INT, uploaded_by TEXT);
  CREATE TABLE videos(id TEXT, article_id TEXT, provider TEXT CHECK(provider='other'), external_url TEXT, title TEXT);
  INSERT INTO users VALUES ('user','test@example.invalid','Test','active',0);
  INSERT INTO roles VALUES (1,'journalist');
  INSERT INTO user_roles VALUES ('user',1);
  INSERT INTO categories VALUES ('default','national',1),('school','education',1);
`);
db.prepare("INSERT INTO auth_sessions VALUES (?, 'user', datetime('now','+1 hour'))").run(
  createHash("sha256").update(token).digest("base64url"),
);
db.exec(readFileSync(new URL("../migrations/0006_post_photos.sql", import.meta.url), "utf8"));
const objects = new Map();
const env = {
  MEDIA_BUCKET: {
    async put(key, data) {
      objects.set(key, await new Response(data).arrayBuffer());
    },
    async delete(key) {
      objects.delete(key);
    },
  },
  DB: {
    prepare(sql) {
      const statement = db.prepare(sql);
      return {
        bind: (...args) => ({
          all: () => ({ results: statement.all(...args) }),
          first: () => statement.get(...args),
          run: () => statement.run(...args),
        }),
      };
    },
    batch(batch) {
      db.exec("BEGIN");
      try {
        batch.forEach((s) => s.run());
        db.exec("COMMIT");
      } catch (error) {
        db.exec("ROLLBACK");
        throw error;
      }
    },
  },
};
const origin = "https://tawfiq-media.net";
const text = "افتتاح مدرسة جديدة في نواكشوط\n\nنص اختباري محلي.";
const id = randomUUID();
function post({
  photos = [],
  category,
  body = text,
  requestId = randomUUID(),
  file,
  movieId,
  source = origin,
  cookie = token,
} = {}) {
  const form = new FormData();
  form.set("text", body);
  form.set("requestId", requestId);
  if (category) form.set("category", category);
  for (const photo of photos) form.append("photos", photo);
  if (file) form.set("file", file);
  if (movieId) form.set("movieId", movieId);
  return worker.fetch(
    new Request("https://api.tawfiq-media.net/api/admin/quick-post", {
      method: "POST",
      headers: { Origin: source, Cookie: "__Host-tm_session=" + cookie },
      body: form,
    }),
    env,
  );
}
assert.equal((await post()).status, 403);
db.exec("UPDATE roles SET code='admin'");
assert.equal((await post({ cookie: "" })).status, 401);
assert.equal((await post({ source: "https://test.invalid" })).status, 403);
assert.equal((await post({ body: "  " })).status, 400);
assert.equal((await post({ file: new File(["invalid"], "x.mp4", { type: "video/mp4" }) })).status, 400);
assert.equal(fileProblem({ type: "video/mp4", size: MAX_VIDEO + 1 }), "video_too_large");
assert.equal(describePost("خبر قصير").excerpt, "");
assert.equal((await post({ requestId: id })).status, 201);
assert.equal((await post({ requestId: id })).status, 200);
assert.equal(db.prepare("SELECT count(*) n FROM articles").get().n, 1);
const article = db.prepare("SELECT * FROM articles JOIN article_translations ON article_id=id").get();
assert.equal(article.body, text);
assert.equal(article.title, text.split("\n")[0]);
assert.equal(article.category_id, "school");
assert.equal(article.status, "published");
assert.ok(article.published_at);
assert.equal(article.cover_media_id, null);
const image = new File(
  [Buffer.from("R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==", "base64")],
  "image.gif",
  { type: "image/gif" },
);
assert.equal((await post({ file: image })).status, 201);
assert.equal(objects.size, 1);
const movie = new File([new Uint8Array([0, 0, 0, 20]), "ftypisom0000isom"], "local.mp4", {
  type: "video/mp4",
});
assert.equal((await post({ file: movie })).status, 201);
assert.equal(objects.size, 2);
assert.match(db.prepare("SELECT external_url FROM videos").get().external_url, /^\/api\/media\//);
db.exec(
  "CREATE TRIGGER fail_write BEFORE INSERT ON articles BEGIN SELECT RAISE(ABORT,'simulate outage'); END;",
);
assert.equal((await post({ file: image })).status, 500);
assert.equal(objects.size, 2);
assert.equal(db.prepare("SELECT count(*) n FROM articles").get().n, 3);
db.exec("DROP TRIGGER fail_write");
assert.equal(describePost("#الخليفة العام للطريقة القادرية في غرب إفريقيا").category, "international");
assert.equal(describePost("فريق التوفيق ميديا في مهرجان الثقافة").category, "culture");
assert.equal(describePost("مباراة كرة القدم").category, "sports");
assert.equal(describePost("#وصلنا\nبيان استنكار").title, "بيان استنكار");
assert.equal((await post({ category: "unknown" })).status, 400);
const ids = Array.from({ length: 300 }, () => randomUUID());
const add = db.prepare(
  "INSERT INTO pending_photos (id,owner_id,object_key,original_name,content_type,size_bytes) VALUES(?, ?, ?, 'test.webp','image/webp',1000)",
);
for (const photo of ids) add.run(photo, "user", photo);
const foreign = randomUUID();
add.run(foreign, "other", foreign);
assert.equal((await post({ photos: [ids[0], foreign] })).status, 409);
assert.equal((await post({ photos: [...ids, foreign] })).status, 400);
assert.equal((await post({ photos: [ids[0], ids[0]] })).status, 400);
const album = randomUUID();
assert.equal((await post({ requestId: album, photos: ids, category: "national" })).status, 201);
assert.equal((await post({ requestId: album, photos: ids, category: "national" })).status, 200);
assert.equal(db.prepare("SELECT category_id FROM articles WHERE id=?").get(album).category_id, "default");
assert.equal(db.prepare("SELECT cover_media_id FROM articles WHERE id=?").get(album).cover_media_id, ids[0]);
assert.deepEqual(
  db
    .prepare("SELECT media_id FROM article_photos ORDER BY position")
    .all()
    .map((r) => r.media_id),
  ids,
);
assert.equal(db.prepare("SELECT COUNT(*) n FROM pending_photos").get().n, 1);
console.log("PASS: 300 ordered photos, album ownership, limits, section override and Arabic matching");

// Strict R2 multipart double: uploadPart rejects unknown-length streams.
db.exec(readFileSync(new URL("../migrations/0007_newsroom.sql", import.meta.url), "utf8"));
const uploaded = new Map();
let calls = 0, failPart = false;
env.MEDIA_BUCKET.createMultipartUpload = async key => {
  uploaded.set(key, new Map());
  return {uploadId:key,abort:async()=>uploaded.delete(key)};
};
env.MEDIA_BUCKET.resumeMultipartUpload = key => ({
  async uploadPart(part, data) {
    assert.ok(data instanceof ArrayBuffer);
    calls++;
    if(failPart){failPart=false;throw new Error("simulated disconnected R2");}
    uploaded.get(key).set(part,Buffer.from(data));
    return {partNumber:part,etag:String(part)};
  },
  async complete(parts) {
    const data=Buffer.concat(parts.map(p=>uploaded.get(key).get(p.partNumber)));
    objects.set(key,data);
    return {size:data.length};
  }
});
env.MEDIA_BUCKET.head = async key=>objects.has(key)?{size:objects.get(key).byteLength}:null;
const CHUNK=5*1024*1024;
for (const mb of [11.1,25,39]) {
  const size=Math.round(mb*1048576);
  const fixture=process.env.TM_VIDEO_FIXTURES
    ? readFileSync(process.env.TM_VIDEO_FIXTURES+"/"+mb+".mp4")
    : Buffer.concat([Buffer.from([0,0,0,8]),Buffer.from("free"),Buffer.from([0,0,0,20]),Buffer.from("ftypheic0000isom"),Buffer.alloc(size-28)]);
  const id=randomUUID(), requestId=randomUUID();
  async function part(n) {
    const form=new FormData();
    form.set("id",id);form.set("size",String(size));form.set("part",String(n));
    form.set("file",new File([fixture.subarray((n-1)*CHUNK,n*CHUNK)],"fixture.mp4",{type:"video/mp4"}));
    return worker.fetch(new Request("https://api.tawfiq-media.net/api/admin/movie-part",{method:"POST",headers:{Origin:origin,Cookie:"__Host-tm_session="+token},body:form}),env);
  }
  assert.equal((await part(2)).status,409);
  assert.equal((await (await part(1)).json()).next,2);
  const firstCalls=calls;
  assert.equal((await (await part(1)).json()).next,2);
  assert.equal(calls,firstCalls);
  failPart=true;
  assert.equal((await part(2)).status,503);
  for(let n=2;n<=Math.ceil(size/CHUNK);n++) {
    const response=await part(n);
    assert.equal(response.status,200);
    assert.equal((await response.json()).next,n+1);
  }
  assert.equal((await (await part(Math.ceil(size/CHUNK))).json()).next,Math.ceil(size/CHUNK)+1);
  const staged=db.prepare("SELECT * FROM movie_uploads WHERE id=?").get(id);
  assert.equal(staged.ready,1);
  assert.equal(createHash("sha256").update(objects.get(staged.object_key)).digest("hex"),createHash("sha256").update(fixture).digest("hex"));
  assert.equal((await post({requestId,movieId:id})).status,201);
  assert.equal((await post({requestId,movieId:id})).status,200);
  assert.equal(db.prepare("SELECT count(*) n FROM articles WHERE id=?").get(requestId).n,1);
  assert.equal(db.prepare("SELECT count(*) n FROM movie_uploads WHERE id=?").get(id).n,0);
  console.log("PASS multipart "+mb+" MiB: interruption, retry, checksum, idempotent publication");
}
db.close();
console.log("PASS: quick publish permissions, text and media, duplicate retry, rollback and file cleanup");
