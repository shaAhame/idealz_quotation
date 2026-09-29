// server/lib/branches.js
// Single source of truth for branches and the company (brand) each belongs to.
// To update iSeven bank details, fill in BRANDS.iseven.bank below.
const fs = require('fs');
const path = require('path');

const BRANDS = {
  idealz: {
    name: 'iDealz',
    company: 'iDealz Lanka (Pvt) Limited',
    tagline: "THE FUTURE'S BRIGHT",
    email: 'info@idealz.lk',
    web: 'www.idealz.lk',
    logoFile: 'logo.png',
    emailLogoFile: null, // email header uses text "iDealz"
    socials: [
      ['Instagram', 'https://www.instagram.com/idealzlanka'],
      ['Facebook', 'https://www.facebook.com/iDealz9191'],
      ['TikTok', 'https://www.tiktok.com/@idealzlanka'],
    ],
    bank: {
      accountName: 'IDEALZ LANKA (PVT) LIMITED',
      accountNo: '0010428116001',
      bank: 'AMANA BANK',
      branch: 'PETTAH',
      swift: 'AMNALKLX',
    },
    commonBranches: ['Prime', 'Marino', 'Liberty'],
  },
  iseven: {
    name: 'iSeven Mobiles',
    company: 'iSeven Mobiles (Pvt) Ltd',
    tagline: null,
    email: 'info@iseven.lk',
    web: null,
    logoFile: 'iseven_logo.png',
    emailLogoFile: 'iseven_logo_dark.png',
    // Absolute URL for the email header; GitHub raw is reliably loaded by Gmail's image proxy
    emailLogoUrl: 'https://raw.githubusercontent.com/shaAhame/idealz_quotation/main/client/public/iseven_logo_dark.png',
    socials: [],
    showBranchLine: false, // no "Branch:" line in the PDF header
    bank: {
      accountName: 'ISEVEN MOBILES (PVT) LTD',
      accountNo: '0010628947001',
      bank: 'AMANA BANK',
      branch: 'PETTAH',
      swift: 'AMNALKLX', // Amana Bank's SWIFT code (same for all its accounts)
    },
    commonBranches: ['ISeven'],
  },
};

const BRANCHES = {
  Prime:   { brand: 'idealz', label: 'iDealz Prime',         addr: 'No. 86, Galle Road, Colombo 04',     waD: '0777 243 243', phD: '0112 556 565' },
  Marino:  { brand: 'idealz', label: 'iDealz Marino Mall',   addr: '590-9A, Marino Mall, Colombo 03',    waD: '0777 656 565', phD: '0112 585 758' },
  Liberty: { brand: 'idealz', label: 'iDealz Liberty Plaza', addr: '01-64, Liberty Plaza, Colombo 03',   waD: '0777 655 565', phD: '0112 575 357' },
  ISeven:  { brand: 'iseven', label: 'iSeven Mobiles',       addr: '63, First Floor, Liberty Plaza, Colombo 03', waD: '+94 777 559 955', phD: null },
};

function getBranch(key) {
  const b = BRANCHES[key] || BRANCHES.Prime;
  return { key: BRANCHES[key] ? key : 'Prime', ...b, brandInfo: BRANDS[b.brand] };
}

// Short name used in "Branch:" lines, email subject, sender name
function shortLabel(key) {
  const b = getBranch(key);
  return b.brand === 'idealz' ? `iDealz ${b.key}` : b.brandInfo.name;
}

function phoneLine(b) {
  return [b.waD, b.phD].filter(Boolean).join('  |  ');
}

function termsFor(brand) {
  return [
    'This quotation is valid only on the date of issue and subjected to availability of stock.',
    `Please write the cheques in favour of "${brand.company}".`,
    'Please note that the Goods will be dispatched after the cheque realization only.',
  ];
}

function bankRows(brand) {
  if (!brand.bank) return null;
  const k = brand.bank;
  return [
    ['Account Name', k.accountName],
    ['Account No', k.accountNo],
    ['Bank', k.bank],
    ['Branch', k.branch],
    ['SWIFT Code', k.swift],
  ].filter(([, v]) => v);
}

function logoPath(file) {
  if (!file) return null;
  return [
    path.join(__dirname, '../../client/public', file),
    path.join(__dirname, '../../client/dist', file),
  ].find(p => { try { return fs.existsSync(p); } catch { return false; } }) || null;
}

module.exports = { BRANDS, BRANCHES, getBranch, shortLabel, phoneLine, termsFor, bankRows, logoPath };
