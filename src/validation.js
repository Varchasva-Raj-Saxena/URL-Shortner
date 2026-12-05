const { z } = require('zod');

const createUrlSchema = z.object({
  url: z.string().trim().min(1).max(2048).url(),
  alias: z.string().trim().regex(/^[A-Za-z0-9]{1,8}$/).optional(),
  expiresAt: z.string().datetime({ offset: true }).optional().or(z.literal(''))
}).strict();

function parseHttpUrl(value) {
  const parsed = new URL(value);
  if (!['http:', 'https:'].includes(parsed.protocol) || !parsed.hostname) return null;
  return parsed.toString();
}

module.exports = { createUrlSchema, parseHttpUrl };
