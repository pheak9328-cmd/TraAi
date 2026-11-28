const crypto = require('crypto');
const { promisify } = require('util');
const scrypt = promisify(crypto.scrypt);
const equal = (a,b) => { const x=Buffer.from(a),y=Buffer.from(b); return x.length===y.length && crypto.timingSafeEqual(x,y); };
function session(secret, expires) { return crypto.createHmac('sha256',secret).update(`admin:${expires}`).digest('hex'); }
module.exports = async (req,res) => {
  res.setHeader('Cache-Control','no-store');
  const email=process.env.DASHBOARD_ADMIN_EMAIL, encoded=process.env.DASHBOARD_ADMIN_PASSWORD_HASH;
  if (!email || !encoded) return res.status(503).json({error:'Not configured'});
  const parts=encoded.split(':');
  if(parts.length!==3 || parts[0]!=='scrypt' || !/^[a-f0-9]{32}$/.test(parts[1]) || !/^[a-f0-9]{128}$/.test(parts[2])) return res.status(503).json({error:'Invalid configuration'});
  const cookie='traai_admin';
  if(req.method==='DELETE'){res.setHeader('Set-Cookie',`${cookie}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);return res.status(204).end()}
  if(req.method==='GET'){
    const val=(req.headers.cookie||'').split(';').map(x=>x.trim()).find(x=>x.startsWith(cookie+'='))?.slice(cookie.length+1)||'';
    const [exp,sig]=val.split('.');
    if(!/^\d{10}$/.test(exp||'') || Number(exp)<=Date.now()/1000 || !/^[a-f0-9]{64}$/.test(sig||'') || !equal(sig,session(encoded,exp))) return res.status(401).json({error:'Unauthorized'});
    return res.status(200).json({ok:true});
  }
  if(req.method!=='POST') return res.status(405).end();
  const body=req.body||{};
  if(typeof body.email!=='string'||typeof body.password!=='string'||body.password.length>1024) return res.status(400).json({error:'Invalid request'});
  const derived=await scrypt(body.password,Buffer.from(parts[1],'hex'),64);
  if(!equal(body.email.trim().toLowerCase(),email.toLowerCase())||!equal(derived,Buffer.from(parts[2],'hex'))) return res.status(401).json({error:'Unauthorized'});
  const exp=String(Math.floor(Date.now()/1000)+3600);
  res.setHeader('Set-Cookie',`${cookie}=${exp}.${session(encoded,exp)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=3600`);
  return res.status(200).json({ok:true});
};
