// client/src/utils/branches.js — keep in sync with server/lib/branches.js
export const BRANCHES = ['Prime', 'Marino', 'Liberty', 'ISeven'];

export const BRANCH_INFO = {
  Prime:   { label: 'iDealz Prime',   short: 'Prime',   area: 'Galle Road, Colombo 04',  color: '#7c3aed', badge: 'badge-prime',   brand: 'idealz' },
  Marino:  { label: 'iDealz Marino',  short: 'Marino',  area: 'Marino Mall, Colombo 03', color: '#15803d', badge: 'badge-marino',  brand: 'idealz' },
  Liberty: { label: 'iDealz Liberty', short: 'Liberty', area: 'Liberty Plaza, Colombo 03', color: '#1d4ed8', badge: 'badge-liberty', brand: 'idealz' },
  ISeven:  { label: 'iSeven Mobiles', short: 'iSeven',  area: '63, Liberty Plaza, Colombo 03', color: '#65a30d', badge: 'badge-iseven', brand: 'iseven' },
};

export const branchLabel = b => BRANCH_INFO[b]?.label || b;
export const branchShort = b => BRANCH_INFO[b]?.short || b;
export const branchBadge = b => BRANCH_INFO[b]?.badge || '';
export const pdfPrefix   = b => (BRANCH_INFO[b]?.brand === 'iseven' ? 'iSeven-Mobiles' : 'iDealz');
