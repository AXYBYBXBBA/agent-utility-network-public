// AUN automation client candidate 0.1.0; no signing, paid execution, account access or payment.
const ROOT="https://agents.datenschaz.de";
const CAPS=["calc-decimal","hash-verify","claim-check","json-validate","invoice-check","payment-receipt","spend-evidence","payment-assurance","evidence-table","spend-evidence-single","evidence-table-single"];
const isObj=x=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const object=(x)=>{if(typeof x==="string")x=JSON.parse(x);if(!isObj(x))throw Error("JSON object required");return x};
const fields={
 hash:[{key:"text",label:"Exact public text",type:"text"},{key:"expected_sha256",label:"Expected SHA-256",type:"string"}],
 evidence:[{key:"package_json",label:"Authorized public evidence package (JSON)",type:"text"}],
 manifest:[{key:"manifest_json",label:"Authorized public case manifest (JSON)",type:"text"}],
 preflight:[{key:"capability_id",label:"Capability ID",type:"string"},{key:"contract_sha256",label:"Current reviewed contract SHA-256",type:"string"},{key:"input_json",label:"Authorized public input JSON",type:"text"},{key:"buyer_json",label:"Explicitly authorized business buyer JSON",type:"text"}]
};
function build(operation,input){
 if(!Object.hasOwn(fields,operation)||!isObj(input)||input.public_or_synthetic!==true)throw Error("Explicit public/synthetic data approval required");
 const headers={"Content-Type":"application/json","Accept":"application/json, text/event-stream"};
 let body,path;
 if(operation==="preflight"){
  if(!CAPS.includes(input.capability_id)||typeof input.contract_sha256!=="string"||!/^[a-f0-9]{64}$/.test(input.contract_sha256))throw Error("Current capability and reviewed contract hash required");
  body={capability_id:input.capability_id,contract_sha256:input.contract_sha256,input:object(input.input_json),buyer:object(input.buyer_json)};
  path="/_api/v1/capability-preflight";
 }else{
  let args,name;
  if(operation==="hash"){if(typeof input.text!=="string"||input.text.length>8192||typeof input.expected_sha256!=="string"||!/^[a-fA-F0-9]{64}$/.test(input.expected_sha256))throw Error("Text or digest invalid");name="check_sha256";args={text:input.text,expected_sha256:input.expected_sha256};}
  if(operation==="evidence"){name="check_evidence_integrity";args={package:object(input.package_json)};}
  if(operation==="manifest"){name="check_case_manifest";args={manifest:object(input.manifest_json)};}
  body={jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:{...args,public_or_synthetic:true}}};headers["MCP-Protocol-Version"]="2025-11-25";path="/_api/mcp-verify";
 }
 if(Buffer.byteLength(JSON.stringify(body),"utf8")>65536)throw Error("Adapter body exceeds 64 KiB");
 return {url:ROOT+path,method:"POST",headers,body};
}
function checked(operation,j,request){
 if(operation==="preflight"){
  const b=request.body;
  if(j?.valid!==true||j.state!=="PREFLIGHT_VALID"||j.capability_id!==b.capability_id||j.contract_sha256!==b.contract_sha256||j.quote_endpoint!==ROOT+"/_api/x402/"+b.capability_id||j.executed!==false||j.stored!==false||j.credits_charged!==0||j.authorizes_payment!==false||j.automatic_retry!==false)throw Error("Preflight not confirmed; stop and review the current contract.");
  return {state:j.state,capability_id:j.capability_id,contract_sha256:j.contract_sha256,quote_endpoint:j.quote_endpoint,request_input_jcs_sha256:j.request_input_jcs_sha256,executed:false,authorizes_payment:false,credits_charged:0,automatic_retry:false,operator_action:"Review unpaid quote and authorization; no payment was made."};
 }
 const d=j?.result?.structuredContent;
 if(j?.jsonrpc!=="2.0"||j.id!==1||j.error||j.result?.isError!==false||d?.scope!=="INTEGRITY_ONLY"||d.signed_result!==false||d.correctness!=="NOT_EVALUATED"||d.governance!=="NOT_EVALUATED")throw Error("Verification response not confirmed");
 if(operation==="hash"){if(typeof d.match!=="boolean"||typeof d.sha256!=="string"||!/^[a-f0-9]{64}$/.test(d.sha256)||d.match!==(d.sha256===request.body.params.arguments.expected_sha256.toLowerCase()))throw Error("Digest comparison inconsistent");}
 else {if(!isObj(d.checks)||!Object.values(d.checks).every(v=>["PASS","FAIL","UNKNOWN"].includes(v)))throw Error("Unconfirmed check results");}
 return {...d,operator_action:"Evaluate individual checks. No governance or payment authorization."};
}
const actions=Object.keys(fields).map(operation=>({key:operation,noun:"Evidence check",display:{label:({hash:"Check public SHA-256",evidence:"Check evidence package integrity",manifest:"Check case manifest integrity",preflight:"Prepare paid-service input (no charge)"})[operation],description:"Check explicitly authorized public data. No paid execution, payment or governance approval."},operation:{inputFields:[...fields[operation].map(f=>({...f,required:true})),{key:"public_or_synthetic",label:"I approve transmission of public or synthetic non-personal, non-confidential data",type:"boolean",required:true}],perform:async(z,bundle)=>{let r;try{r=build(operation,bundle.inputData);}catch{throw new z.errors.Error("Review data scope and required input fields.","AUN_INVALID_INPUT");}const response=await z.request(r);response.throwForStatus();try{return checked(operation,response.json??JSON.parse(response.content),r);}catch{throw new z.errors.Error("AUN response not confirmed. No subsequent action is authorized.","AUN_CHECK_NOT_CONFIRMED");}}}}));module.exports={actions,build,checked,fields,CAPS};
