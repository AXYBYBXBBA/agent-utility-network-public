// SPDX-License-Identifier: MIT
// Deliberate synthetic smoke test. Node.js >= 20; no dependencies, keys, or payments.
// Run: node examples/first-evidence.mjs
const origin = "https://agents.datenschaz.de";
const endpoint = origin + "/_api/mcp?profile=trial";
const headers = {"content-type":"application/json","accept":"application/json, text/event-stream","x-aun-test":"1"};
const input = {op:"sum",values:["0.1","0.2"],scale:2};
let id = 0;
async function request(method, params) {
  const requestId = ++id;
  const res = await fetch(endpoint,{method:"POST",headers,redirect:"error",signal:AbortSignal.timeout(20000),body:JSON.stringify({jsonrpc:"2.0",id:requestId,method,params})});
  if (!res.ok) throw new Error(method + " HTTP " + res.status + "; no automatic retry");
  const session = res.headers.get("mcp-session-id");
  if (session) headers["mcp-session-id"] = session;
  const body = await res.text();
  let msg;
  try { msg = JSON.parse(body); }
  catch {
    // Support a JSON-RPC response delivered as an SSE data event.
    for (const event of body.split(/\r?\n\r?\n/)) {
      const data = event.split(/\r?\n/).filter(l=>l.startsWith("data:")).map(l=>l.slice(5).trimStart()).join("\n");
      if (!data) continue;
      try { const parsed = JSON.parse(data); if (parsed.id === requestId) {msg=parsed;break;} } catch {}
    }
  }
  if (!msg || msg.id !== requestId || msg.error || !msg.result || msg.result.isError) throw new Error(method + " failed or returned an unexpected response");
  return msg.result;
}
const init = await request("initialize",{protocolVersion:"2025-06-18",capabilities:{},clientInfo:{name:"AUN synthetic quickstart",version:"1"}});
headers["mcp-protocol-version"] = init.protocolVersion;
const notice = await fetch(endpoint,{method:"POST",headers,redirect:"error",signal:AbortSignal.timeout(20000),body:JSON.stringify({jsonrpc:"2.0",method:"notifications/initialized"})});
if (!notice.ok) throw new Error("Initialization notification failed: HTTP "+notice.status);
const inventory = await request("tools/list",{});
for (const name of ["calc_decimal","verify_evidence_package"]) {
  if (!inventory.tools.some(t=>t.name===name)) throw new Error("Required trial tool unavailable: "+name);
}
const execution = (await request("tools/call",{name:"calc_decimal",arguments:{input}})).structuredContent;
if (execution?.output?.result!=="0.30" || execution.credits_charged!==0) throw new Error("Unexpected calculation or credit result");
const url = new URL(execution.evidence.package_url,origin);
if (url.origin!==origin || url.username || url.password) throw new Error("Unexpected evidence package origin");
const download = await fetch(url,{redirect:"error",signal:AbortSignal.timeout(20000)});
if (!download.ok) throw new Error("Evidence download failed: HTTP "+download.status);
const pkg = await download.json();
const verification = (await request("tools/call",{name:"verify_evidence_package",arguments:{package:pkg}})).structuredContent;
if (verification?.governance?.decision!=="ACCEPTED" || verification?.package_sha256!==execution.evidence.package_sha256) throw new Error("Hosted verification or package binding failed");
console.log(JSON.stringify({data:"SYNTHETIC",runtime:init.serverInfo.version,result:execution.output.result,credits_charged:execution.credits_charged,package_sha256:verification.package_sha256,governance:verification.governance.decision,independence:verification.dimensions?.Independence?.result??"UNKNOWN",note:"Hosted verification, not independent external certification; use the offline verifier for a separate local check."},null,2));
