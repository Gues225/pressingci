import type { IncomingMessage, ServerResponse } from "node:http";
import { app } from "../server/dist/app";
import { ensureDatabaseReady } from "../server/dist/bootstrap";

// One Vercel Function handles every /api/* request. Express keeps owning the
// routes (and all their security middleware) — this file only makes sure the
// Turso schema + bootstrap data exist before the first query on a cold start.
//
// The Vercel Node runtime passes real Node (req, res) objects, so Express can
// be invoked directly as a request listener. `serverless-http` is deliberately
// NOT used here: its only providers are AWS Lambda and Azure, and its AWS
// handler expects an event/context pair — with (req, res) it never ends the
// response and the invocation times out.
export default async function handler(req: IncomingMessage, res: ServerResponse): Promise<void> {
  await ensureDatabaseReady();
  await new Promise<void>((resolve, reject) => {
    res.on("finish", resolve);
    res.on("close", resolve);
    res.on("error", reject);
    app(req, res);
  });
}
