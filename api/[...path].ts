import serverless from "serverless-http";
import { app } from "../server/dist/app";
import { ensureDatabaseReady } from "../server/dist/bootstrap";

// One Vercel Function handles every /api/* request. Express keeps owning the
// routes (and all their security middleware) — this file only adapts the
// request/response objects and makes sure the Turso schema + bootstrap data
// exist before the first query on a cold start.
const expressHandler = serverless(app);

export default async function handler(req: any, res: any): Promise<any> {
  await ensureDatabaseReady();
  return expressHandler(req, res);
}
