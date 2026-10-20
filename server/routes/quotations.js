// server/routes/quotations.js
const router = require('express').Router();
const prisma = require('../lib/prisma');
const { auth } = require('../middleware/auth');
const { calcTax } = require('../lib/tax');
const { generatePDF } = require('../lib/pdf');
const { sendQuotationEmail } = require('../lib/email');

async function getNextNum() {
  const counter = await prisma.counter.upsert({
    where: { id: 'global' },
    update: { value: { increment: 1 } },
    create: { id: 'global', value: 1 },
  });
  return counter.value;
}

router.get('/', auth, async (req, res) => {
  try {
    const { page = 1, limit = 20, branch, status } = req.query;
    const where = req.user.role === 'ADMIN' ? {} : { branch: req.user.branch };
    if (branch && req.user.role === 'ADMIN') where.branch = branch;
    if (status) where.status = status;
    const skip = (parseInt(page) - 1) * parseInt(limit);
    const take = parseInt(limit);
    const [quotations, total] = await Promise.all([
      prisma.quotation.findMany({ where, skip, take, orderBy: { globalNum: 'desc' }, include: { manager: { select: { name: true } } } }),
      prisma.quotation.count({ where }),
    ]);
    res.json({ quotations, total, page: parseInt(page), pages: Math.ceil(total / take) });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error' }); }
});

router.get('/stats', auth, async (req, res) => {
  try {
    const where = req.user.role === 'ADMIN' ? {} : { branch: req.user.branch };
    const [total, byBranch, recent] = await Promise.all([
      prisma.quotation.count({ where }),
      prisma.quotation.groupBy({ by: ['branch'], where, _count: true, _sum: { total: true } }),
      prisma.quotation.findMany({ where, take: 8, orderBy: { createdAt: 'desc' }, include: { manager: { select: { name: true } } } }),
    ]);
    res.json({ total, byBranch, recent });
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// Discount is entered per unit (unitDiscount) and multiplied by qty.
// discount = line discount (unitDiscount x qty), clamped to 0..line gross; total = gross - discount
function buildItems(items) {
  return items.map(i => {
    const qty = Number(i.qty) || 0, price = Number(i.price) || 0;
    const gross = qty * price;
    const unitDiscount = Math.min(Math.max(Number(i.unitDiscount) || 0, 0), price);
    const discount = i.unitDiscount !== undefined
      ? unitDiscount * qty
      : Math.min(Math.max(Number(i.discount) || 0, 0), gross); // older clients sent a line discount
    return { qty, desc: String(i.desc || ''), price, unitDiscount: i.unitDiscount !== undefined ? unitDiscount : (qty ? discount / qty : 0), discount, total: gross - discount };
  });
}

router.post('/', auth, async (req, res) => {
  try {
    const { clientName, clientAddr, clientEmail, clientPhone, taxMode, items, notes, quotationType, branch } = req.body;
    if (!clientName || !clientEmail || !taxMode || !Array.isArray(items) || !items.length)
      return res.status(400).json({ error: 'Missing required fields' });

    // Admin can override branch, managers use their own branch
    const quotationBranch = req.user.role === 'ADMIN' && branch ? branch : req.user.branch;

    const cleanItems = buildItems(items);
    const sub = cleanItems.reduce((s, i) => s + i.total, 0);
    const { sscl, vat, total } = calcTax(sub, taxMode);
    const globalNum = await getNextNum();

    const quotation = await prisma.quotation.create({
      data: {
        globalNum, branch: quotationBranch, managerId: req.user.id,
        clientName, clientAddr: clientAddr || null, clientEmail,
        clientPhone: clientPhone || null, taxMode,
        quotationType: quotationType || 'COMMON',
        items: cleanItems, subTotal: sub, vatAmount: vat, ssclAmount: sscl, total,
        notes: notes || null, status: 'DRAFT',
      },
      include: { manager: { select: { name: true } } },
    });
    res.json(quotation);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error: ' + e.message }); }
});

router.get('/:id', auth, async (req, res) => {
  try {
    const q = await prisma.quotation.findUnique({ where: { id: req.params.id }, include: { manager: { select: { name: true } } } });
    if (!q) return res.status(404).json({ error: 'Not found' });
    if (req.user.role !== 'ADMIN' && q.branch !== req.user.branch) return res.status(403).json({ error: 'Forbidden' });
    res.json(q);
  } catch (e) { res.status(500).json({ error: 'Server error' }); }
});

// PUT /quotations/:id — edit a saved quotation (keeps its number, status and download link)
router.put('/:id', auth, async (req, res) => {
  try {
    const existing = await prisma.quotation.findUnique({ where: { id: req.params.id } });
    if (!existing) return res.status(404).json({ error: 'Not found' });
    if (req.user.role !== 'ADMIN' && existing.branch !== req.user.branch) return res.status(403).json({ error: 'Forbidden' });

    const { clientName, clientAddr, clientEmail, clientPhone, taxMode, items, notes, quotationType, branch } = req.body;
    if (!clientName || !clientEmail || !taxMode || !Array.isArray(items) || !items.length)
      return res.status(400).json({ error: 'Missing required fields' });

    const cleanItems = buildItems(items);
    const sub = cleanItems.reduce((s, i) => s + i.total, 0);
    const { sscl, vat, total } = calcTax(sub, taxMode);

    const quotation = await prisma.quotation.update({
      where: { id: existing.id },
      data: {
        branch: req.user.role === 'ADMIN' && branch ? branch : existing.branch,
        clientName, clientAddr: clientAddr || null, clientEmail,
        clientPhone: clientPhone || null, taxMode,
        quotationType: quotationType || existing.quotationType,
        items: cleanItems, subTotal: sub, vatAmount: vat, ssclAmount: sscl, total,
        notes: notes || null,
      },
      include: { manager: { select: { name: true } } },
    });
    res.json(quotation);
  } catch (e) { console.error(e); res.status(500).json({ error: 'Server error: ' + e.message }); }
});

router.post('/:id/send', auth, async (req, res) => {
  try {
    const q = await prisma.quotation.findUnique({ where: { id: req.params.id } });
    if (!q) return res.status(404).json({ error: 'Not found' });
    if (req.user.role !== 'ADMIN' && q.branch !== req.user.branch) return res.status(403).json({ error: 'Forbidden' });
    const baseUrl = process.env.APP_URL || `${req.protocol}://${req.get('host')}`;
    const downloadUrl = `${baseUrl}/download/${q.downloadToken}`;
    const messageId = await sendQuotationEmail(q, downloadUrl);
    await prisma.quotation.update({ where: { id: q.id }, data: {
      status: q.status === 'VIEWED' ? 'VIEWED' : 'SENT', emailSentAt: new Date(),
      brevoMessageId: messageId, deliveryStatus: null, deliveryAt: null, deliveryNote: null,
    } });
    res.json({ ok: true, downloadUrl });
  } catch (e) { console.error(e); res.status(500).json({ error: 'Failed to send email: ' + e.message }); }
});

router.get('/:id/pdf', auth, async (req, res) => {
  try {
    const q = await prisma.quotation.findUnique({ where: { id: req.params.id }, include: { manager: { select: { name: true } } } });
    if (!q) return res.status(404).json({ error: 'Not found' });
    if (req.user.role !== 'ADMIN' && q.branch !== req.user.branch) return res.status(403).json({ error: 'Forbidden' });
    const pdf = await generatePDF(q);
    res.set({ 'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${q.branch === 'ISeven' ? 'iSeven-Mobiles' : 'iDealz'}-Quotation-${q.globalNum}.pdf"`, 'Content-Length': pdf.length });
    res.send(pdf);
  } catch (e) { console.error('PDF error:', e); res.status(500).json({ error: 'PDF generation failed: ' + e.message }); }
});

module.exports = router;

// DELETE /quotations/:id
router.delete('/:id', auth, async (req, res) => {
  try {
    const q = await prisma.quotation.findUnique({ where: { id: req.params.id } });
    if (!q) return res.status(404).json({ error: 'Not found' });
    if (req.user.role !== 'ADMIN' && q.branch !== req.user.branch)
      return res.status(403).json({ error: 'Forbidden' });
    await prisma.quotation.delete({ where: { id: req.params.id } });
    res.json({ ok: true });
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: 'Server error' });
  }
});
