// Turns a Node (req, res) request into a call to the team handler. Used by Vercel and by the local dev server.
const MAX_BODY = 4096;

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on("data", (c) => { size += c.length; if (size <= MAX_BODY) chunks.push(c); });
    req.on("end", () => (size > MAX_BODY ? reject(new Error("too large")) : resolve(Buffer.concat(chunks).toString("utf8"))));
    req.on("error", reject);
  });
}

export function toNodeListener(handle) {
  return async (req, res) => {
    const send = (status, json) => {
      res.statusCode = status;
      res.setHeader("Content-Type", "application/json; charset=utf-8");
      res.setHeader("Cache-Control", "no-store");
      res.end(JSON.stringify(json));
    };
    let body;
    try {
      body = req.body !== undefined ? req.body : await readBody(req); // some hosts parse the body already
      if (body && JSON.stringify(body).length > MAX_BODY * 2) return send(413, { error: "The request is too large." });
    } catch { return send(400, { error: "The request couldn't be read." }); }
    try {
      const out = await handle({ method: req.method, headers: req.headers, body });
      send(out.status, out.json);
    } catch { send(500, { error: "Something went wrong on the server. Try again." }); }
  };
}
