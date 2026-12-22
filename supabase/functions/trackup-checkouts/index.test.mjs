import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const edge = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
let fnSource = edge.slice(edge.indexOf("function originTracking("), edge.indexOf("\nasync function sendCapiSale"));
fnSource = fnSource.replace("function originTracking(platform:string,raw:any)", "function originTracking(platform,raw)").replaceAll("(n:string)", "(n)").replaceAll("(name:string)", "(name)");
const obj = (value) => value && typeof value === "object" && !Array.isArray(value) ? value : {};
const text = (value) => typeof value === "string" ? value : String(value ?? "");
const originTracking = new Function("obj", "text", "URLSearchParams", fnSource + "; return originTracking;")(obj, text, URLSearchParams);

test("Wiven trackProps preserves the app's trk_ visit ID", () => {
  const id = "trk_mj3abcd1_0123456789abcdef";
  const result = originTracking("wiven", { trackProps: { src: id, utm_campaign: "test_campaign" } });
  assert.equal(result.visit_code, id);
  assert.equal(result.utm_campaign, "test_campaign");
});

test("Wiven checkoutUrl recognizes TrackUp IDs and preserves campaign fields", () => {
  const id = "trk_mj3abcd1_0123456789abcdef";
  const result = originTracking("wiven", { checkoutUrl: "https://checkout.wiven.com.br/checkout/test?trackup_id=" + id + "&utm_campaign=launch&campaign_id=123" });
  assert.equal(result.visit_code, id);
  assert.equal(result.utm_campaign, "launch");
  assert.equal(result.campaign_id, "123");
});

test("legacy tu_ checkout IDs still map to the original hex visit code", () => {
  const id = "a".repeat(32);
  const result = originTracking("wiven", { checkoutUrl: "https://checkout.wiven.com.br/?src=tu_" + id });
  assert.equal(result.visit_code, id);
});

test("Vega webhook tracking fields accept the app's trk_ ID", () => {
  const id = "trk_mj3abcd1_0123456789abcdef";
  const result = originTracking("vega", { data: { src: id, utm_campaign: "spring" } });
  assert.equal(result.visit_code, id);
  assert.equal(result.utm_campaign, "spring");
});

