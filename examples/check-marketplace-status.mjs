// Node 20+. Unpaid marketplace status check, not a purchase, settlement or listing submission.
// A validator pass and catalog admission are distinct. 404 status records are not proof of no past payment.
const ROOT="https://agents.datenschaz.de";
const PAYAI="https://facilitator.payai.network";
const CDP="https://api.cdp.coinbase.com/platform/v2/x402/validate";
const PAYTO="0x8c328538f94591F5B1D04bE656b1E2B8ce1967b2";
const IDS=["calc-decimal","hash-verify","claim-check","json-validate","invoice-check","payment-receipt","spend-evidence","payment-assurance","evidence-table","spend-evidence-single","evidence-table-single"];
const req=async(url,init={})=>{const r=await fetch(url,{...init,cache:"no-store",redirect:"error",signal:AbortSignal.timeout(15000),headers:{"Accept":"application/json",...(init.headers??{})}});return {http:r.status,data:await r.json()}};
// Only retry read-only PayAI GETs on transient transport failures or 408/429/5xx.
// No payment, listing submission, validator POST retry or suppressed failure.
const sleep=ms=>new Promise(resolve=>setTimeout(resolve,ms));
async function payaiGet(url,{request=req,wait=sleep}={}){
 const u=new URL(url);
 if(u.origin!==PAYAI||!["/discovery/listing-status","/free-credits"].includes(u.pathname))throw Error("PAYAI_READ_SCOPE");
 const attempts=[];
 for(let n=1;n<=3;n++){
  let result;
  try{
   result=await request(url);
   attempts.push({attempt:n,http:result.http});
   if(![408,429].includes(result.http)&&!(result.http>=500&&result.http<=599))return {...result,attempts};
  }catch(e){attempts.push({attempt:n,error:String(e),cause:e?.cause?.code??null});}
  if(n<3)await wait(n===1?750:2000);
 }
 const error=new Error("PayAI read unavailable after 3 attempts");
 error.attempts=attempts;throw error;
}
const rows=[];
for(let i=0;i<IDS.length;i+=1){
 const batch=await Promise.all(IDS.slice(i,i+1).map(async id=>{
  const resource=ROOT+"/_api/x402/"+id;
  let payai={status:"UNKNOWN"},coinbase={status:"UNKNOWN"};
  try{const {http,data,attempts}=await payaiGet(PAYAI+"/discovery/listing-status?resource="+encodeURIComponent(resource));
   if(http===200&&data.resource===resource&&typeof data.listed==="boolean"){
    payai={http,attempts,status:data.listed?(data.hidden?"HIDDEN":"LISTED"):"NOT_LISTED",lastUpdated:data.lastUpdated??null,reason:data.lastWrite?.reason??null,source:data.lastWrite?.source??null};
   }else if(http===404&&data.title==="Listing status not found"){payai={http,attempts,status:"NO_STATUS_RECORD"};}
   else payai={http,attempts,status:"UNKNOWN"};
  }catch(e){payai={status:"UNKNOWN",error:String(e),attempts:e?.attempts??[]}}
  try{const {http,data}=await req(CDP,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({resource,method:"POST"})});
   if(http===200&&typeof data.valid==="boolean"){
    const failed=Array.isArray(data.preflight)?data.preflight.filter(x=>x.severity==="required"&&x.passed===false).map(x=>x.check):null;
    const valid=data.valid===true&&failed?.length===0&&!!data.bazaarExtension;
    coinbase={http,status:valid?"VALID":data.valid===false?"REJECTED":"UNKNOWN",requiredFailures:failed,indexReported:data.index??null};
   }else coinbase={http,status:"UNKNOWN"};
  }catch(e){coinbase={status:"UNKNOWN",error:String(e)}}
  return {id,payai,coinbase};
 }));rows.push(...batch);
}
const credit=[];
for(const network of ["eip155:8453","eip155:137","eip155:42161"]){
 try{const {http,data,attempts}=await payaiGet(PAYAI+"/free-credits?payTo="+PAYTO+"&network="+network);
 credit.push({network,http,attempts,status:http===200&&["available","low","exhausted"].includes(data.status)?data.status:"UNKNOWN"});
 }catch(e){credit.push({network,status:"UNKNOWN",error:String(e),attempts:e?.attempts??[]})}
}
const summary={checked:rows.length,payaiListed:rows.filter(r=>r.payai.status==="LISTED").length,payaiNeedsSettlement:rows.filter(r=>r.payai.reason==="resource_needs_settlement").length,payaiNoRecord:rows.filter(r=>r.payai.status==="NO_STATUS_RECORD").length,coinbaseValid:rows.filter(r=>r.coinbase.status==="VALID").length,coinbaseIndexReportedNonNull:rows.filter(r=>r.coinbase.indexReported!=null).length,credit};
for(const row of rows)console.log(JSON.stringify(row));
console.log(JSON.stringify(summary));
// Missing listing is informational, not a local conformance failure. Provider outages are UNKNOWN.
if(rows.some(r=>r.coinbase.status!=="VALID"||r.payai.status==="UNKNOWN")||credit.some(r=>r.status==="UNKNOWN"||r.status==="exhausted"))process.exitCode=1;
