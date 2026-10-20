// server/routes/public.js
const router = require('express').Router();
const prisma = require('../lib/prisma');
const fs = require('fs');
const { getBranch, shortLabel, phoneLine, termsFor, bankRows, logoPath } = require('../lib/branches');

const jwt = require('jsonwebtoken');

// Is this request from a logged-in staff member? (the app keeps its JWT in localStorage,
// which the download page can read because it is on the same site)
async function isStaff(req) {
  const t = (req.headers.authorization || '').replace('Bearer ', '');
  if (!t) return false;
  try {
    const { id } = jwt.verify(t, process.env.JWT_SECRET);
    return Boolean(await prisma.user.findUnique({ where: { id } }));
  } catch { return false; }
}

// POST /download/:token/track  { type: 'view' | 'download' }
router.post('/:token/track', async (req, res) => {
  try {
    const q = await prisma.quotation.findUnique({ where: { downloadToken: req.params.token } });
    if (!q) return res.status(404).json({ ok: false });
    if (await isStaff(req)) return res.json({ ok: true, counted: false, staff: true });
    const now = new Date();
    const data = req.body?.type === 'download'
      ? { downloadCount: { increment: 1 }, lastDownloadedAt: now }
      : { viewCount: { increment: 1 }, lastViewedAt: now, ...(q.firstViewedAt ? {} : { firstViewedAt: now }) };
    if (q.status === 'SENT') data.status = 'VIEWED';
    await prisma.quotation.update({ where: { id: q.id }, data });
    res.json({ ok: true, counted: true });
  } catch (e) { console.error('track error', e.message); res.json({ ok: false }); }
});

const logoCache = {};
function logoData(file) {
  if (!file) return null;
  if (logoCache[file] !== undefined) return logoCache[file];
  const p = logoPath(file);
  logoCache[file] = p ? 'data:image/png;base64,' + fs.readFileSync(p).toString('base64') : null;
  return logoCache[file];
}

