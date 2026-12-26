import { readFileSync } from "node:fs";
import { test } from "node:test";
import assert from "node:assert/strict";

const edge = readFileSync(new URL("./index.ts", import.meta.url), "utf8");
const fnSource = stripTypeScriptTypes(edge.slice(edge.indexOf("// Accept both Meta UTM layouts"), edge.indexOf("\nasync function enrichTracking")), {mode:"transform"});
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
const source=edge.slice(edge.indexOf("const workerHash="),edge.indexOf("// Accept both Meta UTM layouts"));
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


test("legacy campaign/ad IDs in src and sck coexist with a TrackUp visit token",()=>{
 const token="trk_mj3abcd1_0123456789abcdef";
 const legacy=originTracking("cakto",{data:{src:"120000000000001",sck:"120000000000003",utm_campaign:"Campanha",utm_term:"Conjunto",utm_content:"Anuncio",trackup_id:token}});
 assert.equal(legacy.visit_code,token);
 assert.equal(legacy.campaign_id,"120000000000001");
 assert.equal(legacy.ad_id,"120000000000003");
 assert.equal(legacy.adset_id,"");
});
test("numeric UTMs map to their specific IDs, while names are preserved",()=>{
 const ids=originTracking("vega",{data:{utm_campaign:"120000000000001",utm_term:"120000000000002",utm_content:"120000000000003"}});
 assert.deepEqual([ids.campaign_id,ids.adset_id,ids.ad_id],["120000000000001","120000000000002","120000000000003"]);
 const names=originTracking("vega",{data:{utm_campaign:"Campanha",utm_term:"Conjunto",utm_content:"Anuncio"}});
 assert.deepEqual([names.campaign_id,names.adset_id,names.ad_id],["","",""]);
 assert.equal(names.utm_campaign,"Campanha");
});
test("utm_id is ambiguous; dedicated IDs take priority and unresolved macros are ignored",()=>{
 const a=originTracking("wiven",{trackProps:{utm_id:"120000000000003",ad_id:"120000000000003",campaign_id:"{{campaign.id}}"}});
 assert.equal(a.campaign_id,"");assert.equal(a.ad_id,"120000000000003");
 const b=originTracking("vega",{data:{utm_campaign:"120000000000009",campaign_id:"120000000000001",utm_id:"120000000000003",ad_id:"120000000000003"}});
 assert.equal(b.campaign_id,"120000000000001");
});
test("checkout URL token is found even when a numeric legacy field exists",()=>{
 const token="trk_mj3abcd1_0123456789abcdef";
 const result=originTracking("vega",{data:{src:"120000000000001",checkout_url:"https://checkout.example/?trackup_id="+token+"&campaign_id=120000000000001&adset_id=120000000000002&ad_id=120000000000003"}});
 assert.equal(result.visit_code,token);
 assert.equal(result.adset_id,"120000000000002");
});

test("old Meta source and medium aliases normalize consistently",()=>{
 const result=originTracking("vega",{data:{utm_source:"ig",utm_medium:"paid"}});
 assert.equal(result.utm_source,"instagram");assert.equal(result.utm_medium,"paid_social");
});
test("names are enriched only from a unique complete hierarchy for the same product",async()=>{
 const code=stripTypeScriptTypes(edge.slice(edge.indexOf("// Accept both Meta UTM layouts"),edge.indexOf("\nasync function sendCapiSale")),{mode:"transform"});
 const row={campaign_id:"120000000000001",adset_id:"120000000000002",ad_id:"120000000000003"};
 const makeDb=rows=>({from(name){assert.equal(name,"trackup_page_visits");return {select(){return this},eq(){return this},not(){return this},async limit(){return {data:rows,error:null}}}}});
 const make=rows=>new Function("obj","text","db",code+";return {originTracking,enrichTracking};")(obj,text,makeDb(rows));
 for(const rows of [[row,row],[row,{...row,ad_id:"120000000000004"}]]){
  const h=make(rows);
  const attr=h.originTracking("vega",{data:{utm_campaign:"Campanha",utm_term:"Conjunto",utm_content:"Anuncio",utm_id:"120000000000003"}});
  const result=await h.enrichTracking("product",attr);
  assert.equal(result.ad_id,rows[0].ad_id===rows[1].ad_id?row.ad_id:"");
 }
});


