export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === "/__health") {
      return Response.json(
        { ok: true, platform: "cloudflare", app: "tawfiq-media" },
        { headers: { "Cache-Control": "no-store" } }
      );
    }

    if (request.method !== "GET" && request.method !== "HEAD") {
      return new Response("Method Not Allowed", {
        status: 405,
        headers: { Allow: "GET, HEAD" }
      });
    }

    return env.ASSETS.fetch(request);
  }
};
