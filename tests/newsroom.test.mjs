import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import { snapshot, suggest } from "../api/newsroom.js";
import { subscription, broadcast, currentAlert } from "../api/alerts.js";
import { describePost } from "../shared/quick-post.js";
const db = new DatabaseSync(":memory:");
db.exec(`CREATE TABLE users(id TEXT PRIMARY KEY);
CREATE TABLE articles(id TEXT PRIMARY KEY,slug TEXT,status TEXT,is_breaking INTEGER,category_id TEXT,cover_media_id TEXT,is_featured INTEGER);
CREATE TABLE media(id TEXT PRIMARY KEY);
CREATE TABLE article_translations(article_id TEXT,language TEXT,title TEXT,body TEXT,excerpt TEXT);
INSERT INTO users VALUES ('editor');
INSERT INTO articles VALUES ('a','example','published',1,'education',NULL,0);
INSERT INTO article_translations VALUES('a','ar','خبر','نص','ملخص'),('a','fr','Titre','Texte','Résumé');`);
const migration = readFileSync(
  new URL("../migrations/0007_newsroom.sql", import.meta.url),
  "utf8",
);
db.exec(migration);
db.exec(migration);
const DB = {
  prepare(sql) {
    const stmt = db.prepare(sql);
    function bound(...args) {
      return {
        first: () => stmt.get(...args),
        run: () => stmt.run(...args),
        all: () => ({ results: stmt.all(...args) }),
      };
    }
    return { ...bound(), bind: bound };
  },
};
for (let i = 0; i < 23; i++)
  for (const statement of snapshot(DB, "a", "editor")) statement.run();
assert.equal(
  db.prepare("SELECT count(*) n FROM editorial_snapshots").get().n,
  20,
);
assert.equal(
  JSON.parse(
    db.prepare("SELECT document FROM editorial_snapshots").get().document,
  ).bodyFr,
  "Texte",
);
assert.equal(
  describePost("الوزير يعلن نتائج البكالوريا").category,
  "education",
);
assert.equal(describePost("انطلاق العام الجامعي الجديد").category, "education");
const send = (data, status = 200) => ({ data, status });
const response = {
  title: "خبر",
  text: "نص",
  category: "education",
  excerpt: "ملخص",
  titleFr: "Titre",
  bodyFr: "Texte",
  excerptFr: "Résumé",
};
const env = { DB, AI: { run: async () => ({ response }) } };
for (let n = 0; n < 12; n++)
  assert.equal(
    (await suggest(env, { text: "خبر" }, send)).data.suggestion.bodyFr,
    "Texte",
  );
assert.equal((await suggest(env, { text: "خبر" }, send)).status, 429);
const key = await subscription(DB, { action: "key" }, send);
assert.ok(key.data.key.length > 60);
assert.equal(
  (
    await subscription(
      DB,
      { action: "add", endpoint: "https://example.org/unrelated" },
      send,
    )
  ).status,
  400,
);
const endpoint = "https://fcm.googleapis.com/fcm/send/" + "a".repeat(64);
await subscription(DB, { action: "add", endpoint }, send);
db.exec("INSERT INTO alert_queue(article_id) VALUES('a')");
assert.equal((await currentAlert(DB, "fr")).title, "Titre");
const original = globalThis.fetch;
let sent = 0;
try {
  globalThis.fetch = async (url, options) => {
    assert.equal(url, endpoint);
    assert.ok(options.headers.Authorization.startsWith("vapid t="));
    assert.equal(options.body.length, 0);
    sent++;
    return new Response(null, { status: 410 });
  };
  await broadcast(DB);
  await broadcast(DB);
  assert.equal(sent, 1);
  assert.equal(
    db.prepare("SELECT count(*) n FROM alert_subscribers").get().n,
    0,
  );
  db.exec("UPDATE articles SET status='archived'");
  assert.ok(!(await currentAlert(DB, "ar")));
} finally {
  globalThis.fetch = original;
  db.close();
}
console.log(
  "PASS: 20-version retention, bilingual assistant limit, topical matching, opt-in push delivery with simulated provider, expired endpoints and public-only alerts",
);
