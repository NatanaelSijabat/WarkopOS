import type { MiddlewareHandler } from 'hono';
import { z } from 'zod';

const loginSchema = z.object({
  user: z.object({ id: z.string(), name: z.string(), email: z.string() }),
  memberships: z.array(z.object({ tenantId: z.string(), role: z.string() })),
  tenantId: z.string(),
  role: z.string(),
});
const menuSchema = z.object({
  table: z.object({ displayName: z.string() }),
  business: z.object({ name: z.string(), timezone: z.string() }),
  categories: z.array(z.object({ id: z.string(), items: z.array(z.object({ id: z.string() })) })),
});
const orderStatusSchema = z.object({
  order: z.object({ orderNumber: z.string(), status: z.string() }),
  businessTimezone: z.string(),
});
const billsSchema = z.object({ bills: z.array(z.object({ sessionId: z.string(), balance: z.number() })) });
const salesSchema = z.object({ collected: z.number(), timezone: z.string(), transactionCount: z.number() });
const auditSchema = z.object({ logs: z.array(z.object({ id: z.string(), action: z.string() })) });

const rules: Array<{ method: string; path: RegExp; schema: z.ZodTypeAny }> = [
  { method: 'POST', path: /^\/api\/auth\/login$/, schema: loginSchema },
  { method: 'GET', path: /^\/api\/public\/tables\/[^/]+\/menu$/, schema: menuSchema },
  { method: 'GET', path: /^\/api\/public\/orders\/[^/]+$/, schema: orderStatusSchema },
  { method: 'GET', path: /^\/api\/cashier\/bills$/, schema: billsSchema },
  { method: 'GET', path: /^\/api\/owner\/reports\/sales$/, schema: salesSchema },
  { method: 'GET', path: /^\/api\/owner\/audit$/, schema: auditSchema },
];

/** Validates successful JSON responses for the contract-critical endpoints. */
export const responseValidationMiddleware: MiddlewareHandler = async (c, next) => {
  await next();
  if (c.res.status < 200 || c.res.status >= 300) return;
  const rule = rules.find((item) => item.method === c.req.method && item.path.test(c.req.path));
  if (!rule) return;
  try {
    const payload: unknown = await c.res.clone().json();
    const parsed = rule.schema.safeParse(payload);
    if (!parsed.success) {
      console.error(
        `[${c.get('requestId') ?? 'unknown'}] response contract violation`,
        rule.path.source,
        parsed.error.flatten(),
      );
      c.res = c.json(
        {
          error: {
            code: 'RESPONSE_CONTRACT_ERROR',
            message: 'Response did not match the published contract',
            requestId: c.get('requestId') ?? 'unknown',
          },
        },
        500,
      );
    }
  } catch {
    // Non-JSON responses are handled by the client error contract.
  }
};
