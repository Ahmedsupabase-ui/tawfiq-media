// Payload-free Web Push. The browser fetches only the latest published alert.
// No device encryption secrets, names, IPs, or account IDs are collected.
const encode = (data) =>
  btoa(String.fromCharCode(...new Uint8Array(data)))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
const serialize = (data) =>
  encode(new TextEncoder().encode(JSON.stringify(data)));
async function getKey(db) {
  const read = () =>
    db.prepare("SELECT public,signing FROM alert_key WHERE id=1").first();
  const existing = await read();
  if (existing) return existing;
  const pair = await crypto.subtle.generateKey(
    { name: "ECDSA", namedCurve: "P-256" },
    true,
    ["sign", "verify"],
  );
  const publicKey = encode(
    await crypto.subtle.exportKey("raw", pair.publicKey),
  );
  const signing = await crypto.subtle.exportKey("jwk", pair.privateKey);
  await db
    .prepare("INSERT OR IGNORE INTO alert_key(id,public,signing) VALUES(1,?,?)")
    .bind(publicKey, JSON.stringify(signing))
    .run();
  return read();
}
export async function subscription(db, data, send) {
  if (data?.action === "key") return send({ key: (await getKey(db)).public });
  const endpoint = data?.endpoint;
  if (
    typeof endpoint !== "string" ||
    endpoint.length > 2048 ||
    !/^https:\/\/(fcm\.googleapis\.com|updates\.push\.services\.mozilla\.com|web\.push\.apple\.com|[a-z0-9-]+\.notify\.windows\.com)\/[A-Za-z0-9_/:.=?&%-]{24,}$/.test(
      endpoint,
    )
  )
    return send({ error: "invalid_endpoint" }, 400);
  if (data.action === "remove")
    await db
      .prepare("DELETE FROM alert_subscribers WHERE endpoint=?")
      .bind(endpoint)
      .run();
  else if (data.action === "add") {
    const result = await db
      .prepare(
        "INSERT INTO alert_subscribers(endpoint) SELECT ? WHERE (SELECT count(*) FROM alert_subscribers)<600 ON CONFLICT(endpoint) DO UPDATE SET added=CURRENT_TIMESTAMP RETURNING id",
      )
      .bind(endpoint)
      .first();
    if (!result) return send({ error: "limit" }, 429);
  } else return send({ error: "invalid_action" }, 400);
  return send({ ok: true });
}
async function authorization(key, origin) {
  const payload =
    serialize({ typ: "JWT", alg: "ES256" }) +
    "." +
    serialize({
      aud: origin,
      exp: Math.floor(Date.now() / 1000) + 3600,
      sub: "https://tawfiq-media.net/contact",
    });
  const signing = await crypto.subtle.importKey(
    "jwk",
    JSON.parse(key.signing),
    { name: "ECDSA", namedCurve: "P-256" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign(
    { name: "ECDSA", hash: "SHA-256" },
    signing,
    new TextEncoder().encode(payload),
  );
  return "vapid t=" + payload + "." + encode(signature) + ", k=" + key.public;
}
const published =
  "FROM alert_queue q JOIN articles a ON a.id=q.article_id WHERE q.queued_at>datetime('now','-1 hour') AND a.is_breaking=1 AND a.status='published' ORDER BY q.queued_at DESC,q.rowid DESC LIMIT 1";
export async function currentAlert(db, lang) {
  return db
    .prepare(
      "SELECT a.slug,COALESCE((SELECT title FROM article_translations t WHERE t.article_id=a.id AND t.language=?),(SELECT title FROM article_translations t WHERE t.article_id=a.id AND t.language='ar')) title " +
        published,
    )
    .bind(lang)
    .first();
}
export async function broadcast(db) {
  const q = await db.prepare("SELECT q.* " + published).first();
  if (!q || q.cursor < 0) return;
  const { results } = await db
    .prepare(
      "SELECT id,endpoint FROM alert_subscribers WHERE id>? AND added<=? ORDER BY id LIMIT 30",
    )
    .bind(q.cursor, q.queued_at)
    .all();
  const cursor = results.length === 30 ? results.at(-1).id : -1;
  const claimed = await db
    .prepare(
      "UPDATE alert_queue SET cursor=? WHERE article_id=? AND cursor=? RETURNING article_id",
    )
    .bind(cursor, q.article_id, q.cursor)
    .first();
  if (!claimed || !results.length) return;
  const key = await getKey(db),
    auth = new Map(),
    gone = [];
  for (const { endpoint } of results) {
    const { origin } = new URL(endpoint);
    if (!auth.has(origin)) auth.set(origin, await authorization(key, origin));
  }
  for (let i = 0; i < results.length; i += 5) {
    await Promise.allSettled(
      results.slice(i, i + 5).map(async ({ endpoint, id }) => {
        const response = await fetch(endpoint, {
          method: "POST",
          redirect: "error",
          signal: AbortSignal.timeout(5000),
          headers: {
            Authorization: auth.get(new URL(endpoint).origin),
            TTL: "900",
            Urgency: "high",
            Topic: "breaking",
          },
          body: new Uint8Array(),
        });
        if ([404, 410].includes(response.status)) gone.push(id);
        await response.body?.cancel();
      }),
    );
  }
  if (gone.length)
    await db
      .prepare(
        "DELETE FROM alert_subscribers WHERE id IN (SELECT value FROM json_each(?))",
      )
      .bind(JSON.stringify(gone))
      .run();
}
