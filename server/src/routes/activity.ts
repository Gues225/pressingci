import { Router } from "express";
import { prisma } from "../prisma";
import { authenticate, authorize } from "../middleware/auth";

const router = Router();
// Admin-only, not Admin+Gérant like the accounting export — this can
// surface individual employees' mistakes and failed-login attempts, which
// feels closer to an HR/security concern than routine bookkeeping.
router.use(authenticate, authorize("ADMIN"));

router.get("/", async (req, res) => {
  const entityType = typeof req.query.entityType === "string" ? req.query.entityType : undefined;
  const employeeId = typeof req.query.employeeId === "string" ? req.query.employeeId : undefined;
  const from = typeof req.query.from === "string" ? new Date(req.query.from) : undefined;
  const to = typeof req.query.to === "string" ? new Date(req.query.to) : undefined;

  const where = {
    entityType: entityType || undefined,
    employeeId: employeeId || undefined,
    createdAt: { gte: from, lte: to },
  };

  const page = Math.max(1, req.query.page ? Number(req.query.page) : 1);
  const pageSize = req.query.pageSize ? Math.min(Number(req.query.pageSize), 100) : 30;

  const [items, total] = await Promise.all([
    prisma.activityLog.findMany({
      where,
      include: { employee: { select: { id: true, name: true } } },
      orderBy: { createdAt: "desc" },
      skip: (page - 1) * pageSize,
      take: pageSize,
    }),
    prisma.activityLog.count({ where }),
  ]);

  res.json({ items, total, page, pageSize });
});

export default router;
