async function checkSandbox({apiKey=process.env.E2B_API_KEY,createSandbox}={}){
 if(!apiKey)return {ok:false,reason:'E2B_API_KEY_MISSING'};
 const create=createSandbox||((options)=>require('e2b').Sandbox.create(options));
 let sandbox;
 try{
  sandbox=await create({apiKey,timeoutMs:60000});
  const result=await sandbox.commands.run('printf traai_sandbox_ok',{timeoutMs:10000});
  return result.exitCode===0&&result.stdout==='traai_sandbox_ok'?{ok:true}:{ok:false,reason:'SANDBOX_CHECK_FAILED'};
 }catch{return {ok:false,reason:'SANDBOX_UNAVAILABLE'}}finally{if(sandbox)try{await sandbox.kill()}catch{}}
}
module.exports={checkSandbox};
