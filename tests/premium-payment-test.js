const assert = require('assert');
const handler = require('../api/premium-payment');
Object.assign(process.env,{SUPABASE_PAYMENT_SECRET:'service-test',BAKONG_API_TOKEN:'token-test',BAKONG_ACCOUNT_ID:'test@bkrt',BAKONG_MERCHANT_NAME:'TEST',BAKONG_API_BASE_URL:'https://api-bakong.nbc.gov.kh'});
let order, tx={hash:'a'.repeat(64),toAccountId:'test@bkrt',currency:'USD',amount:0.01}, completed=0;
const response = data => ({ok:true,json:async()=>data});
global.fetch=async (url,options={})=>{url=String(url);
 if(url.endsWith('/auth/v1/user'))return response({id:'11111111-1111-4111-8111-111111111111',email:'pheak9328@gmail.com',email_confirmed_at:'yes',app_metadata:{providers:['google']}});
 if(url.endsWith('/rest/v1/premium_payment_orders')){order=JSON.parse(options.body);order.status='pending';return response(null)}
 if(url.includes('/premium_payment_orders?'))return response([order]);
 if(url.endsWith('/v1/check_transaction_by_md5'))return response({responseCode:0,data:tx});
 if(url.endsWith('/rpc/complete_premium_payment')){completed++;order.status='paid';return response('2027-01-01T00:00:00Z')}
 throw Error('unexpected request');
};
async function invoke(body){let res={setHeader(){},status(code){this.code=code;return this},json(body){this.body=body;return this}};await handler({method:'POST',headers:{authorization:'Bearer test'},body},res);return res}
(async()=>{let c=await invoke({action:'create'});assert.equal(c.code,200);assert(c.body.qrImage.startsWith('data:image/png'));tx.amount=0.02;let wrong=await invoke({action:'status',id:c.body.id});assert.equal(wrong.code,503);assert.equal(completed,0);tx.amount=0.01;let ok=await invoke({action:'status',id:c.body.id});assert.equal(ok.body.status,'paid');assert.equal(completed,1);let again=await invoke({action:'status',id:c.body.id});assert.equal(again.body.status,'paid');assert.equal(completed,1);console.log('PASS: create, reject wrong amount, activate, no double activation')})().catch(e=>{console.error(e);process.exit(1)});
