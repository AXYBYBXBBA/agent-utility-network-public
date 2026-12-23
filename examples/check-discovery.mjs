// SPDX-License-Identifier: MIT
// Node >=20, public GET only. Fixed allowlist; never submit input, pay or follow redirects.
import {createHash} from "node:crypto";
const I="https://internet-of-evidence.floot.app",A="https://agents.datenschaz.de";
const urls={
 ecosystem:I+"/ecosystem.json",updates:I+"/discovery-updates.json",workspace:I+"/workspace.json",discovery:I+"/tool-discovery.json",network:I+"/capability-network.json",program:I+"/integration-program.json",buyers:I+"/buyer-routes.json",recurring:I+"/recurring-evidence.json",gaps:I+"/evidence-gap-index.json",directory:I+"/x402-directory-snapshot.json",template:I+"/integration-record-template.json",testRecord:I+"/integration-test-record.json",useCases:I+"/use-cases.json",asset:I+"/verify-with-aun.svg.txt",ioeLlms:I+"/llms.txt",ioeSitemap:I+"/sitemap.xml",
 openapi:A+"/openapi.json",card:A+"/.well-known/mcp/server-card.json",feed:A+"/_api/v1/changelog",distribution:A+"/public-distribution.json",server:A+"/server.json",entry:A+"/agent-entry.json",aunDiscovery:A+"/internet-of-evidence.json",partner:A+"/partner-integration.json",referrals:A+"/capability-referrals.json",ai:A+"/.well-known/ai-catalog.json",ard:A+"/.well-known/ard.json",apiCatalog:A+"/.well-known/api-catalog",skills:A+"/.well-known/agent-skills/index.json",shop:A+"/_api/shop/catalog",catalog:A+"/_api/v1/catalog",verifier:A+"/offline-verifier.json",x402:A+"/_api/v1/x402-input-contracts",aunLlms:A+"/llms.txt",registry:"https://registry.modelcontextprotocol.io/v0.1/servers/de.datenschaz.agents%2Fagent-utility-network/versions/latest"};
