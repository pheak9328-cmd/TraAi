const { BakongKHQR, IndividualInfo, khqrData } = require('bakong-khqr');
const QRCode = require('qrcode');
const crypto = require('crypto');

const supabase = 'https://fbsifumiaxuxrivibhyt.supabase.co';
const publicKey = 'sb_publishable_2fVp2HCqpKZgUxq5OuU0OQ_erI21xlg';

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' });
  try {
    const { SUPABASE_PAYMENT_SECRET, BAKONG_API_TOKEN, BAKONG_ACCOUNT_ID, BAKONG_MERCHANT_NAME, BAKONG_API_BASE_URL } = process.env;
    if (!SUPABASE_PAYMENT_SECRET || !BAKONG_API_TOKEN || !BAKONG_ACCOUNT_ID || !BAKONG_MERCHANT_NAME || !BAKONG_API_BASE_URL) return res.status(503).json({ code: 'CONFIG', error: 'Payment is not configured' });
    const url = new URL(BAKONG_API_BASE_URL);
    if (url.protocol !== 'https:' || !['api-bakong.nbc.gov.kh', 'api-bakong.nbc.org.kh', 'sit-api-bakong.nbc.gov.kh', 'sit-api-bakong.nbc.org.kh'].includes(url.hostname) || url.username || url.password || url.port) throw new Error('Invalid Bakong endpoint');
    const auth = req.headers.authorization || '';
    if (!auth.startsWith('Bearer ')) return res.status(401).json({ code: 'LOGIN', error: 'Sign in required' });
    const userResponse = await fetch(supabase + '/auth/v1/user', { headers: { apikey: publicKey, Authorization: auth }, signal: AbortSignal.timeout(10000) });
    if (!userResponse.ok) return res.status(401).json({ code: 'LOGIN', error: 'Sign in required' });
    const user = await userResponse.json();
    if (!user.id || !user.email_confirmed_at || !user.app_metadata?.providers?.includes('google')) return res.status(403).json({ code: 'LOGIN', error: 'Google sign in required' });
    const headers = { apikey: SUPABASE_PAYMENT_SECRET, Authorization: `Bearer ${SUPABASE_PAYMENT_SECRET}`, 'Content-Type': 'application/json' };
    const body = typeof req.body === 'string' ? JSON.parse(req.body) : req.body || {};
    if (body.action === 'create') {
      if (user.email?.toLowerCase() !== 'pheak9328@gmail.com') return res.status(503).json({ code: 'ADMIN_ONLY', error: 'Payments are in testing' });
      const id = crypto.randomUUID();
      const expires = Date.now() + 5 * 60 * 1000;
      const data = { currency: khqrData.currency.usd, amount: 0.01, billNumber: id.replaceAll('-', '').slice(0, 20), expirationTimestamp: expires };
      const result = new BakongKHQR().generateIndividual(new IndividualInfo(BAKONG_ACCOUNT_ID, BAKONG_MERCHANT_NAME, 'PHNOM PENH', data));
      if (result.status?.code !== 0 || !result.data?.qr || !result.data?.md5) throw new Error('KHQR generation failed');
      const db = await fetch(supabase + '/rest/v1/premium_payment_orders', { method: 'POST', headers: { ...headers, Prefer: 'return=minimal' }, body: JSON.stringify({ id, user_id: user.id, qr_md5: result.data.md5, qr_payload: result.data.qr, expires_at: new Date(expires).toISOString() }), signal: AbortSignal.timeout(10000) });
      if (!db.ok) throw new Error('Could not create payment order');
      return res.status(200).json({ id, expiresAt: new Date(expires).toISOString(), qrImage: await QRCode.toDataURL(result.data.qr, { width: 360, margin: 2 }), amount: '0.01 USD' });
    }
    if (body.action === 'status') {
      if (typeof body.id !== 'string' || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(body.id)) return res.status(400).json({ error: 'Invalid order' });
      const db = await fetch(`${supabase}/rest/v1/premium_payment_orders?select=id,user_id,qr_md5,status,expires_at&id=eq.${encodeURIComponent(body.id)}&user_id=eq.${encodeURIComponent(user.id)}`, { headers, signal: AbortSignal.timeout(10000) });
      if (!db.ok) throw new Error('Could not read order');
      const [order] = await db.json();
      if (!order) return res.status(404).json({ error: 'Order not found' });
      if (order.status === 'paid') return res.status(200).json({ status: 'paid' });
      if (order.status !== 'pending' || Date.parse(order.expires_at) + 86400000 <= Date.now()) return res.status(200).json({ status: 'expired' });
      const endpoint = new URL('/v1/check_transaction_by_md5', url);
      const check = await fetch(endpoint, { method: 'POST', headers: { Authorization: `Bearer ${BAKONG_API_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ md5: order.qr_md5 }), redirect: 'error', signal: AbortSignal.timeout(10000) });
      if (!check.ok) throw new Error('Payment verification unavailable');
      const result = await check.json();
      if (result.responseCode !== 0 || !result.data) return res.status(200).json({ status: Date.parse(order.expires_at) <= Date.now() ? 'expired_pending_review' : 'pending' });
      const tx = result.data;
      if (tx.toAccountId !== BAKONG_ACCOUNT_ID || tx.currency !== 'USD' || Number(tx.amount) !== 0.01 || typeof tx.hash !== 'string' || !/^[a-f0-9]{64}$/i.test(tx.hash)) throw new Error('Payment details do not match');
      const done = await fetch(supabase + '/rest/v1/rpc/complete_premium_payment', { method: 'POST', headers, body: JSON.stringify({ p_order: order.id, p_transaction_hash: tx.hash }), signal: AbortSignal.timeout(10000) });
      if (!done.ok) throw new Error('Could not activate payment');
      return res.status(200).json({ status: 'paid', premiumUntil: await done.json() });
    }
    return res.status(400).json({ error: 'Unknown action' });
  } catch (err) {
    console.error('Premium payment error:', err.message);
    const known = { 'Invalid Bakong endpoint': 'BAKONG_URL', 'KHQR generation failed': 'KHQR', 'Could not create payment order': 'DATABASE', 'Could not read order': 'DATABASE', 'Could not activate payment': 'DATABASE', 'Payment verification unavailable': 'BAKONG_API', 'Payment details do not match': 'PAYMENT_MISMATCH' };
    return res.status(503).json({ code: known[err.message] || 'UNAVAILABLE', error: 'Payment service unavailable' });
  }
};
