const fs=require('fs'),vm=require('vm'),assert=require('assert');
const html=fs.readFileSync('public/index.html','utf8');
const script=html.match(/<script>\s*(\(\(\)=>\{let timer=null,busyPayment=false;[\s\S]*?\}\)\(\);)\s*<\/script>/)[1];
async function run(result){
 const nodes={};for(const id of ['premiumModal','premiumState','premiumQR','premiumBuy','premiumOpen','premiumClose','premiumSuccess','premiumSuccessClose'])nodes['#'+id]={hidden:id==='premiumSuccess',focus(){this.focused=true}};
 const data={'traai-session':JSON.stringify({access_token:'test'}),'traai-premium-order':'order'};
 let refreshed=0;const c={document:{querySelector:s=>nodes[s]},localStorage:{getItem:k=>data[k],removeItem:k=>delete data[k],setItem:(k,v)=>data[k]=v},fetch:async()=>({ok:true,json:async()=>result}),refreshPremium:()=>refreshed++,setInterval:()=>1,clearInterval:()=>{}};
 vm.runInNewContext(script,c);nodes['#premiumOpen'].onclick();await new Promise(r=>setImmediate(r));
 if(result.status==='paid'){assert(nodes['#premiumModal'].hidden);assert(!nodes['#premiumSuccess'].hidden);assert(nodes['#premiumQR'].hidden);assert.equal(data['traai-premium-order'],undefined);assert.equal(refreshed,1);nodes['#premiumSuccessClose'].onclick();assert(nodes['#premiumSuccess'].hidden)}else{assert(!nodes['#premiumModal'].hidden);assert(nodes['#premiumSuccess'].hidden);assert.equal(refreshed,0);assert(data['traai-premium-order'])}
}
(async()=>{await run({status:'paid'});await run({status:'pending'});console.log('payment success UI tests passed')})().catch(e=>{console.error(e);process.exit(1)});
