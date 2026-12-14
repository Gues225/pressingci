import { prisma } from "./prisma";

interface LogActivityParams {
  employeeId?: string | null;
  /** Shop the action happened in. NULL for owner-level or anonymous events. */
  shopId?: string | null;
  action: string;
  entityType: string;
  entityId?: string | null;
  details?: string;
}

// Fire-and-forget by design: a failure to write an audit entry must never
// break the actual request it's describing (e.g. a client still gets
// created even if the log insert somehow fails) — the caller doesn't await
// error handling beyond this catch.
export async function logActivity(params: LogActivityParams) {
  try {
    await prisma.activityLog.create({ data: params });
  } catch (err) {
    console.error("Failed to write activity log entry", err);
  }
}