test("CAPI enriches real customer fields and always resolves an event_source_url", () => {
  assert.match(edge, /\[\["first_name","fn"\]/);
  assert.match(edge, /"last_name","ln"/);
  assert.match(edge, /event_name:"Purchase"/);
  // Landing page first, then checkout URL, then the product's most recent
  // landing page, so an unmatched sale still carries a source URL.
  assert.match(edge, /safeEventUrl\(source\?\.landing_url\)\|\|safeEventUrl\(ctx\.checkout_url\)\|\|safeEventUrl\(fallbackLandingUrl\)/);
  // Missing metadata is recorded in coverage, never blocks the Purchase.
  assert.doesNotMatch(edge, /envio bloqueado/);
});

test("Wiven is recognized and app-managed InitiateCheckout is not duplicated", () => {
  const site = readFileSync(new URL("../../../public/trackup-site.js", import.meta.url), "utf8");
  assert.match(site, /checkout\.wiven\.com\.br/);
  assert.match(site, /a\.hasAttribute\("data-trackup-managed"\)/);
});

test("the public tracker sends PageView, ViewContent and InitiateCheckout, never Purchase", () => {
  const site = readFileSync(new URL("../../../public/trackup-site.js", import.meta.url), "utf8");
  assert.match(site, /sendPixel\("PageView"/);
  assert.match(site, /sendPixel\("ViewContent"/);
  assert.match(site, /sendPixel\("InitiateCheckout"/);
  assert.doesNotMatch(site, /sendPixel\("Purchase"/);
});

import {stripTypeScriptTypes} from "node:module";
const source=edge.slice(edge.indexOf("const workerHash="),edge.indexOf("function originTracking("));
const pureSource=stripTypeScriptTypes(source,{mode:"transform"});
const helpers=new Function("obj","text","db","decrypt","fetch",pureSource+"; return {purchaseTime,queueEnvelope,isRetryDue,retryTransient,deliverQueued};");
const fake=helpers(obj,text,{},async()=>"",async()=>{throw Error("must not call Meta")});
const now=Date.now();
const eventTime=Math.floor((now-5000)/1000);
const q=(overrides={})=>({sale_id:"s1",product_id:"p1",pixel_id:"123",event_id:"purchase1",status:"pending",attempts:0,created_at:new Date(now-5000).toISOString(),last_attempt_at:null,last_response:JSON.stringify({queue_version:1,ciphertext:"test-encrypted",retryable:true,event_time:eventTime,time_source:"provider_approval",next_attempt_at:now-1}),...overrides});
test("Uses original payment timestamp from Vega and Wiven, not delivery time",()=>{
 assert.equal(fake.purchaseTime("vega",{approved_at:"2026-12-20T14:00:00Z"}).seconds,Math.floor(Date.parse("2026-12-20T14:00:00Z")/1000));
 assert.equal(fake.purchaseTime("wiven",{transaction:{paidAt:"2026-12-20T13:00:00Z"}}).source,"provider_approval");
 assert.equal(fake.purchaseTime("wiven",{transaction:{createdAt:"2026-12-20T13:00:00Z"}}).source,"webhook_receipt");
});
test("Only eligible real queued events may retry, with lease and bounds",()=>{
 assert.equal(fake.isRetryDue(q(),now),true);
 assert.equal(fake.isRetryDue(q({status:"sent"}),now),false);
 assert.equal(fake.isRetryDue(q({attempts:6}),now),false);
 assert.equal(fake.isRetryDue(q({last_attempt_at:new Date(now-1000).toISOString()}),now),false);
 assert.equal(fake.isRetryDue(q({created_at:new Date(now-25*3600000).toISOString()}),now),false);
 assert.equal(fake.isRetryDue(q({last_response:'{"events_received":0}'}),now),false);
 assert.equal(fake.isRetryDue(q({last_response:JSON.stringify({queue_version:1,ciphertext:"x",retryable:false,event_time:eventTime,next_attempt_at:now-1})}),now),false);
});
test("Only transient errors are retried",()=>{
 assert.equal(fake.retryTransient(429,{}),true);
 assert.equal(fake.retryTransient(503,{}),true);
 assert.equal(fake.retryTransient(400,{error:{is_transient:true}}),true);
 assert.equal(fake.retryTransient(400,{error:{code:100}}),false);
});
test("Claim contention blocks a second outbound request",async()=>{
 const b={update(){return b},eq(){return b},select(){return b},async maybeSingle(){return {data:null,error:null}}};
 let fetchCalls=0;const h=helpers(obj,text,{from:()=>b},async()=>"",async()=>{fetchCalls++;throw Error("unexpected")});
 const result=await h.deliverQueued(q());
 assert.equal(result.sent,false);assert.equal(fetchCalls,0);
});
test("Retry uses identical event ID and original timestamp and clears ciphertext on accepted response",async()=>{
 const row=q(),packet={data:[{event_name:"Purchase",event_time:eventTime,event_id:"purchase1",user_data:{em:["hashed"]}}]};
 let saved=null,calls=0;
 const db={from(name){
  const builder={field:"",update(value){this.value=value;return this},eq(){return this},select(){return this},async maybeSingle(){
   if(name==="trackup_sales")return {data:{status:"approved",product_id:"p1",platform:"vega"},error:null};
   if(name==="trackup_product_pixels")return {data:{enabled:true,pixel_id:"123",access_token_encrypted:"tokenenc",test_event_code:null},error:null};
   return {data:{sale_id:"s1"},error:null};
  },then(resolve){saved=this.value;resolve({error:null});}};
  return builder;
 }};
 const h=helpers(obj,text,db,async val=>val==="tokenenc"?"fake-token":JSON.stringify(packet),async (url,opts)=>{
  calls++;const body=JSON.parse(opts.body);assert.equal(body.data[0].event_id,"purchase1");assert.equal(body.data[0].event_time,eventTime);
  return {ok:true,status:200,json:async()=>({events_received:1,fbtrace_id:"mock"})};
 });
 assert.equal((await h.deliverQueued(row)).sent,true);
 assert.equal(calls,1);assert.equal(saved.status,"sent");assert.equal(JSON.parse(saved.last_response).events_received,1);assert.equal(JSON.parse(saved.last_response).ciphertext,undefined);
});

// Zuptos configuration must never process an unverified order.
test("Zuptos requires its dedicated token and remains in validation mode", async () => {
 const src=stripTypeScriptTypes(edge.slice(edge.indexOf("async function verifyProvider("),edge.indexOf("const workerHash=")),{mode:"transform"});
 const verify=new Function("decrypt","constantTime",src+";return verifyProvider;")(async()=>"mock-token",(a,b)=>a===b);
 const record={provider_secret_encrypted:"mock-encrypted"};
 assert.equal(await verify("zuptos","{}",record,new Headers({"x-zuptos-token":"mock-token"}),{}),true);
 assert.equal(await verify("zuptos","{}",record,new Headers({"x-zuptos-token":"wrong"}),{}),false);
 assert.equal(await verify("zuptos","{}",{},new Headers({"x-zuptos-token":"mock-token"}),{}),false);
 assert.equal(await verify("zuptos","{}",record,new Headers({}),{}),false);
 const branch=edge.slice(edge.indexOf('if(connection.platform==="zuptos"){'),edge.indexOf('// Wiven checkout-session notifications'));
 assert.match(branch,/zuptos_schema_validation_required/);
 assert.match(branch,/422/);
 assert.doesNotMatch(branch,/sendCapiSale|trackup_sales/);
});
test("Zuptos diagnostic records only field structure, not values", () => {
 const fn=new Function(stripTypeScriptTypes(edge.slice(edge.indexOf("function zuptosSchema("),edge.indexOf("async function verifyProvider(")),{mode:"transform"})+";return zuptosSchema;")();
 const shape=fn({event:"PIX_PAID",buyer:{email:"test@example.invalid",cpf:"00000000000"},price:2490});
 assert.deepEqual(shape,{event:"string",buyer:{email:"string",cpf:"string"},price:"number"});
 assert.doesNotMatch(JSON.stringify(shape),/example|000000|2490/);
});
test("Zuptos checkout domain is recognized without tagging the dashboard", () => {
 const site=readFileSync(new URL("../../../public/trackup-site.js",import.meta.url),"utf8");
 const provider=new Function(site.slice(site.indexOf("  function provider("),site.indexOf("  function checkoutUrl("))+";return provider;")();
 assert.equal(provider(new URL("https://app.zuptos.com.br/checkout/test")),"zuptos");
 assert.equal(provider(new URL("https://app.zuptos.com.br/dashboard")),"");
 assert.equal(provider(new URL("https://evil.example/checkout/zuptos")),"");
});
