// server/lib/pdf.js - PDFKit (no browser needed)
const PDFDocument = require('pdfkit');
const { calcTax, TAX_LABELS } = require('./tax');
const { getBranch, shortLabel, phoneLine, termsFor, bankRows, logoPath: findLogo } = require('./branches');

function fmtRs(v) {
  return 'Rs. ' + parseFloat(v || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function buildHTML(q) { return ''; } // unused but exported for compatibility

async function generatePDF(q) {
  return new Promise((resolve, reject) => {
    try {
      const b = getBranch(q.branch);
      const brand = b.brandInfo;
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

      const logoPath = findLogo(brand.logoFile);
      const contactLine = [brand.email, brand.web].filter(Boolean).join('  |  ');

      // HEADER
      if (logoPath) {
        const fit = b.brand === 'iseven' ? [125, 44] : [100, 40];
        doc.image(logoPath, ML, 40, { fit });
      } else {
        doc.fontSize(22).font('Helvetica-Bold').fillColor('#111').text(brand.name, ML, 40);
      }
      if (brand.tagline) doc.fontSize(7).font('Helvetica').fillColor('#888').text(brand.tagline, ML, 86);
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#333').text(b.addr, ML, 97);
      doc.fontSize(8).font('Helvetica').fillColor('#666')
        .text(phoneLine(b), ML, 108)
        .text(contactLine, ML, 118);

      // QUOTATION box top right
      doc.rect(370, 38, 185, 32).stroke('#000');
      doc.fontSize(16).font('Helvetica-Bold').fillColor('#000').text('QUOTATION', 373, 46, { width: 179, align: 'center' });
      doc.fontSize(9).font('Helvetica').fillColor('#444')
        .text('Quotation #  ' + q.globalNum, 370, 78, { width: 185, align: 'right' })
        .text('Date:  ' + new Date(q.createdAt).toLocaleDateString('en-GB'), 370, 91, { width: 185, align: 'right' });
      if (brand.showBranchLine !== false)
        doc.text('Branch:  ' + shortLabel(q.branch), 370, 104, { width: 185, align: 'right' });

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
      const hasDisc = items.some(it => Number(it.discount) > 0);
      const fmtN = v => Number(v || 0).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      // QTY | DESCRIPTION | UNIT PRICE | [DISCOUNT] | TOTAL
      const colX = hasDisc ? [ML, ML + 50, ML + 280, ML + 360, ML + 435] : [ML, ML + 50, ML + 350, null, ML + 430];
      const colW = hasDisc ? [45, 225, 75, 70, 75] : [45, 300, 80, null, 80];

      doc.rect(ML, y, W, 22).fill('#4a4a4a');
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#fff')
        .text('QTY',         colX[0], y + 7, { width: colW[0], align: 'center' })
        .text('DESCRIPTION', colX[1], y + 7, { width: colW[1] })
        .text('UNIT PRICE',  colX[2], y + 7, { width: colW[2], align: 'right' })
        .text('TOTAL',       colX[4], y + 7, { width: colW[4], align: 'right' });
      if (hasDisc) doc.text('DISCOUNT', colX[3], y + 7, { width: colW[3], align: 'right' });
      y += 22;

      items.forEach((it, i) => {
        doc.fontSize(8.5).font('Helvetica');
        const rowH = Math.max(20, doc.heightOfString(String(it.desc), { width: colW[1] }) + 12);
        if (i % 2 === 1) doc.rect(ML, y, W, rowH).fill('#f9f9f9');
        const disc = Number(it.discount) || 0;
        doc.fillColor('#111')
          .text(String(it.qty),  colX[0], y + 6, { width: colW[0], align: 'center' })
          .text(String(it.desc), colX[1], y + 6, { width: colW[1] })
          .text(fmtN(it.price), colX[2], y + 6, { width: colW[2], align: 'right' })
          .text(fmtN(it.total), colX[4], y + 6, { width: colW[4], align: 'right' });
        if (hasDisc) doc.fillColor(disc ? '#b91c1c' : '#999').text(disc ? '- ' + fmtN(disc) : '-', colX[3], y + 6, { width: colW[3], align: 'right' });
        doc.moveTo(ML, y + rowH).lineTo(555, y + rowH).lineWidth(0.3).stroke('#ddd');
        y += rowH;
      });

      y += 14;
      const payY = y;

      // PAYMENT DETAILS
      doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#333').text('PAYMENT DETAILS', ML, y);
      y += 13;
      const rows = bankRows(brand);
      if (rows) {
        rows.forEach(([label, val]) => {
          doc.fontSize(8).font('Helvetica').fillColor('#888').text(label, ML, y, { width: 80 });
          doc.fontSize(8).font(label === 'Account Name' ? 'Helvetica-Bold' : 'Helvetica').fillColor('#333').text(val, ML + 85, y);
          y += 12;
        });
      } else {
        doc.fontSize(8).font('Helvetica').fillColor('#555')
          .text('Please contact us for payment details:', ML, y, { width: 290 });
        y += 12;
        doc.text([brand.email, b.waD].filter(Boolean).join('  |  '), ML, y, { width: 290 });
        y += 12;
      }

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
      const termsLines = termsFor(brand);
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

      const footerKeys = (isCommon ? brand.commonBranches : [b.key]).map(getBranch);
      const bw = W / footerKeys.length;
      footerKeys.forEach((br, i) => {
        const bx = ML + i * bw;
        doc.fontSize(8.5).font('Helvetica-Bold').fillColor('#111').text(br.label, bx, y, { width: bw - 4, align: 'center' });
        doc.fontSize(7.5).font('Helvetica').fillColor('#555')
          .text(br.addr, bx, y + 11, { width: bw - 4, align: 'center' })
          .text(phoneLine(br), bx, y + 21, { width: bw - 4, align: 'center' });
      });

      y += 36;
      doc.moveTo(ML, y).lineTo(555, y).lineWidth(0.3).stroke('#eee');
      y += 6;
      doc.fontSize(7.5).font('Helvetica').fillColor('#888')
        .text([...brand.socials.map(s => s[0]), brand.email, brand.web].filter(Boolean).join('  |  '), ML, y, { width: W, align: 'center' });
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
