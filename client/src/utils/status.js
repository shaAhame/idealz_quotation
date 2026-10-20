// client/src/utils/status.js — one badge that combines quotation status + email delivery
const FAILED = {
  BOUNCED: 'bounced', BLOCKED: 'blocked', INVALID: 'invalid email', SPAM: 'marked spam', ERROR: 'send error',
};

export function statusBadge(q) {
  if (q.status !== 'DRAFT' && FAILED[q.deliveryStatus]) return { label: FAILED[q.deliveryStatus], cls: 'badge-failed' };
  if (q.status === 'VIEWED') return { label: 'viewed', cls: 'badge-viewed' };
  if (q.status === 'SENT' && q.deliveryStatus === 'DELIVERED') return { label: 'delivered', cls: 'badge-delivered' };
  if (q.status === 'SENT') return { label: 'sent', cls: 'badge-sent' };
  return { label: 'draft', cls: 'badge-draft' };
}

export const DELIVERY_TEXT = {
  DELIVERED:   { text: 'Delivered to inbox', tone: 'ok' },
  DEFERRED:    { text: 'Delayed — the mail server will retry', tone: 'warn' },
  SOFT_BOUNCE: { text: 'Temporary bounce (mailbox full or server busy)', tone: 'warn' },
  BOUNCED:     { text: 'Bounced — email address does not exist', tone: 'bad' },
  BLOCKED:     { text: 'Blocked by Brevo (address previously bounced or unsubscribed)', tone: 'bad' },
  INVALID:     { text: 'Invalid email address', tone: 'bad' },
  SPAM:        { text: 'Customer marked the email as spam', tone: 'bad' },
  ERROR:       { text: 'Sending error', tone: 'bad' },
};