// Replacement-pixel replay retains the original approval time and is never automatic.
const replaySource=stripTypeScriptTypes(edge.slice(edge.indexOf("function originalResponse"),edge.indexOf("async function getOwner")), {mode:"transform"});
const replayEligibility=new Function("obj","text","RETRY_WINDOW_MS",replaySource+";return replayEligibility;")(obj,text,86400000);
const replayNow=Date.parse("2026-12-26T12:30:00Z");
const replaySaleRow={status:"approved",platform:"hotmart",tracking_visit_code:"real-visit"};
const replayPixel={pixel_id:"2222222222222",enabled:true,updated_at:"2026-12-26T12:00:00Z"};
const replayDelivery={status:"sent",pixel_id:"1111111111111",last_response:JSON.stringify({event_time:Math.floor(replayNow/1000)-3600,time_source:"provider_approval",events_received:1})};
test("replacement replay requires an approved Hotmart sale sent to an older pixel",()=>{
 assert.equal(replayEligibility(replaySaleRow,replayDelivery,replayPixel,replayNow).eligible,true);
 assert.equal(replayEligibility({...replaySaleRow,status:"refunded"},replayDelivery,replayPixel,replayNow).eligible,false);
 assert.equal(replayEligibility(replaySaleRow,{...replayDelivery,pixel_id:replayPixel.pixel_id},replayPixel,replayNow).eligible,false);
 assert.equal(replayEligibility(replaySaleRow,replayDelivery,{...replayPixel,test_event_code:"TEST"},replayNow).eligible,false);
 assert.equal(replayEligibility(replaySaleRow,replayDelivery,replayPixel,replayNow+86400000).eligible,false);
});
test("replay blocks duplicates, pending and uncertain states; rejected permits a changed configuration only",()=>{
 const prev=JSON.parse(replayDelivery.last_response);
 for(const status of ["sent","pending","uncertain","rejected"]){
  const d={...replayDelivery,last_response:JSON.stringify({...prev,manual_replays:{[replayPixel.pixel_id]:{status,pixel_updated_at:replayPixel.updated_at}}})};
  assert.equal(replayEligibility(replaySaleRow,d,replayPixel,replayNow).eligible,false);
  const changed={...replayPixel,updated_at:"2026-12-26T12:20:00Z"};
  assert.equal(replayEligibility(replaySaleRow,d,changed,replayNow).eligible,status==="rejected");
 }
});
test("manual replay sends the real original event once and preserves successful original receipt",async()=>{
 const sale={...replaySaleRow,id:"44e63bdb-beec-40c1-b08c-c818e651bdd0",product_id:"product",amount:16.89,currency:"EUR",transaction_id:"real-order"};
 const eventId="trackup_purchase_"+sale.id.replace(/-/g,"");
 const currentTime=Math.floor(Date.now()/1000)-60;
 const original={event_time:currentTime,time_source:"provider_approval",events_received:1,fbtrace_id:"old-trace"};
 const delivery={...replayDelivery,product_id:"product",event_id:eventId,last_response:JSON.stringify(original)};
 const pixel={...replayPixel,access_token_encrypted:"encrypted",updated_at:new Date().toISOString()};
 const visit={fbp:"real-fbp",fbc:"real-fbc",landing_url:"https://example.com/page",user_agent:"real-UA"};
 const rows={trackup_sales:sale,trackup_products:{id:"product"},trackup_meta_deliveries:delivery,trackup_product_pixels:pixel,trackup_page_visits:visit};
 const db={from(table){let change=null;const filters=[];const q={select(){return q;},update(v){change=v;return q;},eq(k,v){filters.push([k,v]);return q;},async maybeSingle(){const row=rows[table];if(change){if(filters.some(([k,v])=>row[k]!==v))return {data:null};Object.assign(row,change);}return {data:row};}};return q;}};
 delivery.sale_id=sale.id;
 const calls=[];
 const fn=new Function("obj","text","RETRY_WINDOW_MS","db","OWNER","json","safeEventUrl","decrypt","safeMetaResponse","fetch",replaySource+";return replayPurchase;")(obj,text,86400000,db,"owner",(data,status=200)=>({data,status}),v=>v,async()=> "valid-token",v=>v,async(url,req)=>{calls.push({url,body:JSON.parse(req.body)});return {ok:true,status:200,json:async()=>({events_received:1,fbtrace_id:"new-trace"})};});
 const result=await fn({sale_id:sale.id,pixel_id:pixel.pixel_id});
 assert.equal(result.data.ok,true);
 assert.equal(calls.length,1);
 assert.equal(calls[0].body.data[0].event_id,eventId);
 assert.equal(calls[0].body.data[0].event_time,currentTime);
 assert.equal(calls[0].body.data[0].custom_data.value,16.89);
 assert.equal(calls[0].body.data[0].user_data.fbc,"real-fbc");
 assert.equal(delivery.pixel_id,replayDelivery.pixel_id);
 assert.equal(delivery.status,"sent");
 const audit=JSON.parse(delivery.last_response);
 assert.equal(audit.fbtrace_id,"old-trace");
 assert.equal(audit.manual_replays[pixel.pixel_id].status,"sent");
 assert.equal((await fn({sale_id:sale.id,pixel_id:pixel.pixel_id})).status,409);
 assert.equal(calls.length,1);
});
