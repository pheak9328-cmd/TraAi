const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('public/index.html','utf8');
const validator=html.slice(html.indexOf('let authCheck=null'),html.indexOf("$('#googleCancel').onclick"));
const init=html.slice(html.indexOf('const hasExistingSession'),html.indexOf('\nlet presenceLastSuccess='));
function harness(saved,hash,handler){
 let store=new Map(Object.entries(saved||{})), elements=new Map();
 const localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
 const sessionStorage={getItem:()=>null,removeItem:()=>{}};
 const $=selector=>{if(!elements.has(selector))elements.set(selector,{style:{display:'flex'},textContent:'',disabled:false,value:''});return elements.get(selector)};
 let ctx={localStorage,sessionStorage,$,atob:s=>Buffer.from(s,'base64').toString(),URLSearchParams,location:{hash:hash||'',pathname:'/',search:''},history:{replaceState(){}},fetch:handler,base:'https://auth.example',key:'public',refreshPremium(){},editProfile(){},updateAttachment(){},profile:{},attachment:null,console};
 vm.createContext(ctx);vm.runInContext("let session=JSON.parse(localStorage.getItem('traai-session')||'null');\n"+validator+'\n'+init+'\nglobalThis.ready=authReady;globalThis.check=googleUser;globalThis.current=()=>session;',ctx);
 return {ctx,store,elements};
}
const response=(status,body)=>({status,ok:status>=200&&status<300,json:async()=>body});
const google={app_metadata:{provider:'google'}};
(async()=>{
 // Test 1: Expired token gets refreshed
 let requests=[];let initial={access_token:'expired',refresh_token:'old'};
 let h=harness({'traai-session':JSON.stringify(initial)},'',async(url,opt)=>{
  requests.push(url);
  if(url.includes('grant_type=refresh_token')){return response(200,{access_token:'new',refresh_token:'rotated'})}
  if(opt&&opt.headers&&opt.headers.Authorization==='Bearer expired')return response(401,{});
  return response(200,google);
 });
 assert.equal(h.elements.get('#overlay').style.display,'none','overlay hidden immediately with existing session');
 let result=await h.ctx.ready;
 assert.equal(result,true,'auth succeeds after token refresh');
 assert.equal(requests.filter(x=>x.includes('grant_type=refresh_token')).length,1,'refresh called once');
 assert.equal(JSON.parse(h.store.get('traai-session')).refresh_token,'rotated','session updated');

 // Test 2: Valid token works (mock handles both refresh and user check)
 let h2=harness(Object.fromEntries(h.store),'',async(url)=>url.includes('grant_type=refresh_token')?response(200,{access_token:'valid2',refresh_token:'rot2'}):response(200,google));
 assert.equal(await h2.ctx.ready,true,'valid token succeeds');
 assert.equal(h2.elements.get('#overlay').style.display,'none','overlay hidden');

 // Test 3: Offline with valid session keeps session
 let offline=harness(Object.fromEntries(h.store),'',async()=>{throw Error('offline')});
 assert.equal(await offline.ctx.ready,null,'offline returns null');
 assert.ok(offline.store.has('traai-session'),'session preserved when offline');
 assert.equal(offline.elements.get('#overlay').style.display,'none','overlay stays hidden when offline with session');

 // Test 4: Bad refresh clears session
 let bad=harness({'traai-session':JSON.stringify(initial)},'',async(url)=>url.includes('grant_type=refresh_token')?response(400,{}):response(401,{}));
 assert.equal(await bad.ctx.ready,false,'bad refresh returns false');
 assert.equal(bad.store.has('traai-session'),false,'session cleared on bad refresh');
 assert.equal(bad.elements.get('#overlay').style.display,'flex','overlay shown on auth failure');

 // Test 5: PKCE callback
 let cb=harness({'traai-pkce':'test-verifier'},'#traai_auth_code=test',async(url)=>{
  if(url.includes('grant_type=pkce'))return response(200,{access_token:'pkce-token',refresh_token:'next'});
  if(url.includes('grant_type=refresh_token'))return response(200,{access_token:'refreshed',refresh_token:'next2'});
  return response(200,google);
 });
 assert.equal(await cb.ctx.ready,true,'PKCE callback succeeds');
 let cbSession=JSON.parse(cb.store.get('traai-session'));
 assert.ok(cbSession.refresh_token,'PKCE session saved');
 assert.equal(cb.store.has('traai-pkce'),false,'PKCE verifier cleared');

 // Test 6: PKCE callback offline after exchange
 let cbOffline=harness({'traai-pkce':'test-verifier'},'#traai_auth_code=test',async(url)=>{
  if(url.includes('grant_type=pkce'))return response(200,{access_token:'pkce-token',refresh_token:'next'});
  throw Error('offline');
 });
 assert.equal(await cbOffline.ctx.ready,null,'PKCE offline returns null');
 assert.ok(cbOffline.store.has('traai-session'),'session preserved after PKCE offline');

 console.log('auth session tests passed');
})().catch(e=>{console.error(e);process.exit(1)});
