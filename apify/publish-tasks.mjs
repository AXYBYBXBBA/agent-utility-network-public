// SPDX-License-Identifier: MIT
// Node >=20. Default: read-only validation. --publish: creates/publishes four reviewed synthetic task configs.
// No Actor runs, paid calls, pricing edits, schedules, or token logging.
import { readFile } from "node:fs/promises";
const plan=JSON.parse(await readFile(new URL("./task-plans.json",import.meta.url),"utf8"));
const write=process.argv.includes("--publish");
const token=write?process.env.APIFY_TOKEN:null;
if(write&&!token)throw Error("APIFY_TOKEN missing. Authenticate locally; never paste credentials into chat.");
const api="https://api.apify.com/v2";
const actorId="vbQgcBVhqIaIAcz8b";
const canonical=x=>Array.isArray(x)?x.map(canonical):x&&typeof x==="object"?Object.fromEntries(Object.keys(x).sort().map(k=>[k,canonical(x[k])])):x;
const same=(a,b)=>JSON.stringify(canonical(a))===JSON.stringify(canonical(b));
async function req(path,method="GET",body,allow404=false){
 const r=await fetch(api+path,{method,headers:{...(token?{Authorization:"Bearer "+token}:{}),...(body?{"Content-Type":"application/json"}:{})},...(body?{body:JSON.stringify(body)}:{}),redirect:"error",signal:AbortSignal.timeout(20000)});
 if(allow404&&r.status===404)return null;
 if(!r.ok)throw Error(method+" "+path+" HTTP "+r.status+"; stopped, no automatic retry");
 return await r.json();
}
const actor=(await req("/acts/datenschaz~agent-utility-network")).data;
const build=(await req("/acts/datenschaz~agent-utility-network/builds/default")).data;
const schema=typeof build.inputSchema==="string"?JSON.parse(build.inputSchema):build.inputSchema;
const views=build.actorDefinition?.storages?.dataset?.views;
if(actor.id!==actorId||!actor.isPublic||!actor.isListed||build.status!=="SUCCEEDED"||plan.actor_id!==actorId||plan.tasks.length!==4)throw Error("Actor or plan mismatch");
const names=["exact-decimal-reconciliation","verify-file-sha256","check-ai-citations","validate-agent-json"];
if(!same(plan.tasks.map(t=>t.name),names))throw Error("Unexpected task names");
for(const t of plan.tasks){
 if(t.title.length<3||t.title.length>63||t.description.length>400||t.publicConfig.seoTitle.length>60||t.publicConfig.seoDescription.length>160||!schema.properties.tool.enum.includes(t.input.tool)||!t.publicConfig.inputSchemaFields.every(k=>k in schema.properties&&k in t.input)||!views?.[t.publicConfig.datasetView]?.transformation?.fields?.length)throw Error("Invalid task config: "+t.name);
}
console.log("Preflight passed: public Actor "+actor.id+", successful build "+build.buildNumber+", four synthetic task configurations.");
if(!write){console.log("READ ONLY. No tasks created or published. Review task-plans.json; use --publish only with explicit authorization.");process.exit(0);}
const me=(await req("/users/me")).data;
if(me.id!==actor.userId||me.username!=="datenschaz")throw Error("Wrong Apify account; no changes made");
for(const t of plan.tasks){
 const slug=encodeURIComponent("datenschaz~"+t.name);
 let d=(await req("/actor-tasks/"+slug,"GET",undefined,true))?.data;
 if(d){
  if(d.actId!==actorId||d.userId!==me.id)throw Error("Existing task ownership/Actor mismatch: "+t.name);
  const input=await req("/actor-tasks/"+encodeURIComponent(d.id)+"/input");
  if(!same(input,t.input))throw Error("Existing input differs; refusing to overwrite: "+t.name);
 }else{
  d=(await req("/actor-tasks","POST",{actId:actorId,name:t.name,title:t.title,description:t.description,input:t.input})).data;
  if(!d?.id||d.actId!==actorId||d.userId!==me.id)throw Error("Unexpected creation response");
  const input=await req("/actor-tasks/"+encodeURIComponent(d.id)+"/input");
  if(!same(input,t.input))throw Error("Created task input mismatch; not published");
 }
 const path="/actor-tasks/"+encodeURIComponent(d.id);
 if(!d.isPublic){
  await req(path,"PUT",{title:t.title,description:t.description,publicConfig:t.publicConfig,isPublic:true});
 }
 const confirmed=(await req(path)).data;
 if(!confirmed.isPublic||confirmed.actId!==actorId)throw Error("Publication not confirmed: "+t.name);
 console.log(JSON.stringify({name:t.name,id:confirmed.id,public:true,url:"https://apify.com/datenschaz/agent-utility-network/examples/"+t.name}));
}
console.log("Four task records confirmed public. No runs or payments initiated. Check landing pages separately.");
