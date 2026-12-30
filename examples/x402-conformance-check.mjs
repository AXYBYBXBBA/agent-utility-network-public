// Node 20+; free read-only/unpaid HTTP and MCP discovery conformance. Never sign, settle, or execute a paid job.
// Save as x402-conformance-check.mjs; run: node x402-conformance-check.mjs
// Default requires credentialless discovery 402. --legacy-empty-400 checks the historical policy. Never authorize payment using either discovery example.
import {createHash} from "node:crypto";
const ROOT="https://agents.datenschaz.de";
const EXPECTED={"calc-decimal":"10000","hash-verify":"10000","claim-check":"10000","json-validate":"20000","invoice-check":"50000","payment-receipt":"10000","spend-evidence":"10000","payment-assurance":"10000","evidence-table":"450000","spend-evidence-single":"10000","evidence-table-single":"300000"};
const ASSETS={"eip155:8453":"0x833589fcd6edb6e08f4c7c32d4f71b54bda02913","eip155:137":"0x3c499c542cef5e3811e1192ce70d8cc03d5c3359","eip155:42161":"0xaf88d065e77c8cc2239327c5edb3a432268e5831"};
const PAYTO="0x8c328538f94591f5b1d04be656b1e2b8ce1967b2";
const req=async(url,init={})=>fetch(url,{...init,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(10000)});
const baseline=process.argv.includes("--legacy-empty-400");
const same=(a,b)=>{const s=x=>x===null||typeof x!=="object"?JSON.stringify(x):Array.isArray(x)?"["+x.map(s).join(",")+"]":"{"+Object.keys(x).sort().map(k=>JSON.stringify(k)+":"+s(x[k])).join(",")+"}";return s(a)===s(b)};
const index=await req(ROOT+"/_api/v1/x402-input-contracts");
if(!index.ok)throw Error("INPUT_CONTRACTS_HTTP_"+index.status);
const {services}=await index.json();
if(!Array.isArray(services)||services.length!==11)throw Error("ROUTE_COVERAGE");
const ids=services.map(s=>s.path?.split("/").pop());
if(new Set(ids).size!==11||ids.some(id=>!Object.hasOwn(EXPECTED,id)))throw Error("ROUTE_INVENTORY_DRIFT");
let results=[];
for(const s of services){
 const id=s.path.split("/").pop(), url=ROOT+"/_api/x402/"+id;
 if(s.path!=="/_api/x402/"+id||s.unpaid_probe?.url!==url||s.unpaid_probe.method!=="POST"||!s.unpaid_probe.body?.input||!same(s.unpaid_probe.body.buyer,{company:"Example GmbH",country:"DE"}))throw Error("PROBE_CONTRACT_DRIFT_"+id);
 const post=(body,contentType="application/json")=>req(url,{method:"POST",headers:{"Content-Type":contentType,"X-AUN-Test":"1"},...(body===undefined?{}:{body})});
 const read=async r=>{const h=r.headers.get("payment-required");let q=null;try{q=h?JSON.parse(Buffer.from(h,"base64").toString("utf8")):null}catch{};return {status:r.status,headerBytes:h?.length??0,challenge:q,paymentResponse:r.headers.has("payment-response")||r.headers.has("x-payment-response"),body:await r.json().catch(()=>null)}};
 const a=await read(await post()), b=await read(await post("{}")), c=await read(await post(JSON.stringify(s.unpaid_probe.body))), d=await read(await post(JSON.stringify({input:null,buyer:s.unpaid_probe.body.buyer})));
 const q=c.challenge, input=q?.extensions?.bazaar?.info?.input;
 const terms=q?.accepts, expected=EXPECTED[id];
 const exact=Array.isArray(terms)&&terms.length===3&&new Set(terms.map(x=>x.network)).size===3&&terms.every(x=>x.scheme==="exact"&&x.amount===expected&&Object.hasOwn(ASSETS,x.network)&&String(x.asset).toLowerCase()===ASSETS[x.network]&&String(x.payTo).toLowerCase()===PAYTO);
 const sampleOk=c.status===402&&q?.x402Version===2&&q.resource?.url===url&&exact&&input?.type==="http"&&input?.method==="POST"&&input?.bodyType==="json"&&same(input.body,s.unpaid_probe.body)&&!c.paymentResponse&&c.body?.aun?.state==="DISCOVERY_ONLY"&&c.body?.aun?.buyer_scope==="PUBLISHED_EXAMPLE"&&c.body?.aun?.payment_ready===false&&c.body?.aun?.fresh_quote_required===true&&c.body?.aun?.executed===false&&c.body?.aun?.settlement_attempted===false;
 const actual=await read(await post(JSON.stringify({input:s.unpaid_probe.body.input,buyer:{company:"Synthetic QA GmbH",country:"DE"}})));
 const actualOk=actual.status===402&&actual.body?.aun?.state==="QUOTE_READY"&&actual.body?.aun?.buyer_scope==="SELF_DECLARED"&&actual.body?.aun?.payment_ready===true&&actual.body?.aun?.authorizes_payment===false&&actual.body?.aun?.automatic_purchase===false&&actual.body?.aun?.automatic_retry===false&&actual.body?.aun?.executed===false&&actual.body?.aun?.settlement_attempted===false&&same(actual.challenge?.accepts,terms)&&!actual.paymentResponse;
 const invalidOk=[400,422].includes(d.status)&&!d.headerBytes&&!d.paymentResponse;
 const unsignedDiscoveryOk=[a,b].every(x=>baseline?x.status===400&&!x.headerBytes&&!x.paymentResponse:x.status===402&&x.headerBytes<=8000&&x.challenge?.x402Version===2&&x.challenge.resource?.url===url&&same(x.challenge.accepts,q?.accepts)&&same(x.challenge.extensions?.bazaar,q?.extensions?.bazaar)&&same(x.challenge.extensions?.bazaar?.info?.input?.body,s.unpaid_probe.body)&&x.body?.aun?.state==="DISCOVERY_ONLY"&&x.body?.aun?.authorizes_payment===false&&x.body?.aun?.fresh_quote_required===true&&!x.paymentResponse);
 const recoveryOk=[a,b].every(x=>same(x.body?.unpaid_probe,s.unpaid_probe)&&x.body?.aun?.payment_ready===false&&x.body?.aun?.executed===false&&x.body?.aun?.settlement_attempted===false);
 // Generic registries may send genuinely zero-byte bodies with non-JSON media types.
 const generic=[];
 if(!baseline)for(const ct of ["text/plain","application/x-www-form-urlencoded"]){
   const empty=await read(await post("",ct)),nonempty=await read(await post("{}",ct));
   generic.push({media:ct,empty:empty.status,nonempty:nonempty.status,pass:empty.status===402&&empty.headerBytes>0&&empty.headerBytes<=8000&&same(empty.challenge,q)&&same(empty.body?.unpaid_probe,s.unpaid_probe)&&empty.body?.aun?.state==="DISCOVERY_ONLY"&&empty.body?.aun?.authorizes_payment===false&&empty.body?.aun?.payment_ready===false&&empty.body?.aun?.executed===false&&empty.body?.aun?.settlement_attempted===false&&!empty.paymentResponse&&nonempty.status===400&&!nonempty.headerBytes&&!nonempty.paymentResponse});
 }
 const genericOk=generic.every(x=>x.pass);
 const headerOk=c.headerBytes<=8000;
 const descriptionChars=[...String(q?.resource?.description??"")].length;
 const row={id,empty:a.status,emptyObject:b.status,example:c.status,invalid:d.status,sampleOk,actualOk,invalidOk,unsignedDiscoveryOk,recoveryOk,genericOk,generic,headerBytes:c.headerBytes,headerOk,descriptionChars,descriptionTargetOk:descriptionChars<=500,quoteSha256:q?createHash("sha256").update(JSON.stringify(q)).digest("hex"):null};
 results.push(row);console.log(JSON.stringify(row));
}
const summary={mode:baseline?"LEGACY_400":"INITIAL_DISCOVERY_402",checked:results.length,samplePass:results.filter(x=>x.sampleOk).length,actualPass:results.filter(x=>x.actualOk).length,invalidPass:results.filter(x=>x.invalidOk).length,emptyDiscoveryPass:results.filter(x=>x.unsignedDiscoveryOk).length,recoveryPass:results.filter(x=>x.recoveryOk).length,headerTargetPass:results.filter(x=>x.headerOk).length,descriptionTargetPass:results.filter(x=>x.descriptionTargetOk).length,genericMediaPass:baseline?null:results.filter(x=>x.genericOk).length};
console.log(JSON.stringify(summary));
if(results.some(x=>!x.sampleOk||!x.actualOk||!x.invalidOk||!x.unsignedDiscoveryOk||!x.recoveryOk||!x.headerOk||!x.descriptionTargetOk||!x.genericOk))process.exitCode=1;

