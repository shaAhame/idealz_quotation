// server/lib/pdf.js - PDFKit (no browser needed)
const PDFDocument = require('pdfkit');
const { calcTax, TAX_LABELS } = require('./tax');
const fs = require('fs');
const path = require('path');

const BRANCHES = {
  Prime:   { addr: 'No. 86, Galle Road, Colombo 04',   waD: '0777 243 243', phD: '0112 556 565' },
  Marino:  { addr: '590-9A, Marino Mall, Colombo 03',   waD: '0777 656 565', phD: '0112 585 758' },
  Liberty: { addr: '01-64, Liberty Plaza, Colombo 03',  waD: '0777 655 565', phD: '0112 575 357' },
};

function fmtRs(v) {
  return 'Rs. ' + parseFloat(v || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function buildHTML(q) { return ''; } // unused but exported for compatibility

async function generatePDF(q) {
  return new Promise((resolve, reject) => {
    try {
      const b = BRANCHES[q.branch] || BRANCHES.Prime;
      const items = typeof q.items === 'string' ? JSON.parse(q.items) : q.items;
      const sub = q.subTotal;
      const { sscl, vat, total } = calcTax(sub, q.taxMode);
      const isCommon = !q.quotationType || q.quotationType === 'COMMON';

      const doc = new PDFDocument({ size: 'A4', margin: 40 });
      const buffers = [];
      doc.on('data', d => buffers.push(d));
      doc.on('end', () => resolve(Buffer.concat(buffers)));
      doc.on('error', reject);

      const W = 515;
      const ML = 40;

      // Find logo
      const logoPath = [
        path.join(__dirname, '../../client/public/logo.png'),
        path.join(__dirname, '../../client/dist/logo.png'),
      ].find(p => { try { return fs.existsSync(p); } catch { return false; } });

      // HEADER
      if (logoPath) {
        doc.image(logoPath, ML, 40, { width: 100, height: 40, fit: [100, 40] });
      } else {
        doc.fontSize(22).font('Helvetica-Bold').fillColor('#111').text('iDealz', ML, 40);
      }
      doc.fontSize(7).font('Helvetica').fillColor('#888').text("THE FUTURE'S BRIGHT", ML, 86);
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#333').text(b.addr, ML, 97);
      doc.fontSize(8).font('Helvetica').fillColor('#666')
        .text(b.waD + '  |  ' + b.phD, ML, 108)
        .text('info@idealz.lk  |  www.idealz.lk', ML, 118);

      // QUOTATION box top right
      doc.rect(370, 38, 185, 32).stroke('#000');
      doc.fontSize(16).font('Helvetica-Bold').fillColor('#000').text('QUOTATION', 373, 46, { width: 179, align: 'center' });
      doc.fontSize(9).font('Helvetica').fillColor('#444')
        .text('Quotation #  ' + q.globalNum, 370, 78, { width: 185, align: 'right' })
        .text('Date:  ' + new Date(q.createdAt).toLocaleDateString('en-GB'), 370, 91, { width: 185, align: 'right' })
        .text('Branch:  iDealz ' + q.branch, 370, 104, { width: 185, align: 'right' });

      let y = 135;

      // BILL TO
      doc.moveTo(ML, y).lineTo(555, y).lineWidth(2).stroke('#000');
      y += 8;
      doc.fontSize(7.5).font('Helvetica').fillColor('#888').text('BILL TO', ML, y);
      y += 12;

      const billFields = [
        ['Company / Name', q.clientName],
        q.clientAddr ? ['Address', q.clientAddr] : null,
        q.clientPhone ? ['Phone', q.clientPhone] : null,
        ['Email', q.clientEmail],
      ].filter(Boolean);

      billFields.forEach(([label, val]) => {
        doc.fontSize(9).font('Helvetica').fillColor('#888').text(label, ML, y, { width: 100 });
        doc.fontSize(9).font(label === 'Company / Name' ? 'Helvetica-Bold' : 'Helvetica').fillColor('#111').text(String(val || ''), ML + 105, y, { width: 410 });
        y += 14;
      });

      y += 4;
      doc.moveTo(ML, y).lineTo(555, y).lineWidth(0.5).stroke('#ccc');
      y += 10;

      // ITEMS TABLE
      const colX = [ML, ML + 50, ML + 350, ML + 430];
      const colW = [45, 300, 80, 80];

      doc.rect(ML, y, W, 22).fill('#4a4a4a');
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#fff')
        .text('QTY',         colX[0], y + 7, { width: colW[0], align: 'center' })
        .text('DESCRIPTION', colX[1], y + 7, { width: colW[1] })
        .text('UNIT PRICE',  colX[2], y + 7, { width: colW[2], align: 'right' })
        .text('TOTAL',       colX[3], y + 7, { width: colW[3], align: 'right' });
      y += 22;

      items.forEach((it, i) => {
        const rowH = 20;
        if (i % 2 === 1) doc.rect(ML, y, W, rowH).fill('#f9f9f9');
        doc.fontSize(8.5).font('Helvetica').fillColor('#111')
          .text(String(it.qty),  colX[0], y + 6, { width: colW[0], align: 'center' })
          .text(String(it.desc), colX[1], y + 6, { width: colW[1] })
          .text(Number(it.price).toLocaleString('en-LK', { minimumFractionDigits: 2 }), colX[2], y + 6, { width: colW[2], align: 'right' })
          .text(Number(it.total).toLocaleString('en-LK', { minimumFractionDigits: 2 }), colX[3], y + 6, { width: colW[3], align: 'right' });
        doc.moveTo(ML, y + rowH).lineTo(555, y + rowH).lineWidth(0.3).stroke('#ddd');
        y += rowH;
      });

      y += 14;
      const payY = y;

      // PAYMENT DETAILS
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#333').text('PAYMENT DETAILS', ML, y);
      y += 13;
      [
        ['Account Name', 'IDEALZ LANKA (PVT) LIMITED'],
        ['Account No',   '0010428116001'],
        ['Bank',         'AMANA BANK'],
        ['Branch',       'PETTAH'],
        ['SWIFT Code',   'AMNALKLX'],
      ].forEach(([label, val]) => {
        doc.fontSize(8).font('Helvetica').fillColor('#888').text(label, ML, y, { width: 80 });
        doc.fontSize(8).font(label === 'Account Name' ? 'Helvetica-Bold' : 'Helvetica').fillColor('#333').text(val, ML + 85, y);
        y += 12;
      });

      // TOTALS right side
      let ty = payY;
      const totLines = [
        ['Sub Total', fmtRs(sub)],
        q.taxMode === 'VAT18_SSCL25' ? ['SSCL 2.5%', fmtRs(sscl)] : null,
        (q.taxMode === 'VAT18' || q.taxMode === 'VAT18_SSCL25') ? ['VAT 18%', fmtRs(vat)] : null,
        q.taxMode === 'FLAT205' ? ['Tax 20.5%', fmtRs(total - sub)] : null,
        q.taxMode === 'VAT_INCLUSIVE' ? ['Incl. VAT', fmtRs(vat)] : null,
      ].filter(Boolean);

      totLines.forEach(([label, val]) => {
        doc.fontSize(8.5).font('Helvetica').fillColor('#555').text(label, 350, ty, { width: 100 });
        doc.fillColor('#111').text(val, 350, ty, { width: 205, align: 'right' });
        ty += 13;
      });

      ty += 4;
      doc.rect(350, ty, 205, 24).fill('#4a4a4a');
      doc.fontSize(11).font('Helvetica-Bold').fillColor('#fff')
        .text('TOTAL', 355, ty + 7)
        .text(fmtRs(total), 355, ty + 7, { width: 195, align: 'right' });
      ty += 30;

      y = Math.max(y, ty) + 12;

      // NOTES (manual bullet points - split by * or newline)
      if (q.notes) {
        const noteLines = q.notes.split(/[\n\*]/).map(s => s.trim()).filter(Boolean);
        const notesHeight = 20 + noteLines.length * 14;
        doc.rect(ML, y, W, notesHeight).stroke('#ccc');
        y += 7;
        doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#333').text('NOTES', ML + 4, y);
        y += 12;
        noteLines.forEach(line => {
          doc.fontSize(8).font('Helvetica').fillColor('#555').text('•  ' + line, ML + 4, y, { width: W - 8 });
          y += 13;
        });
        y += 10;
      }

      // TERMS & CONDITIONS (fixed bullet points)
      const termsLines = [
        'This quotation is valid only on the date of issue and subjected to availability of stock.',
        'Please write the cheques in favour of "iDealz Lanka (Pvt) Limited".',
        'Please note that the Goods will be dispatched after the cheque realization only.',
      ];
      const termsHeight = 20 + termsLines.length * 14;
      doc.rect(ML, y, W, termsHeight).stroke('#ccc');
      y += 7;
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#333').text('TERMS & CONDITIONS', ML + 4, y);
      y += 12;
      termsLines.forEach(t => {
        doc.fontSize(8).font('Helvetica').fillColor('#555').text('•  ' + t, ML + 4, y, { width: W - 8 });
        y += 13;
      });
      y += 12;

      // FOOTER
      doc.moveTo(ML, y).lineTo(555, y).lineWidth(0.5).stroke('#ccc');
      y += 8;

      if (isCommon) {
        const brs = [
          { name: 'iDealz Prime',        addr: 'No. 86, Galle Road, Colombo 04',   wa: '0777 243 243', ph: '0112 556 565' },
          { name: 'iDealz Marino Mall',   addr: '590-9A, Marino Mall, Colombo 03',  wa: '0777 656 565', ph: '0112 585 758' },
          { name: 'iDealz Liberty Plaza', addr: '01-64, Liberty Plaza, Colombo 03', wa: '0777 655 565', ph: '0112 575 357' },
        ];
        const bw = W / 3;
        brs.forEach((br, i) => {
          const bx = ML + i * bw;
          doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#111').text(br.name, bx, y, { width: bw - 4, align: 'center' });
          doc.fontSize(7.5).font('Helvetica').fillColor('#555')
            .text(br.addr, bx, y + 11, { width: bw - 4, align: 'center' })
            .text(br.wa + '  |  ' + br.ph, bx, y + 21, { width: bw - 4, align: 'center' });
        });
      } else {
        doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#111').text('iDealz ' + q.branch, ML, y, { width: W, align: 'center' });
        doc.fontSize(7.5).font('Helvetica').fillColor('#555')
          .text(b.addr, ML, y + 11, { width: W, align: 'center' })
          .text(b.waD + '  |  ' + b.phD, ML, y + 21, { width: W, align: 'center' });
      }

      y += 36;
      doc.moveTo(ML, y).lineTo(555, y).lineWidth(0.3).stroke('#eee');
      y += 6;
      doc.fontSize(7.5).font('Helvetica').fillColor('#888')
        .text('Instagram  |  Facebook  |  TikTok  |  info@idealz.lk  |  www.idealz.lk', ML, y, { width: W, align: 'center' });
      y += 11;
      doc.fontSize(7).fillColor('#aaa')
        .text('** System Generated Quotation  |  Best Prices Today Only  |  Stock Subject to Availability', ML, y, { width: W, align: 'center' });

      doc.end();
    } catch (e) {
      reject(e);
    }
  });
}

module.exports = { generatePDF, buildHTML };
