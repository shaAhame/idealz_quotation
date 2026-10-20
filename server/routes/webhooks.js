// server/routes/webhooks.js — Brevo transactional email events
// Brevo → Transactional → Settings → Webhooks, URL:
//   https://<app>/webhooks/brevo?token=<BREVO_WEBHOOK_TOKEN>
const router = require('express').Router();
const prisma = require('../lib/prisma');

const EVENT_STATUS = {
  delivered: 'DELIVERED',
  deferred: 'DEFERRED',
  soft_bounce: 'SOFT_BOUNCE',
  hard_bounce: 'BOUNCED',
  blocked: 'BLOCKED',
  invalid_email: 'INVALID',
  spam: 'SPAM',          // recipient marked it as spam
  error: 'ERROR',
};
// Never let a "softer" event overwrite a final outcome
const FINAL = new Set(['BOUNCED', 'BLOCKED', 'INVALID', 'SPAM']);

const strip = id => String(id || '').trim().replace(/^<|>$/g, '');

router.post('/brevo', async (req, res) => {
  const secret = process.env.BREVO_WEBHOOK_TOKEN;
  if (!secret || req.query.token !== secret) return res.status(401).json({ error: 'Unauthorized' });

  const events = Array.isArray(req.body) ? req.body : [req.body];
  for (const ev of events) {
    try {
      const status = EVENT_STATUS[ev?.event];
      const msgId = strip(ev?.['message-id'] || ev?.messageId);
      if (!status || !msgId) continue;

      const q = await prisma.quotation.findFirst({
        where: { OR: [{ brevoMessageId: msgId }, { brevoMessageId: `<${msgId}>` }] },
      });
      if (!q) continue;

      const cur = q.deliveryStatus;
      if (FINAL.has(cur) && status !== 'SPAM') continue;              // keep bounce/blocked/invalid
      if (cur === 'DELIVERED' && (status === 'DEFERRED' || status === 'SOFT_BOUNCE')) continue;

      await prisma.quotation.update({
        where: { id: q.id },
        data: {
          deliveryStatus: status,
          deliveryAt: Number(ev.ts_event) ? new Date(Number(ev.ts_event) * 1000) : new Date(),
          deliveryNote: ev.reason ? String(ev.reason).slice(0, 300) : null,
        },
      });
      console.log(`Brevo ${ev.event} for quotation #${q.globalNum}`);
    } catch (e) { console.error('Brevo webhook error:', e.message); }
  }
  res.json({ ok: true });
});

module.exports = router;