const textKeys=new Set(["asset","ioeLlms","ioeSitemap","aunLlms"]);
const records={},checks=[];
const hash=x=>createHash("sha256").update(x).digest("hex");
async function read(url,asText=false){
 const r=await fetch(url,{redirect:"error",signal:AbortSignal.timeout(12000),headers:{Accept:asText?"*/*":"application/json"}});
 if(!r.ok)throw Error("HTTP "+r.status);
 const reader=r.body.getReader(),chunks=[];let n=0;
 try{while(true){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>2000000)throw Error("SIZE_LIMIT");chunks.push(value);}}finally{await reader.cancel().catch(()=>{});}
 const raw=Buffer.concat(chunks),body=raw.toString("utf8");
 return {value:asText?body:JSON.parse(body),sha256:hash(raw),bytes:n,http:r.status};
}
const keys=Object.keys(urls);
for(let i=0;i<keys.length;i+=5)await Promise.all(keys.slice(i,i+5).map(async k=>{try{records[k]={...await read(urls[k],textKeys.has(k)),url:urls[k]};}catch(e){records[k]={url:urls[k],error:String(e.message??e)};}}));
function check(id,required,fn){if(required.some(k=>!records[k]||records[k].error)){checks.push({id,status:"UNKNOWN",detail:"Missing or unreadable required resource"});return;}try{checks.push({id,status:fn(...required.map(k=>records[k].value))?"PASS":"FAIL"});}catch(e){checks.push({id,status:"FAIL",detail:String(e.message??e)});}}
check("ecosystem_revision",["ecosystem","updates"],(a,b)=>a.version===b.current_ecosystem_revision&&b.updates[0].revision===a.version);
check("ioe_program_links",["ecosystem","workspace","discovery","network","program"],(e,w,d,n,p)=>[e.integration_program,w.links.integration_program,d.integration_program,n.discovery.integrationProgram].every(x=>x===urls.program)&&p.canonical_partner_contract===urls.partner&&p.verifier===urls.verifier);
check("ioe_update_links",["ecosystem","workspace","discovery","network"],(e,w,d,n)=>[e.discovery_updates,w.links.discovery_updates,d.discovery_updates,n.discovery.discoveryUpdates].every(x=>x===urls.updates));
check("ioe_brand_asset",["program","asset"],(p,s)=>p.neutral_link.asset_sha256===records.asset.sha256&&p.neutral_link.brand_logo_sha256===hash(Buffer.from(s.match(/href="data:image\/png;base64,([^"]+)"/)[1],"base64"))&&!/<image[^>]*href="https?:/.test(s));
check("shop_prices_and_eligibility",["buyers","shop"],(b,s)=>b.offers.length===s.offers.filter(x=>x.sales_enabled).length&&b.offers.every(x=>s.offers.some(y=>y.id===x.id&&y.net_cents===x.net_cents&&y.sales_enabled))&&s.business_only===true&&JSON.stringify(s.live_countries)==='["DE"]');
check("runtime_metadata_versions",["card","openapi","feed"],(c,o,f)=>typeof c.serverInfo?.version==="string"&&c.serverInfo.version===o.info.version&&c.serverInfo.version===f.server_version);
check("registry_descriptor_revision",["server","registry"],(s,r)=>s.name===r.server?.name&&s.version===r.server?.version);
check("distribution_version_scopes",["distribution","openapi","verifier"],(d,o,v)=>d.version_scopes.openapi.version===o.info.version&&d.version_scopes.offline_verifier.version===v.version);
check("ai_ard_identical",["ai","ard"],()=>records.ai.sha256===records.ard.sha256);
check("api_catalog_shape",["apiCatalog"],a=>Array.isArray(a.linkset)&&a.linkset.some(x=>x.anchor===A+"/_api/mcp"));
check("no_automatic_purchase_or_execution",["program","updates","workspace"],(...docs)=>docs.every(x=>x.automatic_purchase===false&&x.automatic_execution===false));
check("public_partner_registry_boundary",["program","template"],(p,t)=>Array.isArray(p.confirmed_integrations)&&t.publication_approval==="NOT_GRANTED"&&t.status==="TEMPLATE");
check("aun_reverse_links",["aunDiscovery","partner","entry","distribution","referrals","ai","ard","aunLlms"],(a,p,e,d,r,ai,ard,l)=>[a.links.integration_program,p.discovery.integration_program,e.integration_program,d.publication_boundary.integration_program,r.integrationProgram,ai.extensions["de.datenschaz.discovery"].integrationProgram,ard.extensions["de.datenschaz.discovery"].integrationProgram].every(x=>x===urls.program)&&l.includes(urls.program));
if(records.skills?.value?.skills){for(const s of records.skills.value.skills){const id="skill_digest:"+s.name;try{const u=new URL(s.url);if(u.origin!==A||!/^sha256:[a-f0-9]{64}$/.test(s.digest))throw Error("Unexpected skill origin/digest");const r=await read(u.href,true);checks.push({id,status:"sha256:"+r.sha256===s.digest?"PASS":"FAIL"});}catch(e){checks.push({id,status:"UNKNOWN",detail:String(e.message??e)});}}}else checks.push({id:"skill_digests",status:"UNKNOWN"});
const resources=Object.entries(records).map(([id,{url,http,sha256,bytes,error}])=>({id,url,http,sha256,bytes,error}));
console.log(JSON.stringify({format:"IOE-DISCOVERY-CHECK/0.1",checked_at:new Date().toISOString(),scope:"Fixed allowlisted public resources and named invariants only. No runtime execution, external crawl proof or authorization.",resources,checks,counts:{resources:resources.length,readable:resources.filter(x=>x.http===200).length,pass:checks.filter(x=>x.status==="PASS").length,fail:checks.filter(x=>x.status==="FAIL").length,unknown:checks.filter(x=>x.status==="UNKNOWN").length}},null,2));
if(resources.some(x=>x.error)||checks.some(x=>x.status!=="PASS"))process.exitCode=1;
