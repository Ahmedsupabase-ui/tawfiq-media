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
  async fetch(request, env) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", { status: 405, headers: { Allow: "GET, HEAD" } });
    }

    const url = new URL(request.url);
    const requestedPath = url.pathname || "/";
    const hasExtension = /\.[a-z0-9]+$/i.test(requestedPath);
    const assetPath = hasExtension ? requestedPath : "/index.html";
    const extension = assetPath.split(".").pop().toLowerCase();
    const assetUrl = new URL(assetPath + ".gz", url.origin);
    assetUrl.search = url.search;

    const assetRequest = new Request(assetUrl, {
      method: request.method,
      headers: { "Accept-Encoding": "identity" }
    });
    const assetResponse = await env.ASSETS.fetch(assetRequest);
    if (!assetResponse.ok) return assetResponse;

    const headers = new Headers(assetResponse.headers);
    headers.set("Content-Type", MIME_TYPES[extension] || "application/octet-stream");
    headers.set("Content-Encoding", "gzip");
    headers.set("Vary", "Accept-Encoding");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("Cache-Control", assetPath.startsWith("/assets/")
      ? "public, max-age=31536000, immutable"
      : "public, max-age=60");

    return new Response(request.method === "HEAD" ? null : assetResponse.body, {
      status: assetResponse.status,
      headers
    });
  }
};
