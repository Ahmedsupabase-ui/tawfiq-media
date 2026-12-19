const ORIGIN = "https://raw.githubusercontent.com/Ahmedsupabase-ui/tawfiq-media/gh-pages";

const MIME_TYPES = {
  html: "text/html; charset=utf-8",
  js: "text/javascript; charset=utf-8",
  mjs: "text/javascript; charset=utf-8",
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
  async fetch(request) {
    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method not allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" }
      });
    }

    const incoming = new URL(request.url);
    const path = incoming.pathname || "/";
    if (path.includes("..") || path.startsWith("/api/")) {
      return new Response("Not found", { status: 404 });
    }

    const assetPath = /\.[a-z0-9]+$/i.test(path) ? path : "/index.html";
    const extension = assetPath.split(".").pop().toLowerCase();
    const originUrl = ORIGIN + assetPath;

    try {
      const upstream = await fetch(originUrl, {
        method: request.method,
        headers: { Accept: "*/*" }
      });

      if (!upstream.ok) {
        return new Response(
          upstream.status === 404 ? "Not found" : "Site temporarily unavailable",
          {
            status: upstream.status === 404 ? 404 : 502,
            headers: {
              "Cache-Control": "no-store",
              "X-Tawfiq-Origin-Status": String(upstream.status)
            }
          }
        );
      }

      const headers = new Headers(upstream.headers);
      headers.set("Content-Type", MIME_TYPES[extension] || "application/octet-stream");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      headers.set("Cache-Control", assetPath.startsWith("/assets/")
        ? "public, max-age=3600"
        : "public, max-age=60");
      headers.set("X-Tawfiq-Site", "github-static-origin");

      return new Response(request.method === "HEAD" ? null : upstream.body, {
        status: 200,
        headers
      });
    } catch (error) {
      return new Response("Site origin fetch failed", {
        status: 502,
        headers: {
          "Cache-Control": "no-store",
          "X-Tawfiq-Worker-Error": String(error?.name || "Error")
        }
      });
    }
  }
};
