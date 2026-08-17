import { Router } from "express";
import { z } from "zod";
import { prisma } from "../prisma";
import { authenticate } from "../middleware/auth";

const router = Router();
router.use(authenticate);

const paymentSchema = z.object({
  orderId: z.string().min(1),
  amount: z.number().positive(),
  method: z.enum(["ESPECES", "CARTE", "MOBILE_MONEY"]),
});

router.post("/", async (req, res) => {
  const parsed = paymentSchema.safeParse(req.body);
  if (!parsed.success) return res.status(400).json({ error: parsed.error.flatten() });
  const payment = await prisma.payment.create({ data: parsed.data });
  res.status(201).json(payment);
});

router.get("/order/:orderId", async (req, res) => {
  const payments = await prisma.payment.findMany({
    where: { orderId: req.params.orderId },
    orderBy: { createdAt: "desc" },
  });
  res.json(payments);
});

export default router;
