import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { randomBytes } from "node:crypto";
import { readFileSync } from "node:fs";
import worker from "../api/worker.js";

const db = new DatabaseSync(":memory:");
db.exec(`
  CREATE TABLE users(id TEXT PRIMARY KEY, email TEXT, display_name TEXT, status TEXT, auth_provider_id TEXT, updated_at TEXT);
  CREATE TABLE roles(id TEXT, code TEXT);
  CREATE TABLE user_roles(user_id TEXT, role_id TEXT);
  CREATE TABLE audit_logs(actor_user_id TEXT, action TEXT, entity_type TEXT, entity_id TEXT, details_json TEXT);
  INSERT INTO users VALUES('local','test@example.invalid','Test','active',NULL,NULL);
  INSERT INTO roles VALUES('r','super_admin');
  INSERT INTO user_roles VALUES('local','r');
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
  env.AUTH_PASSWORD_PEPPER_V1 = secret();
  assert.equal((await call("login", { email, password })).status, 401);
  console.log("PASS: activation, secure session, logout, login and password change under the Workers limit");
} finally {
  delete crypto.subtle.deriveBits;
  db.close();
}
