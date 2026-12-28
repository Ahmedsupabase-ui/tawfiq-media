import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import worker from "../api/worker.js";

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE users(id TEXT PRIMARY KEY, email TEXT, display_name TEXT, status TEXT, auth_provider_id TEXT, updated_at TEXT);
  CREATE TABLE roles(id INTEGER PRIMARY KEY, code TEXT UNIQUE, name TEXT);
  CREATE TABLE user_roles(user_id TEXT, role_id TEXT);
  CREATE TABLE audit_logs(actor_user_id TEXT, action TEXT, entity_type TEXT, entity_id TEXT, details_json TEXT);
  INSERT INTO users VALUES('local','test@example.invalid','Test','active',NULL,NULL);
  INSERT INTO roles VALUES(1,'super_admin','Admin');
  INSERT INTO user_roles VALUES('local',1);
`);
db.exec(readFileSync(new URL("../migrations/0002_cloudflare_auth.sql", import.meta.url), "utf8"));
const DB = {
  prepare(sql) {
    const statement = db.prepare(sql);
    const bound = (...values) => ({
      bind: bound,
      first: () => statement.get(...values),
      all: () => ({ results: statement.all(...values) }),
      run: () => ({ meta: statement.run(...values) })
    });
    return bound();
  },
  batch: statements => statements.map(stmt => stmt.run())
};
const secret = () => randomBytes(32).toString("base64");
const env = { DB, AUTH_SETUP_SECRET: secret(), AUTH_PASSWORD_PEPPER_V1: secret() };
const newPassword = secret().slice(0, 10);
const email = "test@example.invalid";
const call = (path, body, cookie = "") => worker.fetch(new Request("https://api.tawfiq-media.net/api/auth/" + path, {
  method: body ? "POST" : "GET",
  headers: { Origin: "https://tawfiq-media.net", "Content-Type": "application/json", Cookie: cookie },
  body: JSON.stringify(body)
}), env);

// Simulate the production WebCrypto ceiling even when Node and local workerd allow more.
const deriveBits = crypto.subtle.deriveBits.bind(crypto.subtle);
crypto.subtle.deriveBits = (params, ...args) => {
  assert.equal(params.iterations, 100000);
  return deriveBits(params, ...args);
};
try {
  const setupSecret = env.AUTH_SETUP_SECRET;
  assert.equal((await call("activate", { setupSecret: secret(), newPassword })).status, 401);
  assert.equal((await call("activate", { setupSecret, newPassword: newPassword.slice(0, 9) })).status, 400);
  const activated = await call("activate", { setupSecret, newPassword });
  assert.equal(activated.status, 200);
  const cookie = activated.headers.get("set-cookie").split(";")[0];
  assert.equal((await call("me", undefined, cookie)).status, 200);
  assert.equal((await call("activate", { setupSecret, newPassword: secret() })).status, 409);
  delete env.AUTH_SETUP_SECRET;
  assert.equal((await call("logout", {}, cookie)).status, 200);
  assert.equal((await call("me", undefined, cookie)).status, 401);
  assert.equal((await call("login", { email, password: secret() })).status, 401);
  const login = await call("login", { email, password: newPassword });
  assert.equal(login.status, 200);
  const password = secret().slice(0, 10);
  const session = login.headers.get("set-cookie").split(";")[0];
  const change = value => call("password", { currentPassword: newPassword, newPassword: value }, session);
  assert.equal((await change(password.slice(0, 9))).status, 400);
  db.exec("UPDATE roles SET code='editor'");
  assert.equal((await change(password)).status, 400);
  db.exec("UPDATE roles SET code='super_admin'");
  assert.equal((await change(password)).status, 200);
  assert.equal((await call("login", { email, password })).status, 200);
  db.exec(readFileSync(new URL("../migrations/0008_publishers.sql", import.meta.url), "utf8"));
  const admin = (path, cookie, body, method = body ? "POST" : "GET") =>
    worker.fetch(new Request("https://api.tawfiq-media.net/api/admin/" + path, {
      method, headers: { Origin: "https://tawfiq-media.net", "Content-Type": "application/json", Cookie: cookie },
      body: JSON.stringify(body)
    }), env);
  const owner = (await call("login", { email, password })).headers.get("set-cookie").split(";")[0];
  const publisher = { number: "٠٠١٢ ٣٤٥٦", password: secret().slice(0, 10), roleCode: "super_admin" };
  const create = (data) => admin("team/users", owner, data);
  assert.equal((await create({ ...publisher, number: "12ab" })).status, 400);
  assert.equal((await create({ ...publisher, password: secret().slice(0, 9) })).status, 400);
  const created = await create(publisher);
  assert.equal(created.status, 201);
  const { user } = await created.json();
  assert.equal(user.number, "00123456");
  assert.deepEqual(user.roles, ["publisher"]);
  assert.equal((await create({ ...publisher, number: "+222 00 12 34 56" })).status, 409);
  assert.equal((await call("login", { number: user.number, password: secret() })).status, 401);
  const numeric = await call("login", { email: user.number, password: publisher.password });
  assert.equal(numeric.status, 200);
  assert.deepEqual((await numeric.json()).user.roles, ["publisher"]);
  const staff = numeric.headers.get("set-cookie").split(";")[0];
  for (const path of ["team", "editorial/audit", "trash"]) {
    assert.equal((await admin(path, staff)).status, 403);
  }
  assert.equal((await admin("team/users", staff, publisher)).status, 403);
  db.exec("CREATE TABLE media(id TEXT PRIMARY KEY, content_type TEXT, original_name TEXT); INSERT INTO media VALUES ('photo','image/jpeg','sample.jpg');");
  db.exec(readFileSync(new URL("../migrations/0005_ads_and_analytics.sql", import.meta.url), "utf8"));
  const imageOnly = {mediaId:"photo"};
  const sponsored = {mediaId:"photo", targetUrl:"https://example.invalid/"};
  const ownerAd = await (await admin("ads", owner, sponsored)).json();
  const own = await admin("ads", staff, imageOnly);
  assert.equal(own.status, 201);
  const ownId = (await own.json()).id;
  const visible = (await (await admin("ads", staff)).json()).ads;
  assert.deepEqual(visible.map(ad => ad.id), [ownId]);
  assert.equal((await (await admin("ads", owner)).json()).ads.length, 2);
  for (const method of ["PATCH", "DELETE"]) {
    assert.equal((await admin("ads/" + ownerAd.id, staff, imageOnly, method)).status, 404);
  }
  const list = async () => (await (await worker.fetch(new Request("https://api.tawfiq-media.net/api/public/ads?placement=home_mid"),env)).json()).ads;
  const publicAds = await list();
  assert.equal(publicAds.find(ad => ad.id === ownId).click_url, null);
  assert.ok(publicAds.find(ad => ad.id === ownerAd.id).click_url);
  assert.equal((await admin("ads", staff, { ...imageOnly, targetUrl:"http://example.invalid" })).status, 400);
  assert.equal((await admin("ads/" + ownId, staff, { ...imageOnly, status:"paused" }, "PATCH")).status, 200);
  assert.equal((await list()).length, 1);
  assert.equal((await admin("ads/" + ownId, staff, undefined, "DELETE")).status, 200);
  console.log("PASS: image-only campaigns, optional links, publishing and owner isolation");
  const member = "team/users/" + user.id;
  assert.equal((await admin(member + "/roles", owner, {roleCode:"admin",enabled:true})).status, 403);
  assert.equal((await admin(member, owner, {status:"suspended"}, "PATCH")).status, 200);
  assert.equal((await call("login", publisher)).status, 401);
  assert.equal((await admin(member, owner, {status:"active"}, "PATCH")).status, 200);
  assert.equal((await call("me", undefined, staff)).status, 401);
  assert.equal((await call("login", publisher)).status, 200);
  console.log("PASS: numeric publisher login, fixed permissions, normalized duplicates and session revocation");
  env.AUTH_PASSWORD_PEPPER_V1 = secret();
  assert.equal((await call("login", { email, password })).status, 401);
  console.log("PASS: activation, secure session, logout, login and password change under the Workers limit");
} finally {
  delete crypto.subtle.deriveBits;
  db.close();
}
