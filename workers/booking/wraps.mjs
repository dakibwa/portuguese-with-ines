/*
 * Embrulhos: a student's year as a wrapped present, at portuguesewithines.com/embrulho2026/<name>
 * (22 December 2026, Dan: "save them to a link portugues.com/name ... rather than when they log in",
 * "don't enable this until I say"). The site's `_worker.js` passes that address here.
 *
 * Each is one finished page, kept as it was made. It is closed until `opened`, and says 404 like any
 * wrong address. Its key (`?chave=`) opens it before that, for Inês to read it and write its last
 * line on the page itself. The page is code, so it runs in a sandbox: on the site's own address, but
 * with no way to reach a signed-in account.
 */
export const WRAP_PATH = /^\/wraps\/(20\d\d)\/([a-z0-9-]{1,40})(\.png)?$/;
/** Where a page leaves room for her words. */
const HERS = "[Inês escreve aqui]";
const MESSAGE_LIMIT = 400, SITE = "https://portuguesewithines.com";
/** Her words end up inside the page's own script and markup, so everything but plain writing is spelled out. */
const plain = (text) => text.replace(/[^\p{L}\p{N} .,:;!?()’-]/gu, (c) => (c === "\n" ? "<br>" : `&#${c.codePointAt(0)};`));
const missing = () => new Response("Not found.", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function handleWrap(request, env, url) {
  const [, year, slug, picture] = url.pathname.match(WRAP_PATH), key = url.searchParams.get("chave") ?? "";
  const wrap = await env.DB.prepare(`SELECT ${picture ? "picture" : "page, message"}, key = ?3 AS hers FROM wraps WHERE year = ?1 AND slug = ?2 AND (opened = 1 OR key = ?3)`)
    .bind(Number(year), slug, key).first();
  if (!wrap || (picture && !wrap.picture)) return missing();
  if (picture) return new Response(Uint8Array.from(atob(wrap.picture), (c) => c.charCodeAt(0)), { headers: { "Content-Type": "image/png", "Cache-Control": wrap.hers ? "no-store" : "public, max-age=86400" } });

  if (request.method === "POST") {
    if (!wrap.hers || Number(request.headers.get("Content-Length") || 0) > 8000) return missing();
    const message = String((await request.formData()).get("mensagem") ?? "").replace(/\r\n?/g, "\n").trim().slice(0, MESSAGE_LIMIT);
    await env.DB.prepare("UPDATE wraps SET message = ?, updated_at = ? WHERE year = ? AND slug = ? AND key = ?").bind(message, new Date().toISOString(), Number(year), slug, key).run();
    return new Response(null, { status: 303, headers: { Location: `?chave=${encodeURIComponent(key)}#mensagem`, "Cache-Control": "no-store" } });
  }

  const words = plain(wrap.message), line = wrap.hers
    ? `<form method="post" style="pointer-events:auto;display:grid;gap:10px;justify-items:start;margin:0"><textarea name="mensagem" rows="3" maxlength="${MESSAGE_LIMIT}" aria-label="A tua mensagem" placeholder="Escreve aqui, Inês" style="width:100%;font:inherit;line-height:1.5;color:inherit;background:#ffffff66;border:0;border-radius:18px;padding:12px 16px;resize:none">${words.replaceAll("<br>", "&#10;")}</textarea><button style="font:800 16px Montserrat,sans-serif;height:44px;padding:0 22px;border:0;border-radius:22px;background:#203E82;color:#FBF4E5;cursor:pointer">${wrap.message ? "Guardado. Mudar" : "Guardar"}</button></form>`
    : words;
  // With the key, the link's own preview needs it too.
  const page = (wrap.hers ? wrap.page.replace(/(property="og:image" content="[^"?]+)"/, (_, start) => `${start}?chave=${encodeURIComponent(key)}"`) : wrap.page).replaceAll(HERS, () => line);
  return new Response(page, { headers: {
    "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": `sandbox allow-scripts${wrap.hers ? " allow-forms" : ""}; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; font-src ${SITE}; img-src data:; form-action 'self' ${SITE}; frame-ancestors 'none'; base-uri 'none'`,
    "Cache-Control": wrap.hers ? "no-store" : "public, max-age=300",
    "Referrer-Policy": "no-referrer",
    "Strict-Transport-Security": "max-age=31536000; includeSubDomains",
    "X-Content-Type-Options": "nosniff",
    "X-Robots-Tag": "noindex, nofollow"
  } });
}
