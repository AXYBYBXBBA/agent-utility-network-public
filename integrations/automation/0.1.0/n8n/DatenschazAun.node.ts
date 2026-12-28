// Source candidate for official n8n-node scaffold. Native build/lint and instance test still required.
import {NodeConnectionType,NodeOperationError,type IExecuteFunctions,type INodeExecutionData,type INodeType,type INodeTypeDescription} from 'n8n-workflow';
// AUN automation client candidate 0.1.0; no signing, paid execution, account access or payment.
const ROOT="https://agents.datenschaz.de";
const CAPS=["calc-decimal","hash-verify","claim-check","json-validate","invoice-check","payment-receipt","spend-evidence","payment-assurance","evidence-table","spend-evidence-single","evidence-table-single"];
const isObj=(x:any)=>x!==null&&typeof x==="object"&&!Array.isArray(x);
const object=(x:any)=>{if(typeof x==="string")x=JSON.parse(x);if(!isObj(x))throw Error("JSON object required");return x};
const fields={
 hash:[{key:"text",label:"Exact public text",type:"text"},{key:"expected_sha256",label:"Expected SHA-256",type:"string"}],
 evidence:[{key:"package_json",label:"Authorized public evidence package (JSON)",type:"text"}],
 manifest:[{key:"manifest_json",label:"Authorized public case manifest (JSON)",type:"text"}],
 preflight:[{key:"capability_id",label:"Capability ID",type:"string"},{key:"contract_sha256",label:"Current reviewed contract SHA-256",type:"string"},{key:"input_json",label:"Authorized public input JSON",type:"text"},{key:"buyer_json",label:"Explicitly authorized business buyer JSON",type:"text"}]
};
function build(operation:keyof typeof fields,input:any){
 if(!Object.hasOwn(fields,operation)||!isObj(input)||input.public_or_synthetic!==true)throw Error("Explicit public/synthetic data approval required");
 const headers:Record<string,string>={"Content-Type":"application/json","Accept":"application/json, text/event-stream"};
 let body:any,path:string;
 if(operation==="preflight"){
  if(!CAPS.includes(input.capability_id)||typeof input.contract_sha256!=="string"||!/^[a-f0-9]{64}$/.test(input.contract_sha256))throw Error("Current capability and reviewed contract hash required");
  body={capability_id:input.capability_id,contract_sha256:input.contract_sha256,input:object(input.input_json),buyer:object(input.buyer_json)};
  path="/_api/v1/capability-preflight";
 }else{
  let args:any,name:string|undefined;
  if(operation==="hash"){if(typeof input.text!=="string"||input.text.length>8192||typeof input.expected_sha256!=="string"||!/^[a-fA-F0-9]{64}$/.test(input.expected_sha256))throw Error("Text or digest invalid");name="check_sha256";args={text:input.text,expected_sha256:input.expected_sha256};}
  if(operation==="evidence"){name="check_evidence_integrity";args={package:object(input.package_json)};}
  if(operation==="manifest"){name="check_case_manifest";args={manifest:object(input.manifest_json)};}
  body={jsonrpc:"2.0",id:1,method:"tools/call",params:{name,arguments:{...args,public_or_synthetic:true}}};headers["MCP-Protocol-Version"]="2025-11-25";path="/_api/mcp-verify";
 }
 if(Buffer.byteLength(JSON.stringify(body),"utf8")>65536)throw Error("Adapter body exceeds 64 KiB");
 return {url:ROOT+path,method:"POST",headers,body};
}
function checked(operation:keyof typeof fields,j:any,request:any){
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


export class DatenschazAun implements INodeType {
 description:INodeTypeDescription={
  displayName:'Datenschaz AUN',name:'datenschazAun',group:['transform'],version:1,description:'Check public integrity or prepare a commercial service without executing or paying',defaults:{name:'Datenschaz AUN'},inputs:[NodeConnectionType.Main],outputs:[NodeConnectionType.Main],
  properties:[
   {displayName:'Operation',name:'operation',type:'options',noDataExpression:true,options:[{name:'Check SHA-256',value:'hash'},{name:'Check Evidence Package',value:'evidence'},{name:'Check Case Manifest',value:'manifest'},{name:'Prepare Paid Service (No Charge)',value:'preflight'}],default:'hash'},
   {displayName:'Authorize Public Data Transmission',name:'public_or_synthetic',type:'boolean',default:false,description:'Whether only authorized public or synthetic non-personal, non-confidential data may be transmitted'},
   ...Object.entries(fields).flatMap(([operation,items])=>items.map(f=>({displayName:f.label,name:f.key,type:'string' as const,default:'',required:true,displayOptions:{show:{operation:[operation]}}})))
  ]
 };
 async execute(this:IExecuteFunctions):Promise<INodeExecutionData[][]>{
  const items=this.getInputData(),out:INodeExecutionData[]=[];
  for(let i=0;i<items.length;i++){
   try{
    const operation=this.getNodeParameter('operation',i) as keyof typeof fields;
    const input=Object.fromEntries(fields[operation].map(f=>[f.key,this.getNodeParameter(f.key,i)]));input.public_or_synthetic=this.getNodeParameter('public_or_synthetic',i);
    const r=build(operation,input);
    const j=await this.helpers.httpRequest({url:r.url,method:'POST',headers:r.headers,body:r.body,json:true,timeout:15000});
    out.push({json:checked(operation,j,r),pairedItem:{item:i}});
   }catch{throw new NodeOperationError(this.getNode(),'AUN check not confirmed; stop and review input and response.',{itemIndex:i});}
  }
  return [out];
 }
}
