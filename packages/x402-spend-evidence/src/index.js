// x402-spend-evidence: records supported settlement responses and explicit evidence gaps.
//
// Records supported settlement responses visible to your x402 client (the quote it accepted from the 402 response, the settlement
// transaction from PAYMENT-RESPONSE, the SHA-256 of the response body) and sends them in batches to the
// Datenschaz Agent Utility Network (AUN) spend-evidence service. AUN checks supported transactions using available RPC observations,
// compares it with the quote (MATCH, or MISMATCH with PAYTO_DIFFERS / AMOUNT_DIFFERS / NO_MATCHING_TRANSFER)
// and returns one Ed25519-signed package with a ledger summary.
//
// No dependencies. Node >= 18 (global fetch, crypto.subtle). Works with any x402 client that takes a fetch.

import { AsyncLocalStorage } from "node:async_hooks";
import { randomUUID, randomBytes, webcrypto } from "node:crypto";
import { readFileSync, writeFileSync, renameSync, openSync, closeSync, fsyncSync, unlinkSync } from "node:fs";
import { dirname } from "node:path";
const crypto = globalThis.crypto ?? webcrypto;
const DEFAULT_ENDPOINT = "https://agents.datenschaz.de";
const V1_NETWORKS = { base: "eip155:8453", "base-sepolia": "eip155:84532", polygon: "eip155:137", arbitrum: "eip155:42161" };
const SUPPORTED = new Set(["eip155:8453", "eip155:84532", "eip155:137", "eip155:42161"]);
const MAX_BATCH = 50;
const TRIAL_MAX = 5;

const caip = (n) => (typeof n === "string" ? (n.startsWith("eip155:") ? n : V1_NETWORKS[n] ?? n) : null);
const urlOf = (input) => (typeof input === "string" ? input : input instanceof URL ? input.href : input?.url ?? String(input));
const stripQuery = (u) => { try { const x = new URL(u); return x.origin + x.pathname; } catch { return u; } };

function b64json(v) {
  if (!v) return null;
  try {
    const text = globalThis.Buffer ? globalThis.Buffer.from(v, "base64").toString("utf8") : new TextDecoder().decode(Uint8Array.from(atob(v), (c) => c.charCodeAt(0)));
    return JSON.parse(text);
  } catch { return null; }
}

