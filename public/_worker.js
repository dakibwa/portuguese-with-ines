/* /embrulho2026/<name>, a student's wrapped year. `_routes.json` sends nothing else here: every other
   address is a plain file. The booking Worker keeps them and says which are open. For anything it
   doesn't know, or if it can't answer, this is the site's own "page not found". */
const KEPT = "https://ines-booking.dakibwa.workers.dev/wraps/2026/";

const worker = {
  async fetch(request, env) {
    const url = new URL(request.url), name = url.pathname.split("/")[2] ?? "", post = request.method === "POST";
    try {
      const wrap = await fetch(KEPT + encodeURIComponent(name) + url.search, {
        method: request.method, redirect: "manual",
        ...(post ? { body: await request.arrayBuffer(), headers: { "Content-Type": request.headers.get("Content-Type") ?? "" } } : {})
      });
      if (wrap.ok || wrap.status === 303) return wrap;
    } catch (error) {
      console.error("embrulho", String(error));
    }
    return env.ASSETS.fetch(new Request(url.origin + url.pathname));
  }
};
export default worker;
