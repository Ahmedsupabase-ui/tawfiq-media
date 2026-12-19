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

async function authenticateStaff(request, env) {
  let claims;
  try { claims = await verifySession(request, env); }
  catch { return { error: "authentication_unavailable", status: 503 }; }
  if (!claims) return { error: "unauthorized", status: 401 };
  const user = await env.DB.prepare(
    "SELECT id, email, display_name, status FROM users WHERE auth_provider_id = ? LIMIT 1"
  ).bind(claims.sub).first();
  if (!user || user.status !== "active") return { error: "staff_access_required", status: 403 };
  const roles = await getUserRoles(env.DB, user.id);
  const editable = ["super_admin", "admin", "chief_editor", "editor", "journalist"];
  if (!roles.some((role) => editable.includes(role))) {
    return { error: "editorial_permission_required", status: 403 };
  }
  return { claims, user, roles };
}
function cleanString(value, maxLength) {
  return typeof value === "string" ? value.trim().slice(0, maxLength) : "";
}
function isValidSlug(value) {
  return /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(value) && value.length <= 120;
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
          "Access-Control-Allow-Methods": "GET,POST,PATCH,OPTIONS",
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


    const adminArticlePath = url.pathname.match(/^\\/api\\/admin\\/articles\\/([^/]+)$/);
    const adminStatusPath = url.pathname.match(/^\\/api\\/admin\\/articles\\/([^/]+)\\/status$/);
    const adminArticleId = adminArticlePath
      ? decodeURIComponent(adminArticlePath[1])
      : (adminStatusPath ? decodeURIComponent(adminStatusPath[1]) : null);
    const isArticleStatusPath = Boolean(adminStatusPath);


    const publicArticlePath = url.pathname.match(/^\\/api\\/public\\/articles(?:\\/([^/]+))?$/);
    if (publicArticlePath && request.method === "GET") {
      const language = url.searchParams.get("language") === "fr" ? "fr" : "ar";
      const slug = publicArticlePath[1] ? decodeURIComponent(publicArticlePath[1]) : null;
      const categorySlug = url.searchParams.get("category");
      if (slug) {
        const article = await env.DB.prepare(
          "SELECT a.id,a.slug,a.is_breaking,a.is_featured,a.published_at," +
          "c.slug AS category_slug,c.name_ar AS category_ar,c.name_fr AS category_fr," +
          "COALESCE(selected.title,fallback.title) AS title," +
          "COALESCE(selected.excerpt,fallback.excerpt) AS excerpt," +
          "COALESCE(selected.body,fallback.body) AS body," +
          "COALESCE(selected.language,fallback.language) AS content_language " +
          "FROM articles a LEFT JOIN categories c ON c.id=a.category_id " +
          "LEFT JOIN article_translations selected ON selected.article_id=a.id AND selected.language=? " +
          "LEFT JOIN article_translations fallback ON fallback.article_id=a.id AND fallback.language='ar' " +
          "WHERE a.status='published' AND a.slug=? " +
          "AND (selected.article_id IS NOT NULL OR fallback.article_id IS NOT NULL) LIMIT 1"
        ).bind(language,slug).first();
        if (!article) return json({error:"article_not_found"},404,corsOrigin);
        return json({article},200,corsOrigin);
      }
      const rawLimit=Number.parseInt(url.searchParams.get("limit")||"30",10);
      const limit=Number.isFinite(rawLimit)?Math.min(Math.max(rawLimit,1),50):30;
      const categoryFilter=categorySlug?" AND c.slug = ?":"";
      const sql=
        "SELECT a.id,a.slug,a.is_breaking,a.is_featured,a.published_at,"+
        "c.slug AS category_slug,c.name_ar AS category_ar,c.name_fr AS category_fr,"+
        "COALESCE(selected.title,fallback.title) AS title,"+
        "COALESCE(selected.excerpt,fallback.excerpt) AS excerpt,"+
        "COALESCE(selected.language,fallback.language) AS content_language "+
        "FROM articles a LEFT JOIN categories c ON c.id=a.category_id "+
        "LEFT JOIN article_translations selected ON selected.article_id=a.id AND selected.language=? "+
        "LEFT JOIN article_translations fallback ON fallback.article_id=a.id AND fallback.language='ar' "+
        "WHERE a.status='published' AND (selected.article_id IS NOT NULL OR fallback.article_id IS NOT NULL)"+
        categoryFilter+
        " ORDER BY a.is_breaking DESC,a.is_featured DESC,a.published_at DESC LIMIT ?";
      const query=env.DB.prepare(sql);
      const result=categorySlug?await query.bind(language,categorySlug,limit).all():await query.bind(language,limit).all();
      return json({articles:result.results||[]},200,corsOrigin);
    }

    if (url.pathname === "/api/admin/article" && request.method === "GET") {
      const staff = await authenticateStaff(request,env);
      if (staff.error) return json({error:staff.error},staff.status,corsOrigin);
      const id=url.searchParams.get("id");
      if (!id) return json({error:"article_id_required"},400,corsOrigin);
      const article=await env.DB.prepare(
        "SELECT id,slug,status,category_id,is_breaking,is_featured FROM articles WHERE id=? LIMIT 1"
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
      const where = allowed.includes(status) ? "WHERE a.status = ?" : "";
      const sql = "SELECT a.id, a.slug, a.status, a.category_id, a.is_breaking, a.is_featured, a.created_at, a.updated_at, a.published_at, " +
        "c.name_ar AS category_ar, c.name_fr AS category_fr, " +
        "(SELECT title FROM article_translations t WHERE t.article_id=a.id AND t.language='ar' LIMIT 1) AS title_ar, " +
        "(SELECT title FROM article_translations t WHERE t.article_id=a.id AND t.language='fr' LIMIT 1) AS title_fr " +
        "FROM articles a LEFT JOIN categories c ON c.id=a.category_id " + where +
        " ORDER BY COALESCE(a.published_at,a.created_at) DESC LIMIT 100";
      const query = env.DB.prepare(sql);
      const result = allowed.includes(status) ? await query.bind(status).all() : await query.all();
      return json({ articles: result.results || [] }, 200, corsOrigin);
    }

    if (adminArticleId && request.method === "GET" && !isArticleStatusPath) {
      const staff = await authenticateStaff(request, env);
      if (staff.error) return json({ error: staff.error }, staff.status, corsOrigin);
      const article = await env.DB.prepare(
        "SELECT id, slug, status, category_id, is_breaking, is_featured FROM articles WHERE id=? LIMIT 1"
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
      const statements = [
        env.DB.prepare("INSERT INTO articles (id,slug,category_id,status,is_breaking,is_featured,created_by,updated_by) VALUES (?,?,?,'draft',?,?,?,?)")
          .bind(id,slug,categoryId,payload.isBreaking?1:0,payload.isFeatured?1:0,staff.user.id,staff.user.id),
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
      const existing = await env.DB.prepare("SELECT id,slug,category_id FROM articles WHERE id=? LIMIT 1").bind(adminArticleId).first();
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
      const statements=[
        env.DB.prepare("UPDATE articles SET slug=?,category_id=?,is_breaking=?,is_featured=?,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
          .bind(slug,categoryId,payload.isBreaking?1:0,payload.isFeatured?1:0,staff.user.id,adminArticleId),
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
      const senior = ["super_admin","admin","chief_editor"];
      if ((nextStatus==="published" || nextStatus==="archived") && !staff.roles.some((role)=>senior.includes(role))) {
        return json({ error:"senior_editor_permission_required" },403,corsOrigin);
      }
      const exists = await env.DB.prepare("SELECT id FROM articles WHERE id=? LIMIT 1").bind(adminArticleId).first();
      if (!exists) return json({ error:"article_not_found" },404,corsOrigin);
      await env.DB.batch([
        env.DB.prepare("UPDATE articles SET status=?,published_at=CASE WHEN ?='published' THEN COALESCE(published_at,CURRENT_TIMESTAMP) ELSE NULL END,updated_by=?,updated_at=CURRENT_TIMESTAMP WHERE id=?")
          .bind(nextStatus,nextStatus,staff.user.id,adminArticleId),
        env.DB.prepare("INSERT INTO audit_logs (actor_user_id,action,entity_type,entity_id,details_json) VALUES (?,'article_status_changed','article',?,?)")
          .bind(staff.user.id,adminArticleId,JSON.stringify({status:nextStatus}))
      ]);
      return json({ok:true,id:adminArticleId,status:nextStatus},200,corsOrigin);
    }

    return json({ error: "not_found" }, 404, corsOrigin);
  }
};