router.get('/:token', async (req, res) => {
  try {
    const q = await prisma.quotation.findUnique({ where: { downloadToken: req.params.token } });
    if (!q) return res.status(404).send('<html><body style="font-family:sans-serif;text-align:center;padding:60px"><h2>Quotation not found</h2></body></html>');

    const items = typeof q.items === 'string' ? JSON.parse(q.items) : q.items;
    let sscl = 0, vat = 0, total = q.subTotal;
    if (q.taxMode === 'VAT18') { vat = q.subTotal * 0.18; total = q.subTotal + vat; }
    else if (q.taxMode === 'VAT18_SSCL25') { sscl = q.subTotal * 0.025; vat = (q.subTotal + sscl) * 0.18; total = q.subTotal + sscl + vat; }
    else if (q.taxMode === 'FLAT205') { total = q.subTotal * 1.205; }
    else if (q.taxMode === 'VAT_INCLUSIVE') { total = q.subTotal; vat = q.subTotal - q.subTotal / 1.18; }

    const b = getBranch(q.branch);
    const brand = b.brandInfo;
    const isCommon = !q.quotationType || q.quotationType === 'COMMON';
    // Only iSeven uses an image logo in the page/PDF; iDealz keeps its text header
    const logo = b.brand === 'iseven' ? logoData(brand.logoFile) : null;
    const ctx = {
      brandName: brand.name,
      tagline: brand.tagline,
      contact: [brand.email, brand.web].filter(Boolean).join('  |  '),
      socialLine: [...brand.socials.map(x => x[0]), brand.email, brand.web].filter(Boolean).join('  |  '),
      bank: bankRows(brand),
      payContact: [brand.email, b.waD].filter(Boolean).join('  |  '),
      terms: termsFor(brand),
      branchLabel: shortLabel(q.branch),
      showBranchLine: brand.showBranchLine !== false,
      addr: b.addr,
      phone: phoneLine(b),
      footer: (isCommon ? brand.commonBranches : [b.key]).map(getBranch).map(x => ({ name: x.label, addr: x.addr, ph: phoneLine(x) })),
      logo,
      filePrefix: brand.name.replace(/\s+/g, '-'),
    };
    const esc = v => String(v == null ? '' : v).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
    const safeJSON = o => JSON.stringify(o).replace(/</g, '\\u003c');
    const fmtRs = v => 'Rs. ' + parseFloat(v||0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2});

    res.set('Content-Type', 'text/html');
    res.send(`<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Quotation #${q.globalNum} - ${esc(brand.name)}</title>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js"></script>
  <script src="https://cdnjs.cloudflare.com/ajax/libs/jspdf-autotable/3.8.2/jspdf.plugin.autotable.min.js"></script>
  <style>
    *{box-sizing:border-box;margin:0;padding:0}
    body{font-family:'Segoe UI',Arial,sans-serif;background:#f2f2f0;min-height:100vh;display:flex;align-items:center;justify-content:center;padding:20px}
    .card{background:#fff;border-radius:12px;padding:36px;max-width:420px;width:100%;box-shadow:0 4px 20px rgba(0,0,0,0.08);text-align:center}
    .logo{font-size:26px;font-weight:700;color:#111;margin-bottom:3px}
    .tagline{font-size:9px;color:#999;letter-spacing:3px;text-transform:uppercase;margin-bottom:24px}
    .title{font-size:17px;font-weight:600;color:#111;margin-bottom:6px}
    .sub{font-size:12px;color:#888;margin-bottom:3px}
    .total{font-size:22px;font-weight:700;color:#111;margin:14px 0 24px}
    .btn{display:block;border:none;padding:13px 28px;border-radius:8px;font-size:15px;font-weight:600;width:100%;cursor:pointer;font-family:inherit;margin-bottom:10px;text-decoration:none;text-align:center}
    .btn-primary{background:#4a4a4a;color:#fff}
    .btn-primary:hover{background:#333}
    .note{font-size:11px;color:#888;margin-top:8px;min-height:16px}
    .note.success{color:#16a34a}
    .note.error{color:#dc2626}
    .divider{height:1px;background:#f0f0f0;margin:20px 0}
    .footer{font-size:11px;color:#888}
  </style>
</head>
<body>
  <div class="card">
    ${logo
      ? `<img src="${logo}" alt="${esc(brand.name)}" style="width:170px;height:auto;margin:0 auto 24px;display:block">`
      : `<div class="logo">${esc(brand.name)}</div>${brand.tagline ? `<div class="tagline">${esc(brand.tagline)}</div>` : '<div style="height:24px"></div>'}`}
    <div class="title">Quotation #${q.globalNum}</div>
    <div class="sub">${esc(ctx.branchLabel)} &nbsp;·&nbsp; ${new Date(q.createdAt).toLocaleDateString('en-GB')}</div>
    <div class="sub">Prepared for <strong>${esc(q.clientName)}</strong></div>
    <div class="total">${fmtRs(total)}</div>
    <a class="btn btn-primary" id="dlBtn" href="#">⬇ Download PDF</a>
    <div class="note" id="note">Tap the button to download your quotation</div>
    <div class="divider"></div>
    <div class="footer">${[brand.company, brand.email, brand.web].filter(Boolean).map(esc).join(' &nbsp;|&nbsp; ')}</div>
  </div>

<script>
const C = ${safeJSON(ctx)};
const q = ${safeJSON({ globalNum: q.globalNum, branch: q.branch, clientName: q.clientName, clientAddr: q.clientAddr, clientPhone: q.clientPhone, clientEmail: q.clientEmail, taxMode: q.taxMode, quotationType: q.quotationType, subTotal: q.subTotal, notes: q.notes, createdAt: q.createdAt, items, vat, sscl, total })};


function fmtRs(v) { return 'Rs. ' + parseFloat(v||0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2}); }

function buildPDF() {
  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ format: 'a4', unit: 'mm' });
  const ML = 10;
  let y = 15;

  if (C.logo) {
    doc.addImage(C.logo, 'PNG', ML, y-8, 42, 14.8);
  } else {
    doc.setFontSize(20).setFont('helvetica','bold').setTextColor(0,0,0).text(C.brandName, ML, y);
  }
  if (C.tagline) doc.setFontSize(7).setFont('helvetica','normal').setTextColor(120,120,120).text(C.tagline, ML, y+5);
  doc.setFontSize(8).setFont('helvetica','bold').setTextColor(50,50,50).text(C.addr, ML, y+11);
  doc.setFont('helvetica','normal').setTextColor(100,100,100).text(C.phone, ML, y+16).text(C.contact, ML, y+21);

  doc.setDrawColor(0).setLineWidth(0.6).rect(130, y-6, 70, 12);
  doc.setFontSize(14).setFont('helvetica','bold').setTextColor(0,0,0).text('QUOTATION', 165, y+1, {align:'center'});
  doc.setFontSize(8.5).setFont('helvetica','normal').setTextColor(80,80,80)
    .text('Quotation #  ' + q.globalNum, 200, y+10, {align:'right'})
    .text('Date:  ' + new Date(q.createdAt).toLocaleDateString('en-GB'), 200, y+15, {align:'right'});
  if (C.showBranchLine) doc.text('Branch:  ' + C.branchLabel, 200, y+20, {align:'right'});

  y += 30;
  doc.setLineWidth(0.6).setDrawColor(0).line(ML, y, 200, y);
  y += 4;
  doc.setFontSize(7).setFont('helvetica','normal').setTextColor(150,150,150).text('BILL TO', ML, y);
  y += 5;

  [['Company / Name', q.clientName], q.clientAddr?['Address',q.clientAddr]:null, q.clientPhone?['Phone',q.clientPhone]:null, ['Email',q.clientEmail]].filter(Boolean).forEach(([label, val]) => {
    doc.setFontSize(8).setFont('helvetica','normal').setTextColor(150,150,150).text(label, ML, y);
    doc.setFont('helvetica', label==='Company / Name'?'bold':'normal').setTextColor(30,30,30).text(String(val||''), ML+32, y);
    y += 5;
  });

  y += 3;
  doc.setLineWidth(0.3).setDrawColor(180,180,180).line(ML, y, 200, y);
  y += 5;

  const hasDisc = q.items.some(it => Number(it.discount) > 0);
  const n2 = v => Number(v||0).toLocaleString('en-LK',{minimumFractionDigits:2,maximumFractionDigits:2});
  doc.autoTable({
    startY: y,
    head: [hasDisc ? ['QTY','DESCRIPTION','UNIT PRICE','BEFORE DISCOUNT','DISCOUNT','AFTER DISCOUNT'] : ['QTY','DESCRIPTION','UNIT PRICE','TOTAL']],
    body: q.items.map(it => {
      if (!hasDisc) return [it.qty, it.desc, n2(it.price), n2(it.total)];
      const disc = Number(it.discount) || 0, qty = Number(it.qty) || 0;
      const after = n2(it.total) + (disc > 0 && qty > 1 ? '\\n' + n2(it.total / qty) + ' each' : '');
      const unitD = Number(it.unitDiscount) || (qty ? disc / qty : 0);
      const discCell = disc > 0 ? '- ' + n2(disc) + (qty > 1 ? '\\n' + n2(unitD) + ' x ' + qty : '') : '-';
      return [it.qty, it.desc, n2(it.price), n2(qty * (Number(it.price) || 0)), discCell, after];
    }),
    didParseCell: d => {
      if (!hasDisc || d.section !== 'body') return;
      if (d.column.index === 4 && d.cell.raw !== '-') d.cell.styles.textColor = [185,28,28];
      if (d.column.index === 5) d.cell.styles.fontStyle = 'bold';
    },
    headStyles: { fillColor:[74,74,74], textColor:255, fontStyle:'bold', fontSize: hasDisc ? 7.5 : 8.5 },
    bodyStyles: { fontSize:8.5, textColor:[30,30,30] },
    alternateRowStyles: { fillColor:[249,249,249] },
    columnStyles: hasDisc
      ? { 0:{halign:'center',cellWidth:12}, 1:{cellWidth:54}, 2:{halign:'right',cellWidth:28}, 3:{halign:'right',cellWidth:32}, 4:{halign:'right',cellWidth:30}, 5:{halign:'right',cellWidth:34} }
      : { 0:{halign:'center',cellWidth:14}, 1:{cellWidth:100}, 2:{halign:'right',cellWidth:38}, 3:{halign:'right',cellWidth:38} },
    margin: { left:ML, right:10 },
    styles: { lineColor:[220,220,220], lineWidth:0.2 },
  });

  y = doc.lastAutoTable.finalY + 8;
  doc.setFontSize(8.5).setFont('helvetica','bold').setTextColor(50,50,50).text('PAYMENT DETAILS', ML, y);
  y += 5;
  if (C.bank) {
    C.bank.forEach(([label,val]) => {
      doc.setFontSize(8).setFont('helvetica','normal').setTextColor(150,150,150).text(label, ML, y);
      doc.setFont('helvetica', label==='Account Name'?'bold':'normal').setTextColor(50,50,50).text(val, ML+28, y);
      y += 4.5;
    });
  } else {
    doc.setFontSize(8).setFont('helvetica','normal').setTextColor(90,90,90)
      .text('Please contact us for payment details:', ML, y).text(C.payContact, ML, y+4.5);
    y += 9;
  }

  let ty = doc.lastAutoTable.finalY + 8;
  const grossTotal = q.items.reduce((s,it) => s + (Number(it.qty)||0)*(Number(it.price)||0), 0);
  const discTotal = q.items.reduce((s,it) => s + (Number(it.discount)||0), 0);
  const TX = hasDisc ? 120 : 145;
  [hasDisc?['Total Before Discount',fmtRs(grossTotal)]:null, hasDisc?['Total Discount','- '+fmtRs(discTotal),[185,28,28]]:null, [hasDisc?'Sub Total (After Discount)':'Sub Total',fmtRs(q.subTotal)], q.taxMode==='VAT18_SSCL25'?['SSCL 2.5%',fmtRs(q.sscl)]:null, (q.taxMode==='VAT18'||q.taxMode==='VAT18_SSCL25')?['VAT 18%',fmtRs(q.vat)]:null, q.taxMode==='FLAT205'?['Tax 20.5%',fmtRs(q.total-q.subTotal)]:null, q.taxMode==='VAT_INCLUSIVE'?['Incl. VAT',fmtRs(q.vat)]:null].filter(Boolean).forEach(([label,val,col]) => {
    doc.setFontSize(8.5).setFont('helvetica','normal').setTextColor(...(col||[100,100,100])).text(label, TX, ty);
    doc.setTextColor(...(col||[30,30,30])).text(val, 200, ty, {align:'right'});
    ty += 5;
  });
  ty += 2;
  doc.setFillColor(74,74,74).rect(130, ty, 70, 9, 'F');
  doc.setFontSize(10).setFont('helvetica','bold').setTextColor(255,255,255).text('TOTAL', 133, ty+6.5).text(fmtRs(q.total), 198, ty+6.5, {align:'right'});
  ty += 15;
  y = Math.max(y, ty);

  if (q.notes) { doc.setFontSize(8).setFont('helvetica','bold').setTextColor(80,80,80).text('Notes:  ' + q.notes, ML, y); y += 8; }

  doc.setDrawColor(180).setLineWidth(0.3).rect(ML, y, 190, 24);
  y += 5;
  doc.setFontSize(8).setFont('helvetica','bold').setTextColor(50,50,50).text('TERMS & CONDITIONS', ML+2, y);
  y += 4;
  doc.setFont('helvetica','normal').setTextColor(100,100,100);
  C.terms.forEach(t => { doc.setFontSize(7.5).text('•  ' + t, ML+2, y); y += 4; });
  y += 8;

  doc.setLineWidth(0.3).setDrawColor(200).line(ML, y, 200, y);
  y += 5;
  const colW = 190 / C.footer.length;
  C.footer.forEach((br,i) => {
    const cx = ML + i*colW + colW/2;
    doc.setFontSize(7.5).setFont('helvetica','bold').setTextColor(30,30,30).text(br.name, cx, y, {align:'center'});
    doc.setFont('helvetica','normal').setTextColor(100,100,100).setFontSize(7).text(br.addr, cx, y+4, {align:'center'}).text(br.ph, cx, y+8, {align:'center'});
  });
  y += 16;
  doc.setFontSize(7).setFont('helvetica','normal').setTextColor(120,120,120)
    .text(C.socialLine, 105, y, {align:'center'});
  y += 4;
  doc.text('** System Generated Quotation  |  Best Prices Today Only  |  Stock Subject to Availability', 105, y, {align:'center'});

  return doc;
}

// Record a customer view / download (staff who are logged in are not counted;
// link-preview bots that don't run JavaScript are not counted either)
function track(type) {
  try {
    const t = localStorage.getItem('token');
    fetch(location.pathname.replace(/\\/$/, '') + '/track', {
      method: 'POST', keepalive: true,
      headers: Object.assign({ 'Content-Type': 'application/json' }, t ? { Authorization: 'Bearer ' + t } : {}),
      body: JSON.stringify({ type: type }),
    }).catch(function(){});
  } catch (e) {}
}
track('view');

// Set up download button on click (works on all devices including iOS)
document.getElementById('dlBtn').addEventListener('click', function(e) {
  e.preventDefault();
  const note = document.getElementById('note');
  const btn = document.getElementById('dlBtn');
  note.textContent = 'Generating PDF...';
  note.className = 'note';

  try {
    const doc = buildPDF();
    const filename = C.filePrefix + '-Quotation-' + q.globalNum + '.pdf';

    // Use blob URL — works on iOS, Android and Desktop
    const blob = doc.output('blob');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.target = '_blank'; // helps on iOS
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 5000);

    track('download');
    note.textContent = '✓ PDF ready! Check your Downloads or Files app.';
    note.className = 'note success';
  } catch(e) {
    note.textContent = 'Error: ' + e.message;
    note.className = 'note error';
  }
});
</script>
</body>
</html>`);
  } catch (e) {
    console.error(e);
    res.status(500).send('Error loading quotation.');
  }
});

module.exports = router;