if(!baseline){
 const rpc=async(path)=>{const r=await req(ROOT+path,{method:"POST",headers:{"Content-Type":"application/json","Accept":"application/json, text/event-stream","X-AUN-Test":"1"},body:JSON.stringify({jsonrpc:"2.0",id:1,method:"tools/list",params:{}})});return {r,j:await r.json()}};
 const [live,trial,auth,card]=await Promise.all([rpc("/_api/mcp"),rpc("/_api/mcp?profile=trial"),rpc("/_api/mcp-auth"),req(ROOT+"/.well-known/mcp/server-card.json")]);
 const c=await card.json(),tools=live.j.result?.tools??[],trialTools=trial.j.result?.tools??[];
 const secure=r=>r.headers.get("x-content-type-options")==="nosniff"&&r.headers.get("strict-transport-security")==="max-age=31536000"&&r.headers.get("content-security-policy")?.includes("default-src 'none'")&&r.headers.get("referrer-policy")==="no-referrer";
 const rows=tools.map(t=>{const a=c.tools?.find(x=>x.name===t.name);return {name:t.name,schema:same(t.inputSchema,a?.inputSchema),description:t.description===a?.description}});
 const checks={inventory:live.r.status===200&&trial.r.status===200&&card.status===200&&tools.length===10&&trialTools.length===9&&c.tools?.length===10&&new Set(tools.map(t=>t.name)).size===10&&new Set(trialTools.map(t=>t.name)).size===9&&trialTools.every(t=>tools.some(x=>x.name===t.name)),cardMatches:rows.length===10&&rows.every(x=>x.schema&&x.description),security:secure(live.r)&&secure(trial.r)&&secure(auth.r),oauth:auth.r.status===401&&auth.r.headers.get("www-authenticate")?.includes("resource_metadata=")&&auth.j.error==="invalid_token"&&!auth.j.result};
 console.log(JSON.stringify({mcp:{checks,rows}}));if(!Object.values(checks).every(Boolean))process.exitCode=1;
}
