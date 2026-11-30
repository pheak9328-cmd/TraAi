async function checkSandbox({apiKey=process.env.E2B_API_KEY,createSandbox,onOutput}={}){
 if(!apiKey)return {ok:false,reason:'E2B_API_KEY_MISSING'};
 const create=createSandbox||((options)=>require('e2b').Sandbox.create(options));
 const emit=typeof onOutput==='function'?onOutput:()=>{};
 let sandbox;
 try{
  emit({type:'status',text:'កំពុងបង្កើត sandbox...'});
  sandbox=await create({apiKey,timeoutMs:60000});
  emit({type:'status',text:'Sandbox បានភ្ជាប់ ✓'});
  emit({type:'prompt',text:'$ printf traai_sandbox_ok'});
  const result=await sandbox.commands.run('printf traai_sandbox_ok',{timeoutMs:10000});
  if(result.stdout)emit({type:'output',text:result.stdout});
  if(result.stderr)emit({type:'error',text:result.stderr});
  emit({type:'exit',code:result.exitCode});
  if(result.exitCode===0&&result.stdout==='traai_sandbox_ok'){
   emit({type:'prompt',text:'$ uname -a'});
   const sys=await sandbox.commands.run('uname -a',{timeoutMs:10000});
   if(sys.stdout)emit({type:'output',text:sys.stdout});
   if(sys.stderr)emit({type:'error',text:sys.stderr});
   emit({type:'exit',code:sys.exitCode});
   emit({type:'prompt',text:'$ whoami && hostname && cat /etc/os-release | head -4'});
   const info=await sandbox.commands.run('whoami && hostname && cat /etc/os-release | head -4',{timeoutMs:10000});
   if(info.stdout)emit({type:'output',text:info.stdout});
   if(info.stderr)emit({type:'error',text:info.stderr});
   emit({type:'exit',code:info.exitCode});
   emit({type:'prompt',text:'$ df -h / | tail -1'});
   const disk=await sandbox.commands.run('df -h / | tail -1',{timeoutMs:10000});
   if(disk.stdout)emit({type:'output',text:disk.stdout});
   emit({type:'exit',code:disk.exitCode});
   emit({type:'prompt',text:'$ node --version && python3 --version 2>&1'});
   const ver=await sandbox.commands.run('node --version && python3 --version 2>&1',{timeoutMs:10000});
   if(ver.stdout)emit({type:'output',text:ver.stdout});
   if(ver.stderr)emit({type:'error',text:ver.stderr});
   emit({type:'exit',code:ver.exitCode});
   emit({type:'status',text:'\n✓ Sandbox ដំណើរការធម្មតា។'});
   return {ok:true};
  }
  emit({type:'status',text:'✗ Sandbox មិនដំណើរការ។'});
  return {ok:false,reason:'SANDBOX_CHECK_FAILED'};
 }catch(err){emit({type:'error',text:'Sandbox error: '+(err?.message||String(err))});return {ok:false,reason:'SANDBOX_UNAVAILABLE'}}finally{if(sandbox)try{emit({type:'status',text:'កំពុងបិទ sandbox...'});await sandbox.kill();emit({type:'status',text:'Sandbox បានបិទ។'})}catch{}}}
module.exports={checkSandbox};
