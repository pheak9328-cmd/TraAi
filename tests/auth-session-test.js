const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const html=fs.readFileSync('public/index.html','utf8');
const validator=html.slice(html.indexOf('let authCheck=null;'),html.indexOf("$('#googleCancel').onclick"));
const init=html.slice(html.indexOf("if(session?.access_token)$('#overlay').style.display='none';"),html.indexOf('\nlet presenceLastSuccess='));
function harness(saved,hash,handler){
 let store=new Map(Object.entries(saved||{})), elements=new Map();
 const localStorage={getItem:k=>store.get(k)||null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k)};
 const sessionStorage={getItem:()=>null,removeItem:()=>{}};
 const $=selector=>{if(!elements.has(selector))elements.set(selector,{style:{display:'flex'},textContent:'',disabled:false,value:''});return elements.get(selector)};
 let ctx={localStorage,sessionStorage,$,URLSearchParams,location:{hash:hash||'',pathname:'/',search:''},history:{replaceState(){}},fetch:handler,base:'https://auth.example',key:'public',refreshPremium(){},editProfile(){},updateAttachment(){},profile:{},attachment:null,console};
 vm.createContext(ctx);vm.runInContext("let session=JSON.parse(localStorage.getItem('traai-session')||'null');\n"+validator+'\n'+init+'\nglobalThis.ready=authReady;globalThis.check=googleUser;globalThis.current=()=>session;',ctx);
 return {ctx,store,elements};
}
const response=(status,body)=>({status,ok:status>=200&&status<300,json:async()=>body});
const google={app_metadata:{provider:'google'}};
(async()=>{
 let requests=[];let initial={access_token:'expired',refresh_token:'old'};
 let h=harness({'traai-session':JSON.stringify(initial)},'',async(url,opt)=>{requests.push(url);if(url.includes('grant_type=refresh_token')){await new Promise(r=>setTimeout(r,10));return response(200,{access_token:'new',refresh_token:'rotated'})}return opt.headers.Authorization==='Bearer expired'?response(401,{}):response(200,google)});
 assert.equal(h.elements.get('#overlay').style.display,'none');let concurrent=h.ctx.check();assert.equal(await h.ctx.ready,true);assert.equal(await concurrent,true);assert.equal(requests.filter(x=>x.includes('grant_type=refresh_token')).length,1);assert.equal(JSON.parse(h.store.get('traai-session')).refresh_token,'rotated');assert.equal(h.elements.get('#overlay').style.display,'none');
 let reopen=harness(Object.fromEntries(h.store),'',async()=>response(200,google));assert.equal(await reopen.ctx.ready,true);assert.equal(reopen.elements.get('#overlay').style.display,'none');
 let offline=harness(Object.fromEntries(h.store),'',async()=>{throw Error('offline')});assert.equal(await offline.ctx.ready,null);assert.ok(offline.store.has('traai-session'));assert.equal(offline.elements.get('#overlay').style.display,'none');
 let bad=harness({'traai-session':JSON.stringify(initial)},'',async(url)=>url.includes('grant_type=refresh_token')?response(400,{}):response(401,{}));assert.equal(await bad.ctx.ready,false);assert.equal(bad.store.has('traai-session'),false);assert.equal(bad.elements.get('#overlay').style.display,'flex');
 let cb=harness({'traai-pkce':'test-verifier'},'#traai_auth_code=test',async(url)=>url.includes('grant_type=pkce')?response(200,{access_token:'new',refresh_token:'next'}):response(200,google));assert.equal(await cb.ctx.ready,true);assert.equal(JSON.parse(cb.store.get('traai-session')).refresh_token,'next');assert.equal(cb.store.has('traai-pkce'),false);
 let cbOffline=harness({'traai-pkce':'test-verifier'},'#traai_auth_code=test',async(url)=>{if(url.includes('grant_type=pkce'))return response(200,{access_token:'new',refresh_token:'next'});throw Error('offline')});assert.equal(await cbOffline.ctx.ready,null);assert.ok(cbOffline.store.has('traai-session'));
 console.log('auth session tests passed');
})().catch(e=>{console.error(e);process.exit(1)});
