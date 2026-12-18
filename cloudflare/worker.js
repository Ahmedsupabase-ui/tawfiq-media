let jwksCache = { expiresAt: 0, keys: [] };

function json(data, status = 200, origin = null) {
  const headers = {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer",
    "Vary": "Origin"
  };
  if (origin) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "GET,OPTIONS";
    headers["Access-Control-Allow-Headers"] = "Authorization,Content-Type";
  }
  return new Response(JSON.stringify(data), { status, headers });
}

function allowedOrigin(value) {
  try {
    const url = new URL(value);
    if (url.origin === "http://localhost:3000" || url.origin === "http://localhost:5173") return true;
    if (url.protocol !== "https:") return false;
    return url.hostname === "tawfiq-media.net"
      || url.hostname.endsWith(".tawfiq-media.net")
      || url.hostname.endsWith(".vercel.app");
  } catch {
    return false;
  }
}

function decodeBase64Url(value) {
  const base64 = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - value.length % 4) % 4);
  const binary = atob(base64);
  return Uint8Array.from(binary, (character) => character.charCodeAt(0));
}

function decodeJsonPart(value) {
  return JSON.parse(new TextDecoder().decode(decodeBase64Url(value)));
}

async function getJwks(issuer) {
  if (jwksCache.expiresAt > Date.now() && jwksCache.keys.length) return jwksCache.keys;
  const response = await fetch(`${issuer.replace(/\/$/, "")}/.well-known/jwks.json`, {
    headers: { Accept: "application/json" }
  });
  if (!response.ok) throw new Error("jwks_unavailable");
  const payload = await response.json();
  if (!Array.isArray(payload.keys) || payload.keys.length === 0) throw new Error("jwks_invalid");
  jwksCache = { keys: payload.keys, expiresAt: Date.now() + 6 * 60 * 60 * 1000 };
  return jwksCache.keys;
}

async function verifySession(request, env) {
  if (!env.CLERK_ISSUER) throw new Error("auth_not_configured");
  const authorization = request.headers.get("Authorization") || "";
  if (!authorization.startsWith("Bearer ")) return null;
  const parts = authorization.slice(7).trim().split(".");
  if (parts.length !== 3) return null;

  const header = decodeJsonPart(parts[0]);
  const claims = decodeJsonPart(parts[1]);
  const issuer = env.CLERK_ISSUER.replace(/\/$/, "");
  const now = Math.floor(Date.now() / 1000);
  if (header.alg !== "RS256" || !header.kid || claims.iss !== issuer) return null;
  if (typeof claims.exp !== "number" || claims.exp <= now) return null;
  if (typeof claims.nbf === "number" && claims.nbf > now + 10) return null;
  if (claims.azp && !allowedOrigin(claims.azp)) return null;

  const keys = await getJwks(issuer);
  const jwk = keys.find((key) => key.kid === header.kid && key.kty === "RSA");
  if (!jwk) {
    jwksCache.expiresAt = 0;
    return null;
  }
  const publicKey = await crypto.subtle.importKey(
    "jwk", jwk,
    { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" },
    false, ["verify"]
  );
  const valid = await crypto.subtle.verify(
    "RSASSA-PKCS1-v1_5",
    publicKey,
    decodeBase64Url(parts[2]),
    new TextEncoder().encode(`${parts[0]}.${parts[1]}`)
  );
  return valid ? claims : null;
}

async function getUserRoles(db, userId) {
  const result = await db.prepare(
    "SELECT r.code FROM user_roles ur JOIN roles r ON r.id = ur.role_id WHERE ur.user_id = ? ORDER BY r.code"
  ).bind(userId).all();
  return (result.results || []).map((row) => row.code);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const requestOrigin = request.headers.get("Origin");
    const corsOrigin = requestOrigin && allowedOrigin(requestOrigin) ? requestOrigin : null;

    if (request.method === "OPTIONS") {
      if (!corsOrigin) return new Response(null, { status: 403 });
      return new Response(null, {
        status: 204,
        headers: {
          "Access-Control-Allow-Origin": corsOrigin,
          "Access-Control-Allow-Methods": "GET,OPTIONS",
          "Access-Control-Allow-Headers": "Authorization,Content-Type",
          "Access-Control-Max-Age": "86400",
          Vary: "Origin"
        }
      });
    }
    if (requestOrigin && !corsOrigin) return json({ error: "origin_not_allowed" }, 403);

    if (url.pathname === "/health" && request.method === "GET") {
      try {
        const row = await env.DB.prepare("SELECT 1 AS ok").first();
        return json({
          ok: row?.ok === 1,
          service: "tawfiq-media-api",
          database: "connected",
          mediaStorage: "configured",
          authentication: env.CLERK_ISSUER ? "configured" : "awaiting_clerk_setup",
          timestamp: new Date().toISOString()
        }, 200, corsOrigin);
      } catch {
        return json({ ok: false, service: "tawfiq-media-api", error: "database_unavailable" }, 503, corsOrigin);
      }
    }

    if (url.pathname === "/api/admin/status" && request.method === "GET") {
      const result = await env.DB.prepare(
        "SELECT setting_value FROM system_settings WHERE setting_key = 'admin_initialized'"
      ).first();
      return json({ initialized: result?.setting_value === "true" }, 200, corsOrigin);
    }

    if (url.pathname === "/api/auth/me" && request.method === "GET") {
      let claims;
      try {
        claims = await verifySession(request, env);
      } catch (error) {
        return json({
          error: error.message === "auth_not_configured" ? "auth_not_configured" : "authentication_unavailable"
        }, 503, corsOrigin);
      }
      if (!claims) return json({ error: "unauthorized" }, 401, corsOrigin);

      const user = await env.DB.prepare(
        "SELECT id, email, display_name, status FROM users WHERE auth_provider_id = ? LIMIT 1"
      ).bind(claims.sub).first();
      if (!user) {
        return json({ authenticated: true, setupRequired: true, authUserId: claims.sub }, 200, corsOrigin);
      }

      const roles = await getUserRoles(env.DB, user.id);
      return json({ authenticated: true, setupRequired: false, user: { ...user, roles } }, 200, corsOrigin);
    }

    return json({ error: "not_found" }, 404, corsOrigin);
  }
};
