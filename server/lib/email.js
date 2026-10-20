// server/lib/email.js
const { TAX_LABELS } = require('./tax');
const { getBranch, shortLabel, termsFor } = require('./branches');

const FALLBACK_SENDER = 'info@idealz.lk'; // already verified in Brevo

function fmtRs(v) {
  return 'Rs. ' + parseFloat(v).toLocaleString('en-LK', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

async function sendQuotationEmail(q, downloadUrl) {
  const br = getBranch(q.branch);
  const brand = br.brandInfo;
  const label = shortLabel(q.branch);
  const digits = s => (s || '').replace(/\D/g, '');
  const b = {
    addr: br.addr,
    wa: digits(br.waD).replace(/^0/, '94'), waDisp: br.waD,
    ph: digits(br.phD), phDisp: br.phD,
  };
  const appUrl = (process.env.APP_URL || '').replace(/\/$/, '');
  const F = "font-family:'DM Sans',Arial,sans-serif;";
  const logoUrl = brand.emailLogoUrl || (brand.emailLogoFile && appUrl ? `${appUrl}/${brand.emailLogoFile}` : null);
  const headerHtml = logoUrl
    ? `<img src="${logoUrl}" alt="${brand.name}" width="220" style="display:block;margin:0 auto;width:220px;height:auto;border:0">`
    : `<div style="${F}font-size:32px;font-weight:700;color:#ffffff;letter-spacing:-0.5px">${brand.name}</div>`;
  const taglineHtml = brand.tagline
    ? `<div style="display:inline-block;background:#1a1a1a;border:1px solid #333;border-radius:20px;padding:4px 14px;margin-top:8px">
      <span style="${F}font-size:10px;color:#888;letter-spacing:3px;text-transform:uppercase;font-weight:500">${brand.tagline}</span>
    </div>` : '';
  const termsHtml = termsFor(brand).map(t => `
      <tr>
        <td style="font-size:13px;color:#111;padding:4px 8px 4px 0;vertical-align:top;font-weight:700">•</td>
        <td style="${F}font-size:13px;color:#555;padding:4px 0;line-height:1.6">${t.replace(/"([^"]+)"/, '<span style="font-weight:600;color:#111">"$1"</span>')}</td>
      </tr>`).join('');
  const contactLinks = [
    `<a href="mailto:${brand.email}" style="color:#555;text-decoration:none">${brand.email}</a>`,
    brand.web ? `<a href="https://${brand.web}" style="color:#555;text-decoration:none">${brand.web}</a>` : null,
  ].filter(Boolean).join('\n          &nbsp;|&nbsp;\n          ');
  const socialHtml = brand.socials.length
    ? brand.socials.map(([n, u]) => `<a href="${u}" style="color:#888;text-decoration:none;margin:0 6px">${n}</a>`).join('\n      ')
    : `<span style="color:#888">${brand.name} &nbsp;|&nbsp; ${brand.email}</span>`;
  const tl = TAX_LABELS[q.taxMode];

  const html = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <link href="https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
</head>
<body style="margin:0;padding:0;background:#f2f2f0;font-family:'DM Sans',Arial,sans-serif">
<table width="100%" cellpadding="0" cellspacing="0" style="background:#f2f2f0;padding:32px 0">
<tr><td align="center">
<table width="580" cellpadding="0" cellspacing="0" style="background:#ffffff;border-radius:8px;overflow:hidden;box-shadow:0 2px 12px rgba(0,0,0,0.08)">

  <!-- HEADER -->
  <tr><td style="background:#0f0f0f;padding:30px 32px;text-align:center">
    ${headerHtml}
    ${taglineHtml}
  </td></tr>

  <!-- GREETING -->
  <tr><td style="padding:32px 32px 20px">
    <p style="font-family:'DM Sans',Arial,sans-serif;font-size:16px;color:#111;margin:0 0 14px;font-weight:500">Dear <span style="font-weight:700">${q.clientName}</span>,</p>
    <p style="font-family:'DM Sans',Arial,sans-serif;font-size:14px;color:#555;margin:0;line-height:1.7">
      Thank you for your inquiry. Please find your quotation from <span style="font-weight:600;color:#111">${label}</span> below.
      Click the button to download your quotation as a PDF.
    </p>
  </td></tr>

  <!-- DOWNLOAD BUTTON -->
  <tr><td style="padding:8px 32px 28px;text-align:center">
    <a href="${downloadUrl}" style="display:inline-block;background:#4a4a4a;color:#fff;text-decoration:none;padding:14px 40px;border-radius:6px;font-family:'DM Sans',Arial,sans-serif;font-size:14px;font-weight:600;letter-spacing:0.3px">
      Download Quotation PDF
    </a>
    <div style="margin-top:14px">
      <a href="${downloadUrl}" style="font-family:'DM Sans',Arial,sans-serif;font-size:12px;color:#4a4a4a;text-decoration:underline">
        Click here if button doesn't work
      </a>
    </div>
  </td></tr>

  <!-- DIVIDER -->
  <tr><td style="padding:0 32px"><div style="height:1px;background:#eeeeec"></div></td></tr>

  <!-- TERMS & CONDITIONS -->
  <tr><td style="padding:22px 32px">
    <div style="font-family:'DM Sans',Arial,sans-serif;font-size:12px;font-weight:700;color:#111;margin-bottom:12px;text-transform:uppercase;letter-spacing:0.8px">Terms &amp; Conditions</div>
    <table cellpadding="0" cellspacing="0" style="width:100%">${termsHtml}
    </table>
  </td></tr>

  <!-- DIVIDER -->
  <tr><td style="padding:0 32px"><div style="height:1px;background:#eeeeec"></div></td></tr>

  <!-- BRANCH CONTACT -->
  <tr><td style="padding:22px 32px">
    <div style="font-family:'DM Sans',Arial,sans-serif;font-size:12px;font-weight:700;color:#111;margin-bottom:12px;text-transform:uppercase;letter-spacing:0.8px">Contact Us</div>
    <table cellpadding="0" cellspacing="0" style="width:100%;background:#f7f7f5;border-radius:6px;overflow:hidden">
      <tr><td style="padding:16px 20px">
        <div style="font-family:'DM Sans',Arial,sans-serif;font-size:13px;font-weight:700;color:#111;margin-bottom:6px">${br.label}</div>
        <div style="font-family:'DM Sans',Arial,sans-serif;font-size:12px;color:#666;line-height:1.8">
          ${b.addr}<br>
          <a href="https://wa.me/${b.wa}" style="color:#111;text-decoration:none;font-weight:600">${b.waDisp}</a>
          &nbsp;(WhatsApp)${b.ph ? ` &nbsp;|&nbsp;
          <a href="tel:${b.ph}" style="color:#666;text-decoration:none">${b.phDisp}</a>` : ''}<br>
          ${contactLinks}
        </div>
      </td></tr>
    </table>
  </td></tr>

  <!-- FOOTER -->
  <tr><td style="background:#0f0f0f;padding:18px 32px;text-align:center">
    <div style="font-family:'DM Sans',Arial,sans-serif;font-size:11px;color:#666">
      ${socialHtml}
    </div>
  </td></tr>

</table>
</td></tr>
</table>
</body></html>`;

  const payload = {
    sender: { name: label, email: brand.email },
    replyTo: { email: brand.email, name: label },
    to: [{ email: q.clientEmail, name: q.clientName }],
    subject: `Quotation #${q.globalNum} from ${label} — ${q.clientName}`,
    htmlContent: html,
    trackClicks: false,
    trackOpens: false,
  };

  try {
    return await sendViaBrevo(payload);
  } catch (e) {
    // If the brand's own address isn't verified in Brevo yet, send from the
    // verified iDealz address instead; replies still go to the brand's inbox.
    if (brand.email === FALLBACK_SENDER || !/sender/i.test(e.message)) throw e;
    console.warn(`Sender ${brand.email} rejected by Brevo (${e.message}); retrying from ${FALLBACK_SENDER}`);
    return await sendViaBrevo({ ...payload, sender: { name: label, email: FALLBACK_SENDER } });
  }
}

async function sendViaBrevo(payload) {
  const response = await fetch('https://api.brevo.com/v3/smtp/email', {
    method: 'POST',
    headers: {
      'accept': 'application/json',
      'api-key': process.env.BREVO_API_KEY,
      'content-type': 'application/json',
    },
    body: JSON.stringify(payload),
  });

  if (!response.ok) {
    const err = await response.json().catch(() => ({}));
    throw new Error(err.message || JSON.stringify(err) || `Brevo HTTP ${response.status}`);
  }

  const result = await response.json();
  console.log('Email sent via Brevo API:', result.messageId, 'from', payload.sender.email);
  return result.messageId || null;
}

module.exports = { sendQuotationEmail };