async function sha256Hex(buf) {
  const d = await crypto.subtle.digest("SHA-256", buf);
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Read the payment options of a 402 response (x402 v2 PAYMENT-REQUIRED header, or v1 JSON body). */
export async function readPaymentRequired(res) {
  const h = b64json(res.headers.get("payment-required"));
  if (h && Array.isArray(h.accepts)) return h.accepts;
  try {
    const j = await res.clone().json();
    if (j && Array.isArray(j.accepts)) return j.accepts;
  } catch {}
  return [];
}

/** Read the settlement of a paid response (x402 v2 PAYMENT-RESPONSE, v1 X-PAYMENT-RESPONSE). */
export function readPaymentResponse(res) {
  return b64json(res.headers.get("payment-response")) ?? b64json(res.headers.get("x-payment-response"));
}

/**
 * Create a spend-evidence recorder.
 *
 * Usage (x402 fetch):
 *   const ev = createSpendEvidence({ mode: "x402", buyer: { company: "Acme GmbH", country: "DE" } });
 *   const payFetch = wrapFetchWithPayment(ev.captureFetch(fetch), wallet);  // inner: sees the 402 quotes
 *   const fetchWithEvidence = ev.wrap(payFetch);                           // outer: sees the settlements
 *   ev.setPayFetch(payFetch);                                              // pays AUN ($0.002 per payment)
 *   ...
 *   const result = await ev.flush();                                       // explicit paid action
 *
 * Options:
 *   mode: "x402" (pay per call, needs buyer + setPayFetch), "apiKey" (needs apiKey) or "trial" (free, max 5 per batch)
 *   endpoint: AUN origin (default https://agents.datenschaz.de)
 *   batchSize: trigger threshold only with autoFlush:true; opt-in requires operator budget authorization
 *   ledger: { period, cost_center, operator_ref } labels for the ledger summary
 *   guard: async (url, acceptedRequirement) => [{ provider, verdict, detail? }]  called AFTER settlement; only retrieve already-recorded verdicts
 *   hashResponses: true (default) to bind the SHA-256 of each paid response body
 *   onEvidence(result), onError(error): callbacks for opted-in automatic flushes; onGap reports recording gaps
 */
export function createSpendEvidence(options = {}) {
  const endpoint = (options.endpoint ?? DEFAULT_ENDPOINT).replace(/\/+$/, "");
  const mode = options.mode ?? "trial";
  if (!["trial","x402","apiKey"].includes(mode)) throw new Error("invalid mode");
  if (options.batchSize !== undefined && (!Number.isSafeInteger(options.batchSize) || options.batchSize<1)) throw new Error("invalid batchSize");
  const cap = mode === "trial" ? TRIAL_MAX : MAX_BATCH;
  const batchSize = Math.max(1, Math.min(options.batchSize ?? (mode === "trial" ? TRIAL_MAX : 20), cap));
  if (mode === "x402" && !(options.buyer?.company && options.buyer?.country)) throw new Error("x402-spend-evidence: mode 'x402' needs buyer { company, country } (business customers only)");
  if (mode === "apiKey" && !options.apiKey) throw new Error("x402-spend-evidence: mode 'apiKey' needs apiKey");
  let trialId = options.trialId ?? randomUUID();
  const context = new AsyncLocalStorage();
  const journal = options.journalPath;
  let queue = [], uncertain = 0, recoveryKey = null;
  const scope = JSON.stringify({ endpoint, mode, buyer: options.buyer ?? null, ledger: options.ledger ?? null, account: options.journalScope ?? null });
  if (journal && mode === "apiKey" && !options.journalScope) throw new Error("journalScope required for API-key journals");
  if (journal) {
    try {
      const state = JSON.parse(readFileSync(journal, "utf8"));
      if (state.version !== 1 || state.scope !== scope || !Array.isArray(state.queue) || !Number.isInteger(state.uncertain) || state.uncertain < 0 || state.uncertain > state.queue.length) throw new Error("invalid or mismatched journal");
      if (state.trialId !== undefined) {
        if (typeof state.trialId !== 'string' || (options.trialId !== undefined && options.trialId !== state.trialId)) throw new Error('trialId mismatch');
        trialId=state.trialId;
      }
      if (state.recoveryKey != null && (mode !== "x402" || !state.uncertain || !/^[0-9a-f]{64}$/.test(state.recoveryKey))) throw new Error("invalid recovery journal");
      queue = state.queue; uncertain = state.uncertain; recoveryKey = state.recoveryKey ?? null;
    } catch (e) { if (e.code !== "ENOENT") throw e; }
  }
  function persist(next, pending, key = pending ? recoveryKey : null) {
    if (journal) {
      const temp = journal + "." + randomUUID() + ".tmp";
      let fd;
      try {
        fd = openSync(temp, "wx", 0o600);
        writeFileSync(fd, JSON.stringify({version:1,scope,trialId,queue:next,uncertain:pending,recoveryKey:key}));
        fsyncSync(fd); closeSync(fd); fd=undefined;
        renameSync(temp,journal);
        if (process.platform !== "win32") { const d=openSync(dirname(journal),"r"); try { fsyncSync(d); } finally { closeSync(d); } }
      } catch(e) { if(fd!==undefined)closeSync(fd); try{unlinkSync(temp)}catch{} throw e; }
    }
    queue=next; uncertain=pending; recoveryKey=key;
  }
  let payFetch = options.payFetch ?? null;
  let flushing = null;
  const ownPrefix = endpoint + "/_api/";

  const isOwn = (u) => u.startsWith(ownPrefix);

  /** Inner fetch for your x402 client: remembers the 402 quotes. */
  function captureFetch(baseFetch = globalThis.fetch) {
    return async (input, init) => {
      const res = await baseFetch(input, init);
      const ctx = context.getStore();
      if (ctx && urlOf(input) === ctx.url && !isOwn(ctx.url)) {
        if (res.status === 402) { ctx.accepts = await readPaymentRequired(res); ctx.selected = null; }
        else {
          const headers = new Headers(init?.headers ?? (input instanceof Request ? input.headers : undefined));
          const payment = b64json(headers.get("payment-signature")) ?? b64json(headers.get("x-payment"));
          if (payment?.accepted) ctx.selected = payment.accepted;
        }
      }
      return res;
    };
  }

  async function record(u, res, ctx) {
    const settle = readPaymentResponse(res);
    if (!settle || settle.success !== true || typeof settle.transaction !== "string") return;
    const network = caip(settle.network);
    if (!SUPPORTED.has(network) || !/^0x[0-9a-fA-F]{64}$/.test(settle.transaction)) { try { options.onGap?.({code:'UNSUPPORTED_SETTLEMENT'}); } catch {} return; }
    const accepts = (ctx?.accepts ?? []).filter(a => caip(a.network) === network);
    const tuple = a => JSON.stringify([caip(a.network),a.scheme ?? null,String(a.amount ?? a.maxAmountRequired ?? ""),String(a.payTo ?? "").toLowerCase(),String(a.asset ?? "").toLowerCase()]);
    const matching = ctx?.selected ? accepts.filter(a => tuple(a) === tuple(ctx.selected)) : [];
    const acc = matching.length === 1 ? matching[0] : null;
    if (!acc) { try { options.onGap?.({ code: "QUOTE_UNKNOWN", network, tx_hash: settle.transaction }); } catch {} }
    const amount = acc ? String(acc.amount ?? acc.maxAmountRequired ?? "") : "";
    const quote = acc ? {
      ...(typeof acc.payTo === "string" ? { pay_to: acc.payTo } : {}),
      ...(/^[0-9]{1,30}$/.test(amount) ? { amount_atomic: amount } : {}),
      ...(typeof acc.asset === "string" && /^0x[0-9a-fA-F]{40}$/.test(acc.asset) ? { asset: acc.asset } : {}),
      ...(u.startsWith("https://") ? { resource_url: stripQuery(u).slice(0, 1000) } : {}),
    } : undefined;
    const entry = { network, tx_hash: settle.transaction, ...(quote ? { quote } : {}) };
    if (typeof settle.payer === "string" && /^0x[0-9a-fA-F]{40}$/.test(settle.payer)) entry.payer = settle.payer;
    if (options.hashResponses !== false) {
      try { entry.response_sha256 = await sha256Hex(await res.clone().arrayBuffer()); } catch {}
    }
    if (options.guard && acc) {
      try {
        const g = await options.guard(u, acc);
        if (Array.isArray(g) && g.length) entry.guard = g.slice(0, 5).map((x) => ({ provider: String(x.provider).slice(0, 80), verdict: String(x.verdict).slice(0, 40), ...(x.detail ? { detail: String(x.detail).slice(0, 200) } : {}), ...(x.checked_at ? { checked_at: String(x.checked_at).slice(0, 40) } : {}) }));
      } catch {}
    }
    if (options.ref) { try { const r = options.ref(u); if (typeof r === "string" && /^[A-Za-z0-9_.:-]{1,64}$/.test(r)) entry.ref = r; } catch {} }
    persist([...queue, entry], uncertain);
    if (options.autoFlush === true && queue.length >= batchSize && !uncertain) {
      flush().then((r) => { try { if(r) options.onEvidence?.(r); } catch {} }, (e) => { try { options.onError?.(e); } catch {} });
    }
  }

  /** Outer wrapper around your paying fetch: records supported settlement responses. */
  function wrap(fetchFn) {
    return async (input, init) => {
      const u = urlOf(input);
      const ctx = {url:u,accepts:[],selected:null};
      return context.run(ctx, async () => {
        const res = await fetchFn(input, init);
        if (!isOwn(u)) await record(u, res, ctx).catch(() => { try { options.onGap?.({code:"LOCAL_RECORDING_FAILED"}); } catch {} });
        return res;
      });
    };
  }

  async function send(batch) {
    const input = { payments: batch, ...(options.ledger ? { ledger: options.ledger } : {}) };
    let res;
    if (mode === "x402") {
      if (!payFetch) throw new Error("x402-spend-evidence: call setPayFetch(payFetch) first (or pass payFetch)");
      res = await payFetch(endpoint + "/_api/x402/spend-evidence", { method: "POST", headers: { "Content-Type": "application/json", "X-AUN-Recovery-Key": recoveryKey }, body: JSON.stringify({ input, buyer: options.buyer }) });
    } else {
      const headers = { "Content-Type": "application/json", ...(mode === "apiKey" ? { Authorization: "Bearer " + options.apiKey } : { "X-AUN-Trial-Id": trialId }) };
      res = await (options.fetch ?? globalThis.fetch)(endpoint + "/_api/v1/spend-evidence", { method: "POST", headers, body: JSON.stringify({ input }) });
    }
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const err = new Error(`x402-spend-evidence: ${res.status} ${body?.error?.code ?? ""} ${body?.error?.message ?? ""}`.trim());
      err.status = res.status; err.body = body; err.batch = batch;
      throw err;
    }
    return body;
  }

  function acknowledged(result,count) {
    return result?.product?.id === "payment.evidence" && result.status === "SUCCESS" && /^[0-9a-f]{64}$/.test(result.evidence?.package_sha256 ?? "") && result.output?.summary?.payments === count;
  }
  /** Send only the queue present at explicit invocation. Returns the last result. */
  async function flush() {
    if (flushing) return flushing;
    if (uncertain) throw new Error("DELIVERY_UNKNOWN: reconcile previous batch before retry");
    if (!queue.length) return null;
    if (mode === 'x402' && !payFetch) throw new Error('setPayFetch required before flush');
    const run = (async () => {
      let last = null;
      let remaining=queue.length;
      while (remaining>0) {
        const batch = queue.slice(0, Math.min(cap,remaining));
        try {
          persist(queue,batch.length,mode==="x402"?randomBytes(32).toString("hex"):null);
          last = await send(batch);
          if (!acknowledged(last,batch.length)) throw new Error("DELIVERY_UNKNOWN: missing or mismatched acknowledgment");
          persist(queue.slice(batch.length),0);
          remaining-=batch.length;
          try { options.onReceipt?.(last); } catch {}
        } catch (e) {
          // Explicit 4xx rejection is not a successful delivery; transport/5xx remain ambiguous.
          if (mode !== "x402" && e.status === 422 && e.body?.error?.code === "EXECUTION_FAILED") persist(queue,0);
          throw e;
        }
      }
      return last;
    })();
    flushing = run;
    try { return await run; } finally { flushing = null; }
  }

  async function recover() {
    if(flushing)throw new Error("flush active");
    if(mode!=="x402"||!uncertain||!recoveryKey)throw new Error("no recoverable x402 batch");
    const run=(async()=>{
      const count=uncertain;
      const res=await (options.fetch??globalThis.fetch)(endpoint+"/_api/x402/recover",{method:"POST",headers:{Authorization:"Bearer "+recoveryKey},redirect:"error",cache:"no-store"});
      const body=await res.json().catch(()=>null);
      if(!res.ok||body?.status!=="SETTLED"||!acknowledged(body.result,count)||body.settlement?.success!==true||body.settlement?.status!=="FACILITATOR_REPORTED"||!/^0x[0-9a-fA-F]{64}$/.test(body.settlement?.transaction??""))throw new Error("DELIVERY_UNKNOWN: recovery not confirmed; do not pay again");
      persist(queue.slice(count),0);try{options.onReceipt?.(body.result);}catch{}return body.result;
    })();
    flushing=run;try{return await run;}finally{flushing=null;}
  }
  return {
    captureFetch,
    recover,
    wrap,
    flush,
    setPayFetch: (f) => { payFetch = f; },
    pending: () => structuredClone(queue),
    deliveryUnknown: () => uncertain > 0,
    reconcile: (decision) => { if(flushing)throw new Error("flush active"); if(!uncertain)throw new Error("no uncertain delivery"); if(decision==="confirmed_delivered")persist(queue.slice(0,uncertain),0); else if(decision==="confirmed_not_delivered")persist(queue,0); else throw new Error("explicit reconciliation required"); },
    trialId,
  };
}

/** One-line convenience: returns a fetch that pays (via your x402 wrapper) and records evidence. */
export function wrapFetchWithEvidence(wrapFetchWithPayment, baseFetch, wallet, options = {}) {
  const ev = createSpendEvidence(options);
  const payFetch = wrapFetchWithPayment(ev.captureFetch(baseFetch), wallet);
  ev.setPayFetch(payFetch);
  const f = ev.wrap(payFetch);
  f.evidence = ev;
  return f;
}
