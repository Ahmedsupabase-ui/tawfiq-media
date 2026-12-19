const ORIGIN = "https://raw.githubusercontent.com/Ahmedsupabase-ui/tawfiq-media/gh-pages";
const MIME_TYPES = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  svg: "image/svg+xml",
  webp: "image/webp",
  png: "image/png",
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  ico: "image/x-icon",
  txt: "text/plain; charset=utf-8",
  xml: "application/xml; charset=utf-8",
  json: "application/json; charset=utf-8",
  webmanifest: "application/manifest+json"
};

export default {
  async fetch(request, env, ctx) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const url = new URL(request.url);
    const path = url.pathname || "/";
    if (path.startsWith("/api/") || path.includes("..")) {
      return new Response("Not found", { status: 404 });
    }

    const assetPath = /\.[a-z0-9]+$/i.test(path) ? path : "/index.html";
    const extension = assetPath.split(".").pop().toLowerCase();
    const cacheUrl = new URL(assetPath, "https://tawfiq-media-cache.invalid");
    const cacheKey = new Request(cacheUrl.toString(), { method: "GET" });
    const cache = caches.default;
    let response = await cache.match(cacheKey);

    if (!response) {
      const originUrl = ORIGIN + assetPath;
      const originResponse = await fetch(originUrl, {
        method: request.method,
        headers: { Accept: "*/*" },
        cf: { cacheTtl: assetPath.startsWith("/assets/") ? 31536000 : 60, cacheEverything: true }
      });
      if (!originResponse.ok) {
        return new Response(originResponse.status === 404 ? "Not found" : "Site temporarily unavailable", {
          status: originResponse.status === 404 ? 404 : 502,
          headers: { "Cache-Control": "no-store", "Retry-After": "60" }
        });
      }

      const headers = new Headers(originResponse.headers);
      headers.set("Content-Type", MIME_TYPES[extension] || "application/octet-stream");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      headers.set("Cache-Control", assetPath.startsWith("/assets/")
        ? "public, max-age=31536000, immutable"
        : "public, max-age=60");
      response = new Response(request.method === "HEAD" ? null : originResponse.body, {
        status: 200,
        headers
      });
      if (request.method === "GET") ctx.waitUntil(cache.put(cacheKey, response.clone()));
    }

    const headers = new Headers(response.headers);
    headers.set("Content-Type", MIME_TYPES[extension] || "application/octet-stream");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    return new Response(request.method === "HEAD" ? null : response.body, {
      status: response.status,
      headers
    });
  }
};
