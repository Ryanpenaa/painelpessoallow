import {createClient} from "npm:@supabase/supabase-js@2.58.0";
const db=createClient(Deno.env.get("SUPABASE_URL")||"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",{auth:{persistSession:false,autoRefreshToken:false}});
const OWNER="29108500195472336";
const origin="https://painelpessoallow.lovable.app";
const endpoint="https://ystxfmrhbqybdilmuzwc.supabase.co/functions/v1/trackup-checkouts";
const secret=Deno.env.get("META_APP_SECRET")||"";
const cors={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,content-type,apikey","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers:cors});
const utf8=new TextEncoder();
const sha=async (input:string)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",utf8.encode(input))),n=>n.toString(16).padStart(2,"0")).join("");
const bytes=(n=32)=>Array.from(crypto.getRandomValues(new Uint8Array(n)),x=>x.toString(16).padStart(2,"0")).join("");
const toB64=(a:Uint8Array)=>btoa(String.fromCharCode(...a));
const fromB64=(s:string)=>Uint8Array.from(atob(s),x=>x.charCodeAt(0));
async function key(){return crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",utf8.encode("trackup-checkout-webhooks-v1:"+secret)),{name:"AES-GCM"},false,["encrypt","decrypt"]);}
async function encrypt(plain:string){const iv=crypto.getRandomValues(new Uint8Array(12));const a=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},await key(),utf8.encode(plain)));return toB64(iv)+"."+toB64(a);}
async function decrypt(cipher:string){const [iv,body]=cipher.split(".");return new TextDecoder().decode(await crypto.subtle.decrypt({name:"AES-GCM",iv:fromB64(iv)},await key(),fromB64(body)));}
const constantTime=(a:string,b:string)=>{if(a.length!==b.length)return false;let n=0;for(let i=0;i<a.length;i++)n|=a.charCodeAt(i)^b.charCodeAt(i);return n===0;};
const text=(a:unknown)=>typeof a==="string"?a:String(a??"");
const obj=(a:unknown):Record<string,any>=>a&&typeof a==="object"&&!Array.isArray(a)?a as Record<string,any>:{};
const num=(a:unknown)=>{const x=Number(a);return Number.isFinite(x)?x:0;};
const normalizePII=(value:unknown)=>text(value).normalize("NFD").replace(/[\u0300-\u036f]/g,"").trim().toLowerCase();
const hashPII=(value:unknown)=>sha(normalizePII(value));
function safeEventUrl(value:unknown){
 try{const u=new URL(text(value));if(u.protocol!=="https:"&&u.protocol!=="http:")return null;return u.origin+u.pathname.slice(0,1500);}catch{return null;}
}
const payment=(s:unknown)=>{const a=text(s).toLowerCase();if(a.includes("pix"))return "pix";if(a.includes("credit")||a.includes("card")||a.includes("cartao"))return "card";if(a.includes("boleto")||a.includes("billet"))return "boleto";return "other";};
const status=(v:unknown,evt:unknown)=>{const a=(text(v)+" "+text(evt)).toLowerCase();
 if(/charge.?back|dispute/.test(a))return "chargeback";
 if(/refund|estorn|reembols/.test(a))return "refunded";
 if(/cancel|expir/.test(a))return "canceled";
 if(/refus|reprov|reject|declin/.test(a))return "refused";
 if(/approv|paid|complet|renewed/.test(a))return "approved";
 if(/pend|wait|pix_gerado|boleto_gerado|in_process|in_dispute/.test(a))return "pending";
 return "other";
};
type Normalized={id:string;kind:string;status:string;payment_method:string;amount:number;currency:string;product_id:string|null;created_at:string|null};
function normalize(platform:string,raw:any):Normalized{
 const root=obj(raw);const d=obj(root.data);const purchase=obj(d.purchase);
 const currency=text(d.currency||purchase.currency||"BRL").toUpperCase().slice(0,3);
 const created=text(d.created_at||d.order_date||purchase.order_date||root.created_at||"");
 const event=text(root.event||root.event_type||root.type||d.event||d.status||root.status||"");
 if(platform==="wiven"){
  const tx=obj(root.transaction);
  const items=Array.isArray(root.orderItems)?root.orderItems:Array.isArray(tx.orderItems)?tx.orderItems:[];
  const states:Record<string,string>={TRANSACTION_CREATED:"pending",TRANSACTION_PAID:"approved",TRANSACTION_CANCELED:"canceled",TRANSACTION_REFUNDED:"refunded",TRANSACTION_CHARGED_BACK:"chargeback"};
  const rawAmount=tx.amount;
  const c=text(tx.currency).toUpperCase();
  return {id:text(tx.id),kind:event,status:states[event]||"other",payment_method:payment(tx.paymentMethod),
    amount:typeof rawAmount==="number"&&Number.isFinite(rawAmount)&&rawAmount>=0?rawAmount:-1,currency:/^[A-Z]{3}$/.test(c)?c:"",product_id:text(obj(obj(items[0]).product).id)||null,created_at:text(tx.createdAt)||null};
 }
 if(platform==="cakto"){
  const x=Object.keys(d).length?d:root;
  const prod=obj(x.product);const offer=obj(x.offer);
  return {id:text(x.id||x.order_id||x.transaction_id||""),
   kind:event,status:status(x.status||root.status,event),payment_method:payment(x.paymentMethod||x.payment_method||obj(x.payment).method),
   amount:num(x.amount||x.total_amount||x.total||0),currency,product_id:text(prod.id||x.product_id||offer.product_id||"")||null,created_at:created||null};
 }
 if(platform==="hotmart"){
  const x=Object.keys(d).length?d:root;const px=obj(x.purchase);
  return {id:text(px.transaction||x.transaction||x.transaction_id||""),
   kind:event,status:status(px.status||x.status,event),payment_method:payment(px.payment?.type||obj(px.payment).type||x.payment_type),
   amount:num(obj(px.price).value||obj(px.full_price).value||0),currency:text(obj(px.price).currency_value||obj(px.price).currency||"BRL").toUpperCase().slice(0,3),
   product_id:text(obj(x.product).id??x.product_id??"")||null,created_at:created||null};
 }
 if(platform==="vega"){
  const x=Object.keys(d).length?d:root;
  const products=Array.isArray(x.products)?x.products:[];
  return {id:text(x.transaction_token||x.transaction_id||""),
   kind:event,status:status(x.status||x.payment_status,event),payment_method:payment(x.method||x.payment_type),
   amount:num(x.total_price)/(x.transaction_token?100:1),currency:text(x.currency||"BRL").toUpperCase().slice(0,3),
   product_id:text(obj(products[0]).code||"")||null,created_at:created||null};
 }
 const x=Object.keys(d).length?d:root;
 return {id:text(x.transaction_id||x.id||""),kind:event,status:status(x.status,event),
 payment_method:payment(x.payment_method),amount:num(x.amount),currency,product_id:text(x.product_id||"")||null,created_at:created||null};
}
function zuptosSchema(raw:unknown,depth=0):unknown{
 if(depth>=5)return Array.isArray(raw)?"array":raw===null?"null":typeof raw;
 if(raw===null)return "null";
 if(Array.isArray(raw))return raw.length?[zuptosSchema(raw[0],depth+1)]:[];
 if(typeof raw==="object")return Object.fromEntries(Object.entries(raw as Record<string,unknown>).filter(([k])=>/^[A-Za-z_][A-Za-z0-9_.-]{0,63}$/.test(k)).slice(0,30).map(([k,v])=>[k,zuptosSchema(v,depth+1)]));
 return typeof raw;
}
async function verifyProvider(platform:string,body:string,record:any,headers:Headers,parsed:any){
 if(platform==="zuptos"){
  if(!record.provider_secret_encrypted)return false;
  const supplied=headers.get("x-zuptos-token")||"";
  if(!supplied)return false;
  return constantTime(supplied,await decrypt(record.provider_secret_encrypted));
 }
 if(platform==="wiven"){
  if(!record.provider_secret_encrypted)return false;
  const supplied=text(obj(parsed).token);
  if(!supplied)return false;
  const stored=text(record.provider_secret_encrypted);
  if(/^sha256:[a-f0-9]{64}$/.test(stored))return constantTime(await sha("wiven:"+record.id+":"+supplied),stored.slice(7));
  return constantTime(supplied,await decrypt(stored));
 }
 if(platform==="cakto"){
  if(!record.provider_secret_encrypted)return false;
  const secret=await decrypt(record.provider_secret_encrypted);
  if(constantTime(text(obj(parsed).secret),secret))return true;
  const stamp=headers.get("x-cakto-timestamp")||"";
  const signature=headers.get("x-cakto-signature")||"";
  if(stamp&&signature){
   const parsedStamp=Number(stamp);
   const ms=parsedStamp<1e11?parsedStamp*1000:parsedStamp;
   if(!Number.isFinite(ms)||Math.abs(Date.now()-ms)>300000)return false;
   const mac=await crypto.subtle.importKey("raw",utf8.encode(secret),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
   const bytesResult=new Uint8Array(await crypto.subtle.sign("HMAC",mac,utf8.encode(stamp+"."+body)));
   const expected="v1="+Array.from(bytesResult,x=>x.toString(16).padStart(2,"0")).join("");
   return constantTime(signature,expected);
  }
  // Legacy Cakto payload can supply the configured secret as an authenticated field.
  return constantTime(text(obj(parsed).secret),secret);
 }
 if(platform==="hotmart"){
  if(!record.provider_secret_encrypted)return false;
  return constantTime(headers.get("x-hotmart-hottok")||"",await decrypt(record.provider_secret_encrypted));
 }
 // Vega doesn't document a verification signature on its published webhook model.
 // The 256-bit per-product URL secret is mandatory, and never a public API key.
 return true;
}
const workerHash="ed50668b040d670ebf0551495bded59f74de57564007cf06d35cf44726220bba"; // SHA-256 of the dedicated Vault credential; NOT the credential.
const RETRY_WINDOW_MS=24*60*60*1000, MAX_EVENT_AGE_MS=7*24*60*60*1000-60000, MAX_ATTEMPTS=6, LEASE_MS=120000;
const BACKOFF_MS=[60000, 5*60000, 15*60000, 60*60000, 4*60*60000, 4*60*60000];
const timeMs=(v:unknown):number=>{
 if(!v)return NaN;
 if(typeof v==="number"||/^\d{10,13}$/.test(text(v))){const n=Number(v);return n<1e12?n*1000:n;}
 return Date.parse(text(v));
};
function purchaseTime(platform:string,raw:any){
 const root=obj(raw),x=Object.keys(obj(root.data)).length?obj(root.data):root;
 const tx=obj(root.transaction),purchase=obj(x.purchase);
 const values=platform==="wiven"?[tx.paidAt,tx.paid_at,tx.approvedAt,root.paidAt]:
 platform==="hotmart"?[purchase.approved_date,purchase.approved_at,x.approved_at]:
 [x.approved_at,x.paid_at,x.approvedAt,x.paidAt,root.approved_at,root.paid_at];
 for(const v of values){const ms=timeMs(v);if(Number.isFinite(ms)&&ms>0)return {seconds:Math.floor(Math.min(ms,Date.now())/1000),source:"provider_approval"};}
 return {seconds:Math.floor(Date.now()/1000),source:"webhook_receipt"};
}
// Pending/failed deliveries store a versioned encrypted outbox in last_response,
// already a private service-role-only table. Successful responses clear ciphertext.
// No raw identifiers, payment data, or secrets are stored in diagnostics.
function queueEnvelope(value:unknown){
 try{const parsed=JSON.parse(text(value));return parsed?.queue_version===1&&typeof parsed.ciphertext==="string"?parsed:null;}catch{return null;}
}
function isRetryDue(row:any,now=Date.now()){
 const env=queueEnvelope(row.last_response);
 if(!env||env.retryable!==true||row.status==="sent"||Number(row.attempts)>=MAX_ATTEMPTS)return false;
 if(now-Date.parse(row.created_at)>=RETRY_WINDOW_MS||now-env.event_time*1000>=MAX_EVENT_AGE_MS)return false;
 if(row.last_attempt_at&&row.status==="pending"&&now-Date.parse(row.last_attempt_at)<LEASE_MS)return false;
 return Number(env.next_attempt_at)<=now;
}
function retryTransient(httpStatus:number,result:any){
 return httpStatus===429||httpStatus>=500||result?.error?.is_transient===true||[1,2,4,17,32,613].includes(Number(result?.error?.code));
}
const safeMetaResponse=(value:any)=>({events_received:Number(value?.events_received||0),fbtrace_id:text(value?.fbtrace_id||value?.error?.fbtrace_id).slice(0,120)||null,error_code:Number(value?.error?.code||0)||null,error_subcode:Number(value?.error?.error_subcode||0)||null});
async function deliverQueued(row:any){
 const env=queueEnvelope(row.last_response);
 if(!isRetryDue(row)||!env)return {sent:false,reason:"Envio não elegível"};
 const nextAttempt=Number(row.attempts)+1,now=new Date().toISOString();
 // Compare-and-swap claim: duplicate webhook/worker requests cannot both claim.
 const {data:claim,error:claimError}=await db.from("trackup_meta_deliveries").update({attempts:nextAttempt,status:"pending",last_attempt_at:now})
  .eq("sale_id",row.sale_id).eq("status",row.status).eq("attempts",row.attempts).select("sale_id").maybeSingle();
 if(claimError||!claim)return {sent:false,reason:"Envio já em andamento"};
 const finish=async(status:string,information:any)=>{
  const {error}=await db.from("trackup_meta_deliveries").update({status,last_response:JSON.stringify(information)}).eq("sale_id",row.sale_id).eq("attempts",nextAttempt);
  if(error)throw new Error("Falha ao salvar resultado CAPI");
 };
 const fail=async(detail:string,retryable:boolean,meta:any={})=>{
  const eligible=retryable&&nextAttempt<MAX_ATTEMPTS&&Date.now()-env.event_time*1000<MAX_EVENT_AGE_MS;
  await finish("failed",eligible?{...env,retryable:true,next_attempt_at:Date.now()+BACKOFF_MS[Math.min(nextAttempt-1,BACKOFF_MS.length-1)],last_error:detail,meta}:{queue_version:1,retryable:false,event_time:env.event_time,time_source:env.time_source,last_error:detail,meta});
  return {sent:false,reason:detail};
 };
 let packet:any;
 try{packet=JSON.parse(await decrypt(env.ciphertext));}catch{return await fail("Fila criptografada inválida; revisar manualmente",false);}
 const {data:sale,error:saleErr}=await db.from("trackup_sales").select("status,product_id,platform").eq("id",row.sale_id).maybeSingle();
 const {data:pixel,error:pixelErr}=await db.from("trackup_product_pixels").select("pixel_id,access_token_encrypted,enabled,test_event_code").eq("product_id",row.product_id).maybeSingle();
 if(saleErr||pixelErr)return await fail("Falha temporária ao consultar venda/pixel",true);
 if(!sale||sale.status!=="approved"||sale.product_id!==row.product_id)return await fail("Venda não está aprovada",false);
 if(!pixel?.enabled||!pixel.access_token_encrypted)return await fail("Pixel desativado ou sem token; aguardar revisão",true);
 if(pixel.pixel_id!==row.pixel_id||text(pixel.test_event_code)!==text(packet.test_event_code))return await fail("Pixel ou modo de teste mudou; revisar manualmente",false);
 if(sale.platform==="wiven"&&sale.product_id!=="de2cc60f-8ac4-44a3-bca8-b629f613aa12")return await fail("CAPI Wiven não autorizada para este produto",false);
 const ev=packet?.data?.[0];
 if(!ev||ev.event_name!=="Purchase"||ev.event_id!==row.event_id||ev.event_time!==env.event_time)return await fail("Evento inconsistente",false);
 try{
  const token=await decrypt(pixel.access_token_encrypted);
  const response=await fetch("https://graph.facebook.com/v24.0/"+pixel.pixel_id+"/events",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({...packet,access_token:token}),signal:AbortSignal.timeout(12000)});
  const result=await response.json().catch(()=>({}));
  const meta=safeMetaResponse(result);
  if(response.ok&&meta.events_received>0){
   await finish("sent",{...meta,event_time:env.event_time,time_source:env.time_source,delivery_attempts:nextAttempt});
   return {sent:true,reason:"CAPI Meta recebido"};
  }
  return await fail("Meta não confirmou o evento",retryTransient(response.status,result),meta);
 }catch(e){
  // A timeout can mean Meta received the event but the HTTP response was lost.
  // Retry the exact same event_id/time/pixel only within the short dedup window.
  return await fail("Falha temporária de rede Meta",true);
 }
}
async function retryPending(){
 const {data,error}=await db.from("trackup_meta_deliveries").select("sale_id,product_id,pixel_id,event_id,status,attempts,last_response,last_attempt_at,created_at").in("status",["pending","failed"]).lt("attempts",MAX_ATTEMPTS).gte("created_at",new Date(Date.now()-RETRY_WINDOW_MS).toISOString()).order("created_at",{ascending:true}).limit(100);
 if(error)throw new Error("Falha ao consultar fila");
 const due=(data||[]).filter(r=>isRetryDue(r)).slice(0,5);
 const results=await Promise.allSettled(due.map(deliverQueued));
 return {eligible:due.length,sent:results.filter(r=>r.status==="fulfilled"&&r.value.sent).length,not_sent:results.filter(r=>r.status==="rejected"||!r.value.sent).length};
}
function localDay(ms:number){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(ms));
 const p=(type:string)=>parts.find(v=>v.type===type)?.value;
 return p("year")+"-"+p("month")+"-"+p("day");
}
async function healthData(){
 const {data:products,error:pe}=await db.from("trackup_products").select("id,name").eq("owner_meta_id",OWNER);
 if(pe)throw new Error("Falha ao consultar produtos");
 const ids=(products||[]).map(p=>p.id);if(!ids.length)return {groups:[],vega_daily:[],as_of:new Date().toISOString(),limited:false};
 const cutoff=new Date(Date.now()-8*86400000).toISOString();
 const {data:sales,error:se}=await db.from("trackup_sales").select("id,product_id,platform,provider_product_id,last_event_at,created_at").in("product_id",ids).eq("status","approved").gte("last_event_at",cutoff).order("last_event_at",{ascending:false}).limit(1000);
 if(se)throw new Error("Falha ao consultar vendas");
 const saleIds=(sales||[]).map(s=>s.id);
 const dm=new Map<string,any>();
 for(let i=0;i<saleIds.length;i+=100){
  const {data:delivery,error:de}=await db.from("trackup_meta_deliveries").select("sale_id,status,attempts,last_response,created_at,last_attempt_at").in("sale_id",saleIds.slice(i,i+100));
  if(de)throw new Error("Falha ao consultar entregas");
  for(const d of delivery||[])dm.set(d.sale_id,d);
 }
 const pm=new Map((products||[]).map(p=>[p.id,p.name]));
 const groups=new Map<string,any>(),vegaDaily=new Map<string,any>();
 const today=localDay(Date.now()),start=localDay(Date.now()-6*86400000);
 for(const s of sales||[]){
  const d=dm.get(s.id);let meta:any={};
  try{meta=JSON.parse(d?.last_response||"{}");}catch{}
  const date=localDay(Number.isFinite(meta.event_time)?meta.event_time*1000:Date.parse(s.last_event_at||s.created_at));
  if(date<start||date>today)continue;
  const key=s.product_id+"|"+s.platform;
  if(!groups.has(key))groups.set(key,{product_id:s.product_id,product_name:pm.get(s.product_id),platform:s.platform,approved:0,sent:0,failed:0,pending:0,missing:0,retryable:0,needs_review:0,legacy_date:0});
  const g=groups.get(key);g.approved++;if(!Number.isFinite(meta.event_time))g.legacy_date++;
  if(d?.status==="sent")g.sent++;else if(!d)g.missing++;else if(d.status==="failed")g.failed++;else g.pending++;
  if(d?.status!=="sent"&&d){const e=queueEnvelope(d.last_response);if(e?.retryable&&Number(d.attempts)<MAX_ATTEMPTS&&Date.now()-Date.parse(d.created_at)<RETRY_WINDOW_MS&&Date.now()-e.event_time*1000<MAX_EVENT_AGE_MS)g.retryable++;else g.needs_review++;}
  if(pm.get(s.product_id)==="MEC - BR"&&s.platform==="vega"&&["3MKJ1N","3N1GNC"].includes(s.provider_product_id)){
   const k=date+"|"+s.provider_product_id;
   if(!vegaDaily.has(k))vegaDaily.set(k,{date,external_product_id:s.provider_product_id,received:0,sent:0,approximate_date:0});
   const v=vegaDaily.get(k);v.received++;if(d?.status==="sent")v.sent++;if(!Number.isFinite(meta.event_time))v.approximate_date++;
  }
 }
 return {groups:[...groups.values()],vega_daily:[...vegaDaily.values()],as_of:new Date().toISOString(),from:start,to:today,limited:(sales||[]).length===1000};
}

// Accept both Meta UTM layouts without treating a name or click token as an entity ID.
function trackingValue(value:unknown):string{
 if(typeof value!=="string"&&!(typeof value==="number"&&Number.isSafeInteger(value)))return "";
 const v=String(value).trim();
 return !v||/\{\{|\}\}|^(undefined|null|none)$/i.test(v)?"":v.slice(0,200);
}
const trackingId=(v:unknown)=>/^\d{1,30}$/.test(trackingValue(v))?trackingValue(v):"";
const legacyId=(v:unknown)=>/^\d{8,30}$/.test(trackingValue(v))?trackingValue(v):"";
function normalizeTracking(field:(name:string)=>string){
 const rawSource=field("utm_source"),rawMedium=field("utm_medium");
 const sourceAliases:Record<string,string>={fb:"facebook",facebook:"facebook",ig:"instagram",instagram:"instagram"};
 const utm_source=Object.prototype.hasOwnProperty.call(sourceAliases,rawSource.toLowerCase())?sourceAliases[rawSource.toLowerCase()]:rawSource;
 const utm_medium=/^(paid|paid_social)$/i.test(rawMedium)&&/^(facebook|instagram)$/.test(utm_source)?"paid_social":rawMedium;
 const utm_campaign=field("utm_campaign"),utm_term=field("utm_term"),utm_content=field("utm_content");
 const src=legacyId(field("src")),sck=legacyId(field("sck"));
 // Old Cakto links put the Meta campaign/ad IDs in src/sck. Accept the
 // pair only, never a lone numeric checkout/provider code.
 const legacyPair=!!src&&!!sck&&src!==sck;
 const campaign_id=trackingId(field("campaign_id"))||trackingId(field("campaignId"))||legacyId(utm_campaign)||(legacyPair?src:"");
 const adset_id=trackingId(field("adset_id"))||trackingId(field("adsetId"))||legacyId(utm_term);
 const ad_id=trackingId(field("ad_id"))||trackingId(field("adId"))||legacyId(utm_content)||(legacyPair?sck:"");
 // utm_id historically held either campaign.id or ad.id. Keep it only
 // as a candidate for corroboration; never promote it blindly.
 return {utm_source,utm_medium,utm_campaign,utm_term,utm_content,campaign_id:campaign_id&&(campaign_id!==ad_id&&campaign_id!==adset_id)?campaign_id:"",adset_id:adset_id&&adset_id!==ad_id?adset_id:"",ad_id,utm_id:legacyId(field("utm_id"))};
}

function originTracking(platform:string,raw:any){
 const root=obj(raw),d=obj(root.data),x=Object.keys(d).length?d:root;
 const tx=obj(root.transaction),checkout=obj(x.checkout),purchase=obj(x.purchase);
 const sources=[obj(root.trackProps),obj(tx.trackProps),obj(x.trackProps),checkout,x,obj(x.tracking),obj(x.utm),obj(x.utms),obj(purchase.origin),root];
 const urls=[root.checkoutUrl,x.checkoutUrl,x.checkout_url,checkout.url,checkout.checkoutUrl,tx.checkoutUrl];
 const queries=urls.flatMap(value=>{try{return [new URL(text(value)).searchParams];}catch{return [];}});
 const values=(name:string)=>[...sources.map(s=>trackingValue(s[name])),...queries.map(q=>trackingValue(q.get(name)))].filter(Boolean);
 const field=(name:string)=>values(name)[0]||"";
 // An older src/sck value must not mask a valid TrackUp token elsewhere.
 // Explicit trackup_id wins; other supported fields retain provider order.
 const keys=platform==="hotmart"?["trackup_id","xcod","sck","click_id","src"]:platform==="cakto"?["trackup_id","sck","src","click_id","xcod"]:["trackup_id","src","sck","xcod","click_id"];
 const tokens=keys.flatMap(k=>values(k)).map(v=>v.match(/(?:^|[^a-z0-9_])(tu_[a-f0-9]{24,64}|trk_[a-z0-9_]{18,60})(?![a-z0-9_])/i)?.[1]).filter(Boolean);
 const token=tokens[0]||null;
 const visitCode=token?.toLowerCase().startsWith("tu_")?token.slice(3):token;
 return {visit_code:visitCode,...normalizeTracking(field)};
}

async function enrichTracking(productId:string,attr:ReturnType<typeof originTracking>){
 try{
  // Exact product + visit ID is the strongest available evidence.
  if(attr.visit_code){
   const {data:visit}=await db.from("trackup_page_visits")
    .select("campaign_id,adset_id,ad_id,utm_campaign,utm_content,utm_term")
    .eq("product_id",productId).eq("visit_code",attr.visit_code).maybeSingle();
   if(visit){
    const known=normalizeTracking(k=>trackingValue(visit[k]));
    const idKeys=["campaign_id","adset_id","ad_id"] as const;
    if(idKeys.every(k=>!attr[k]||!known[k]||attr[k]===known[k])){
     for(const k of [...idKeys,"utm_campaign","utm_content","utm_term"] as const)if(!attr[k]&&known[k])attr[k]=known[k];
    }
   }
  }
  // Names alone are eligible only if the exact full hierarchy is known
  // for this product and matches one unique ID tuple. Never guess by a
  // campaign or creative name alone, or from an arbitrary recent visit.
  if(!attr.campaign_id||!attr.adset_id||!attr.ad_id){
   if(attr.utm_campaign&&attr.utm_term&&attr.utm_content&&!legacyId(attr.utm_campaign)&&!legacyId(attr.utm_term)&&!legacyId(attr.utm_content)){
    const {data:rows,error}=await db.from("trackup_page_visits").select("campaign_id,adset_id,ad_id")
     .eq("product_id",productId).eq("utm_campaign",attr.utm_campaign).eq("utm_term",attr.utm_term).eq("utm_content",attr.utm_content)
     .not("campaign_id","is",null).not("adset_id","is",null).not("ad_id","is",null).limit(201);
    if(!error&&rows&&rows.length<201){
     const tuples=new Map<string,any>();
     for(const r of rows){
      const c=legacyId(r.campaign_id),a=legacyId(r.adset_id),d=legacyId(r.ad_id);
      if(c&&a&&d&&new Set([c,a,d]).size===3)tuples.set([c,a,d].join(":"),{campaign_id:c,adset_id:a,ad_id:d});
     }
     if(tuples.size===1){
      const known=[...tuples.values()][0];
      if((!attr.utm_id||[known.campaign_id,known.ad_id].includes(attr.utm_id))&&["campaign_id","adset_id","ad_id"].every(k=>!attr[k as "campaign_id"|"adset_id"|"ad_id"]||attr[k as "campaign_id"|"adset_id"|"ad_id"]===known[k])){
       attr.campaign_id||=known.campaign_id;attr.adset_id||=known.adset_id;attr.ad_id||=known.ad_id;
      }
     }
    }
   }
  }
 }catch(e){console.warn("UTM enrichment unavailable",e instanceof Error?e.message:"error");}
 return attr;
}

async function sendCapiSale(sale:any,ctx:any){
 const {data:pixel}=await db.from("trackup_product_pixels").select("pixel_id,access_token_encrypted,enabled,test_event_code").eq("product_id",sale.product_id).maybeSingle();
 if(!pixel?.enabled||!pixel.access_token_encrypted)return {sent:false,reason:"Pixel/CAPI não configurado"};
 const eventId="trackup_purchase_"+sale.id.replace(/-/g,"");
 const {data:existing}=await db.from("trackup_meta_deliveries").select("status").eq("sale_id",sale.id).maybeSingle();
 if(existing?.status==="sent")return {sent:true,reason:"já enviado"};
 if(existing?.status==="pending")return {sent:false,reason:"envio em andamento"};
 if(existing?.status==="failed")return {sent:false,reason:"falhou anteriormente, requer reenvio"};
 let source:any=null;
 if(ctx.visit_code){
  const result=await db.from("trackup_page_visits").select("fbp,fbc,landing_url,user_agent,ip_encrypted,created_at,campaign_id,adset_id,ad_id,utm_campaign").eq("product_id",sale.product_id).eq("visit_code",ctx.visit_code).maybeSingle();
  source=result.data;
  if(source){
   await db.from("trackup_sales").update({
    campaign_id:source.campaign_id||ctx.campaign_id||null,
    adset_id:source.adset_id||ctx.adset_id||null,
    ad_id:source.ad_id||ctx.ad_id||null,
    utm_campaign:source.utm_campaign||ctx.utm_campaign||null
   }).eq("id",sale.id);
  }
 }
 const userData:any={};
 if(source?.fbp||ctx.fbp)userData.fbp=source?.fbp||ctx.fbp;
 if(source?.fbc||ctx.fbc)userData.fbc=source?.fbc||ctx.fbc;
 if(source?.user_agent||ctx.user_agent)userData.client_user_agent=source?.user_agent||ctx.user_agent;
 if(source?.ip_encrypted)try{userData.client_ip_address=await decrypt(source.ip_encrypted);}catch{}
 if(!userData.client_ip_address&&ctx.user_ip)userData.client_ip_address=ctx.user_ip;
 if(ctx.email&&text(ctx.email).trim())userData.em=[await sha(text(ctx.email).trim().toLowerCase())];
 const phoneDigits=text(ctx.phone).replace(/\D/g,"");
 if(phoneDigits)userData.ph=[await sha(phoneDigits)];
 for(const [sourceKey,metaKey] of [["first_name","fn"],["last_name","ln"],["city","ct"],["state","st"],["zip","zp"],["country","country"],["external_id","external_id"]] as const){
  if(ctx[sourceKey]&&normalizePII(ctx[sourceKey]))userData[metaKey]=[await hashPII(ctx[sourceKey])];
 }
 if(!Object.keys(userData).length){
  await db.from("trackup_meta_deliveries").insert({sale_id:sale.id,product_id:sale.product_id,pixel_id:pixel.pixel_id,event_id:eventId,status:"failed",match_coverage:{fbp:false,fbc:false,em:false,ph:false,fn:false,ln:false,external_id:false,client_ip_address:false,client_user_agent:false,country:false,ct:false,st:false,zp:false,event_source_url:false,visit_match:!!source},last_response:"Sem identificadores de correspondência para envio"});
  return {sent:false,reason:"Sem identificadores"};
 }
 const timestamp=ctx.purchase_time||{seconds:Math.floor(Date.now()/1000),source:"webhook_receipt"};
 const event:any={event_name:"Purchase",event_time:timestamp.seconds,event_id:eventId,action_source:"website",user_data:userData,
 custom_data:{value:Number(sale.amount),currency:sale.currency,content_type:"product",content_ids:[sale.product_id],order_id:sale.transaction_id}};
 // event_source_url: prefer the matched visit's landing page (the domain
 // Meta already trusts for this dataset), then the checkout URL. When the
 // sale has neither (unmatched visit, provider sent no checkout URL), fall
 // back to the product's most recent landing page instead of sending the
 // Purchase with no source URL at all.
 let fallbackLandingUrl=null;
 if(!safeEventUrl(source?.landing_url)&&!safeEventUrl(ctx.checkout_url)){
  const {data:latestVisit}=await db.from("trackup_page_visits").select("landing_url").eq("product_id",sale.product_id).not("landing_url","is",null).order("created_at",{ascending:false}).limit(1).maybeSingle();
  fallbackLandingUrl=latestVisit?.landing_url||null;
 }
 event.event_source_url=safeEventUrl(source?.landing_url)||safeEventUrl(ctx.checkout_url)||safeEventUrl(fallbackLandingUrl)||undefined;
 const coverage={fbp:!!userData.fbp,fbc:!!userData.fbc,em:!!userData.em,ph:!!userData.ph,fn:!!userData.fn,ln:!!userData.ln,external_id:!!userData.external_id,
  client_ip_address:!!userData.client_ip_address,client_user_agent:!!userData.client_user_agent,country:!!userData.country,ct:!!userData.ct,st:!!userData.st,zp:!!userData.zp,
  event_source_url:!!event.event_source_url,visit_match:!!source};

 // Missing client_user_agent/event_source_url is recorded in coverage
 // above, but never blocks the Purchase: a sale signal with hashed
 // customer identifiers still attributes, while a blocked one is lost
 // to optimization entirely.
 // Campaign IDs are stored for TrackUp reporting; Meta attributes the Purchase using user_data.
 const payload:any={data:[event]};
 if(pixel.test_event_code)payload.test_event_code=pixel.test_event_code;
 // Do not replay a historical purchase using today's time.
 if(Date.now()-event.event_time*1000>=MAX_EVENT_AGE_MS){
  await db.from("trackup_meta_deliveries").insert({sale_id:sale.id,product_id:sale.product_id,pixel_id:pixel.pixel_id,event_id:eventId,status:"failed",match_coverage:coverage,last_response:JSON.stringify({event_time:event.event_time,time_source:timestamp.source,last_error:"Aprovação histórica; revisão manual necessária"})});
  return {sent:false,reason:"Aprovação histórica; revisão manual necessária"};
 }
 const envelope={queue_version:1,ciphertext:await encrypt(JSON.stringify(payload)),retryable:true,event_time:event.event_time,time_source:timestamp.source,next_attempt_at:Date.now()};
 const {data:queued,error:insertError}=await db.from("trackup_meta_deliveries").insert({sale_id:sale.id,product_id:sale.product_id,pixel_id:pixel.pixel_id,event_id:eventId,status:"pending",match_coverage:coverage,last_response:JSON.stringify(envelope)}).select("sale_id,product_id,pixel_id,event_id,status,attempts,last_response,last_attempt_at,created_at").maybeSingle();
 if(insertError||!queued) return {sent:false,reason:"Evento já registrado ou falha ao enfileirar"};
 return await deliverQueued(queued);
}


// Manual replay to a replacement dataset. The original successful delivery is
// immutable in meaning; append an audit trail to its response, never reset it.
function originalResponse(value:unknown){
 try{return obj(JSON.parse(text(value)));}catch{return {};}
}
function replayEligibility(sale:any,delivery:any,pixel:any,now=Date.now()){
 if(sale?.status!=="approved"||sale?.platform!=="hotmart"||!sale?.tracking_visit_code||delivery?.status!=="sent"||!pixel?.enabled||!pixel?.pixel_id||pixel.test_event_code||delivery.pixel_id===pixel.pixel_id)return {eligible:false,reason:"not_eligible",event_time:0};
 const prior=originalResponse(delivery.last_response);
 const eventTime=Number(prior.event_time);
 if(prior.time_source!=="provider_approval"||!Number.isInteger(eventTime)||eventTime<=0||eventTime*1000>now||now-eventTime*1000>=RETRY_WINDOW_MS)return {eligible:false,reason:"original_time_unavailable_or_expired",event_time:0};
 const previous=obj(obj(prior.manual_replays)[pixel.pixel_id]);
 if(previous.status&&!(previous.status==="rejected"&&Date.parse(text(pixel.updated_at))>Date.parse(text(previous.pixel_updated_at))))return {eligible:false,reason:text(previous.status),event_time:eventTime};
 return {eligible:true,reason:"ready",event_time:eventTime};
}
async function replayPurchase(action:any){
 const sale_id=text(action.sale_id),target=text(action.pixel_id);
 if(!/^[a-f0-9-]{36}$/.test(sale_id)||!/^\d{8,30}$/.test(target))return json({error:"Venda ou Pixel inválido."},400);
 const {data:sale,error:saleErr}=await db.from("trackup_sales").select("id,product_id,platform,status,amount,currency,transaction_id,tracking_visit_code").eq("id",sale_id).maybeSingle();
 if(saleErr||!sale)return json({error:"Venda não localizada."},404);
 const {data:owned}=await db.from("trackup_products").select("id").eq("id",sale.product_id).eq("owner_meta_id",OWNER).maybeSingle();
 if(!owned)return json({error:"Produto não autorizado."},403);
 const {data:delivery,error:dErr}=await db.from("trackup_meta_deliveries").select("sale_id,product_id,pixel_id,event_id,status,last_response").eq("sale_id",sale_id).maybeSingle();
 const {data:pixel,error:pErr}=await db.from("trackup_product_pixels").select("pixel_id,enabled,test_event_code,access_token_encrypted,updated_at").eq("product_id",sale.product_id).maybeSingle();
 if(dErr||pErr||!pixel||!delivery||!pixel.access_token_encrypted||delivery.product_id!==sale.product_id||pixel.pixel_id!==target)return json({error:"A entrega ou o Pixel atual não corresponde à seleção."},409);
 const eligibility=replayEligibility(sale,delivery,pixel);
 if(!eligibility.eligible)return json({error:"Reenvio não elegível: "+eligibility.reason},409);
 if(delivery.event_id!=="trackup_purchase_"+sale.id.replace(/-/g,"")||!Number.isFinite(Number(sale.amount))||Number(sale.amount)<=0||!/^[A-Z]{3}$/.test(sale.currency))return json({error:"Dados originais da venda inconsistentes."},409);
 const {data:visit,error:vErr}=await db.from("trackup_page_visits").select("fbp,fbc,landing_url,user_agent,ip_encrypted").eq("product_id",sale.product_id).eq("visit_code",sale.tracking_visit_code).maybeSingle();
 const source=safeEventUrl(visit?.landing_url);
 if(vErr||!visit||!source||(!visit.fbc&&!visit.fbp))return json({error:"Visita original sem identificadores suficientes; reenvio cancelado."},409);
 const user_data:any={};
 if(visit.fbp)user_data.fbp=visit.fbp;
 if(visit.fbc)user_data.fbc=visit.fbc;
 if(visit.user_agent)user_data.client_user_agent=visit.user_agent;
 if(visit.ip_encrypted)try{user_data.client_ip_address=await decrypt(visit.ip_encrypted);}catch{}
 let token:string;
 try{token=await decrypt(pixel.access_token_encrypted);}catch{return json({error:"Token CAPI não pôde ser lido."},409);}
 const prior=originalResponse(delivery.last_response);
 const record={status:"pending",attempted_at:new Date().toISOString(),pixel_updated_at:pixel.updated_at,event_time:eligibility.event_time,source:"manual_replay_original_visit"};
 const pending=JSON.stringify({...prior,manual_replays:{...obj(prior.manual_replays),[target]:record}});
 // The compare-and-swap claim prevents concurrent requests and preserves the old delivery.
 const {data:claim,error:claimErr}=await db.from("trackup_meta_deliveries").update({last_response:pending}).eq("sale_id",sale_id).eq("pixel_id",delivery.pixel_id).eq("status","sent").eq("last_response",delivery.last_response).select("sale_id").maybeSingle();
 if(claimErr||!claim)return json({error:"Outro reenvio está em andamento ou o registro mudou."},409);
 const finish=async(status:string,meta:any)=>{
  const result={...record,...meta,status,finished_at:new Date().toISOString()};
  const audit=JSON.stringify({...prior,manual_replays:{...obj(prior.manual_replays),[target]:result}});
  const {data:saved,error}=await db.from("trackup_meta_deliveries").update({last_response:audit}).eq("sale_id",sale_id).eq("pixel_id",delivery.pixel_id).eq("status","sent").eq("last_response",pending).select("sale_id").maybeSingle();
  if(error||!saved)return json({ok:false,status:"uncertain",message:"Resposta não registrada; não reenvie sem revisar o Gerenciador de Eventos."},500);
  return json({ok:status==="sent",status,pixel_id:target,event_id:delivery.event_id,events_received:meta.events_received||0,error_code:meta.error_code||null,error_subcode:meta.error_subcode||null,message:status==="sent"?"Meta aceitou a compra original no novo Pixel.":status==="rejected"?"Meta rejeitou o Purchase; revise o token e as permissões.":"Não foi possível confirmar a entrega. Revise a Meta antes de repetir."});
 };
 try{
  // No invented customer details: use only the persisted matched visit, original
  // transaction amount, source, approval timestamp, and original event ID.
  const event={event_name:"Purchase",event_time:eligibility.event_time,event_id:delivery.event_id,action_source:"website",event_source_url:source,user_data,custom_data:{value:Number(sale.amount),currency:sale.currency,content_type:"product",content_ids:[sale.product_id],order_id:sale.transaction_id}};
  const response=await fetch("https://graph.facebook.com/v24.0/"+target+"/events",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({data:[event],access_token:token}),signal:AbortSignal.timeout(12000)});
  const result=await response.json().catch(()=>({}));
  const meta=safeMetaResponse(result);
  if(response.ok&&meta.events_received>0)return await finish("sent",meta);
  return await finish(!response.ok&&response.status>=400&&response.status<500&&response.status!==429&&meta.error_code?"rejected":"uncertain",meta);
 }catch{return await finish("uncertain",{});}
}

async function getOwner(headers:Headers){
 const raw=headers.get("authorization")?.match(/^Bearer ([0-9a-f]{64})$/i)?.[1];
 if(!raw)return false;
 const {data,error}=await db.from("meta_login_sessions").select("meta_user_id").eq("token_hash",await sha(raw)).gt("expires_at",new Date().toISOString()).maybeSingle();
 return !error&&data?.meta_user_id===OWNER;
}
Deno.serve(async req=>{
 try{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  if(!secret)return json({error:"Servidor de integrações não configurado."},503);
  if(!["GET","POST"].includes(req.method))return json({error:"Use GET ou POST."},405);
  const url=new URL(req.url);
  const webhookKey=url.searchParams.get("key");
  if(req.method==="POST"&&url.searchParams.get("worker")==="1"){
   const credential=req.headers.get("x-trackup-worker")||"";
   if(!/^[a-f0-9]{64}$/.test(credential)||!constantTime(await sha(credential),workerHash))return json({error:"Worker não autorizado"},403);
   const {approved_counts=[]}=await req.json().catch(()=>({}));
   const retry=await retryPending();const health=await healthData();
   const gaps=Array.isArray(approved_counts)?approved_counts.slice(0,14).flatMap((x:any)=>{
    if(!/^\d{4}-\d{2}-\d{2}$/.test(text(x.date))||!["3MKJ1N","3N1GNC"].includes(x.external_product_id)||!Number.isInteger(x.approved)||x.approved<0)return [];
    const entry=health.vega_daily.find(v=>v.date===x.date&&v.external_product_id===x.external_product_id);
    const delta=x.approved-(entry?.received||0);
    return delta>0?[{date:x.date,external_product_id:x.external_product_id,appmax:x.approved,webhook:entry?.received||0,difference:delta}]:[];
   }):[];
   if(gaps.length)console.warn("trackup_delivery_gap",JSON.stringify(gaps));
   return json({ok:true,retry,differences:gaps,as_of:health.as_of});
  }
  if(req.method==="GET"&&!webhookKey)return json({error:"Webhook não especificado."},400);
  if(webhookKey){
   if(!/^[a-f0-9]{64}$/.test(webhookKey))return json({error:"Chave inválida"},403);
   const {data:connection,error}=await db.from("trackup_webhook_connections").select("id,product_id,platform,external_product_id,provider_secret_encrypted,enabled").eq("secret_hash",await sha(webhookKey)).eq("enabled",true).maybeSingle();
   if(error||!connection)return json({error:"Integração não encontrada"},404);
   if(req.method==="GET")return json({ok:true,ready:connection.platform!=="zuptos",platform:connection.platform,authenticated:!!connection.provider_secret_encrypted,validation_required:connection.platform==="zuptos"});
   const body=await req.text();
   if(body.length>100000)return json({error:"Payload muito grande"},413);
   let data:any;try{data=JSON.parse(body);}catch{return json({error:"JSON inválido"},400);}
   if(!await verifyProvider(connection.platform,body,connection,req.headers,data))return json({error:"Webhook não autenticado"},401);
   // Configurable Zuptos transport, pending verification of its financial payload.
   // Report field names/types only; no unvalidated order registration or Meta Purchase.
   if(connection.platform==="zuptos"){
    const schema=zuptosSchema(data);
    console.info("ZUPTOS_SCHEMA "+JSON.stringify(schema).slice(0,9000));
    await db.from("trackup_webhook_connections").update({last_event_at:new Date().toISOString()}).eq("id",connection.id);
    return json({ok:false,code:"zuptos_schema_validation_required",message:"Webhook autenticado. Formato financeiro ainda não validado; nenhuma venda processada.",schema},422);
   }
   // Wiven checkout-session notifications are not financial transactions.
   // Acknowledge authenticated session events without recording a sale or calling Meta.
   if(connection.platform==="wiven"&&/^SESSION_[A-Z_]+$/.test(text(obj(data).event))){
     return json({ok:true,ignored:"Evento de sessão sem transação financeira"});
   }
   const v=normalize(connection.platform,data);
   // Hotmart "Testar webhook" uses sandbox product (id 0 / HTM_SANDBOX).
   // Acknowledge the authenticated transport test, without creating a fake
   // purchase in revenue, products or Meta CAPI.
   const hotmartData=obj(obj(data).data);
   const hotmartProduct=obj(hotmartData.product);
   const isHotmartSandbox=connection.platform==="hotmart" &&
     text(hotmartProduct.sku)==="HTM_SANDBOX" &&
     text(hotmartProduct.id)==="0" &&
     text(hotmartData.purchase&&hotmartData.purchase.transaction).startsWith("HP");
   if(isHotmartSandbox){
     const fingerprint=await sha(body);
     const {data:existing}=await db.from("trackup_webhook_events").select("id").eq("connection_id",connection.id).eq("event_fingerprint",fingerprint).maybeSingle();
     if(!existing)await db.from("trackup_webhook_events").insert({
       connection_id:connection.id,event_fingerprint:fingerprint,
       event_type:v.kind,transaction_id:v.id||null,processing_status:"skipped"
     });
     await db.from("trackup_webhook_connections").update({last_event_at:new Date().toISOString()}).eq("id",connection.id);
     return json({ok:true,test:true,authenticated:true,message:"Teste Hotmart recebido e autenticado; venda fictícia não registrada."});
   }
   if(!v.id || v.id.length>256)return json({error:"ID de transação ausente"},422);
   if(!["approved","pending","refused","refunded","chargeback","canceled"].includes(v.status))return json({ok:true,ignored:"status não financeiro"});
   if(connection.platform==="wiven"&&(!v.currency||v.amount<0))return json({error:"Valor ou moeda Wiven inválido"},422);
   if(connection.external_product_id && v.product_id && connection.external_product_id!==v.product_id)return json({error:"ID de produto não corresponde à conexão"},422);
   if(connection.external_product_id && !v.product_id)return json({error:"Webhook sem identificador de produto"},422);
   const fingerprint=await sha(body);
   const {data:old}=await db.from("trackup_webhook_events").select("id").eq("connection_id",connection.id).eq("event_fingerprint",fingerprint).maybeSingle();
   if(old){
     if(v.status!=="approved")return json({ok:true,duplicate:true});
     const {data:prior}=await db.from("trackup_sales").select("id,status").eq("connection_id",connection.id).eq("transaction_id",v.id).maybeSingle();
     if(!prior||prior.status!=="approved")return json({ok:true,duplicate:true});
     const {data:delivery,error:deliveryError}=await db.from("trackup_meta_deliveries").select("sale_id").eq("sale_id",prior.id).maybeSingle();
     if(deliveryError)return json({error:"Falha ao consultar entrega"},503);
     if(delivery)return json({ok:true,duplicate:true});
    }
   const attr=await enrichTracking(connection.product_id,originTracking(connection.platform,data));
   if(connection.platform==="wiven"){
    const {data:previous,error:previousError}=await db.from("trackup_sales").select("status,tracking_visit_code,utm_campaign,campaign_id,adset_id,ad_id").eq("connection_id",connection.id).eq("transaction_id",v.id).maybeSingle();
    if(previousError)return json({error:"Falha ao consultar transação"},500);
    if(previous){
     if(connection.platform==="wiven"&&((v.status==="pending"&&previous.status!=="pending")||(["refunded","chargeback","canceled"].includes(previous.status)&&v.status==="approved")))return json({ok:true,ignored:"evento anterior ao estado atual"});
     const consistent=(!attr.visit_code||!previous.tracking_visit_code||attr.visit_code===previous.tracking_visit_code)&&
      (["campaign_id","adset_id","ad_id"] as const).every(k=>!attr[k]||!previous[k]||attr[k]===previous[k]);
     if(consistent){
      attr.visit_code=attr.visit_code||previous.tracking_visit_code;
      attr.utm_campaign=attr.utm_campaign||previous.utm_campaign;
      attr.campaign_id=attr.campaign_id||previous.campaign_id;
      attr.adset_id=attr.adset_id||previous.adset_id;
      attr.ad_id=attr.ad_id||previous.ad_id;
     }
    }
   }
   const cust=obj(obj(data).data).customer;
   const buyer=obj(cust||obj(data).customer||obj(obj(data).data).buyer);
   const newSale={connection_id:connection.id,product_id:connection.product_id,platform:connection.platform,transaction_id:v.id,status:v.status,payment_method:v.payment_method,amount:v.amount,currency:v.currency,provider_product_id:v.product_id,tracking_visit_code:attr.visit_code,utm_campaign:attr.utm_campaign||null,campaign_id:attr.campaign_id||null,adset_id:attr.adset_id||null,ad_id:attr.ad_id||null,last_event_at:new Date().toISOString()};
   const {data:sale,error:saleError}=await db.from("trackup_sales").upsert(newSale,{onConflict:"connection_id,transaction_id"}).select("id,product_id,transaction_id,amount,currency").single();
   if(saleError)return json({error:"Falha ao registrar venda"},500);
   await db.from("trackup_webhook_events").insert({connection_id:connection.id,event_fingerprint:fingerprint,event_type:v.kind,transaction_id:v.id,processing_status:"processed"});
   await db.from("trackup_webhook_connections").update({last_event_at:new Date().toISOString()}).eq("id",connection.id);
   const sourceEvent=obj(data).data||data;
   // Wiven CAPI is enabled only for the non-health automotive product.
   const wivenCapiAllowed=connection.product_id==="de2cc60f-8ac4-44a3-bca8-b629f613aa12";
   const wivenProps={...obj(obj(data.transaction).trackProps),...obj(data.trackProps)};
   const wivenBuyer=obj(data.client);
   const wivenAddress=obj(wivenBuyer.address);
   const nameParts=text(wivenBuyer.name||wivenBuyer.fullName).trim().split(/\s+/).filter(Boolean);
   const validBrowserId=(value:unknown)=>typeof value==="string"&&/^fb\.\d+\.\d+\.[^\s]{1,300}$/.test(value)?value:null;
   let wivenCheckoutUrl:string|null=null;
   try{const u=new URL(text(data.checkoutUrl));if(u.protocol==="https:")wivenCheckoutUrl=u.origin+u.pathname;}catch{}
   const phoneDigits=text(wivenBuyer.phone).replace(/\D/g,"");
   const wivenPhone=text(obj(wivenBuyer.address).country||wivenProps.country)==="BR"&&[10,11].includes(phoneDigits.length)?"55"+phoneDigits:phoneDigits;
   const wivenCountry=text(wivenAddress.country||wivenProps.country);
   const wivenCtx={...attr,purchase_time:purchaseTime(connection.platform,data),email:wivenBuyer.email||null,phone:wivenPhone||null,user_agent:wivenProps.user_agent||null,user_ip:wivenProps.ip||null,fbp:validBrowserId(wivenProps.fbp),fbc:validBrowserId(wivenProps.fbc),checkout_url:wivenCheckoutUrl,
    first_name:nameParts[0]||null,last_name:nameParts.length>1?nameParts.slice(1).join(" "):null,external_id:wivenBuyer.id||null,
    city:wivenAddress.city||null,state:wivenAddress.state||null,zip:wivenAddress.zipCode||wivenAddress.zip_code||null,country:/^[a-z]{2}$/i.test(wivenCountry)?wivenCountry:null};
   const buyerName=text(buyer.name||buyer.full_name).trim().split(/\s+/).filter(Boolean);
   const address=obj(buyer.address);
   const country=text(address.country||buyer.country);
   const capi=v.status!=="approved"||!sale?null:connection.platform==="wiven"?(wivenCapiAllowed?await sendCapiSale(sale,wivenCtx):{sent:false,reason:"CAPI Wiven pendente de revisão de privacidade"}):await sendCapiSale(sale,{...attr,purchase_time:purchaseTime(connection.platform,data),email:buyer.email||buyer.email_address||null,phone:buyer.checkout_phone||buyer.phone||null,
    first_name:buyer.first_name||buyer.firstname||buyerName[0]||null,last_name:buyer.last_name||buyer.lastname||(buyerName.length>1?buyerName.slice(1).join(" "):null),external_id:buyer.id||buyer.customer_id||null,
    city:address.city||buyer.city||null,state:address.state||buyer.state||null,zip:address.zip||address.zip_code||buyer.zip||null,country:/^[a-z]{2}$/i.test(country)?country:null,
    user_agent:sourceEvent.user_agent||null,user_ip:sourceEvent.user_ip||null,checkout_url:sourceEvent.order_url||sourceEvent.checkout_url||null});
   return json({ok:true,transaction_id:v.id,status:v.status,capi:capi?.reason||null});
  }
  if(req.headers.get("origin")!==origin)return json({error:"Origem não autorizada"},403);
  if(!await getOwner(req.headers))return json({error:"Faça login com seu Facebook autorizado"},401);
  const action=obj(await req.json().catch(()=>({})));
  if(action.action==="health_authorize")return json({authorized:true});
  if(action.action==="delivery_health")return json(await healthData());
  if(action.action==="replay_purchase")return await replayPurchase(action);
  if(action.action==="get_preferences"){
    const {data,error}=await db.from("trackup_owner_preferences")
      .select("hidden_accounts,selected_entities,dashboard_layout,updated_at")
      .eq("owner_meta_id",OWNER).maybeSingle();
    if(error)return json({error:"Não foi possível carregar preferências."},500);
    return json({preferences:data||{hidden_accounts:null,selected_entities:null,dashboard_layout:null}});
  }
  if(action.action==="save_preferences"){
    const section=text(action.section);
    if(!["hidden_accounts","selected_entities","dashboard_layout"].includes(section))
      return json({error:"Configuração desconhecida"},400);
    const value=action.value;
    if(value===undefined||value===null||JSON.stringify(value).length>50000)
      return json({error:"Configuração inválida"},400);
    if(section==="hidden_accounts"&&(!Array.isArray(value)||value.length>300||
        value.some((v:unknown)=>typeof v!=="string"||!/^act_\d+$/.test(v))))
      return json({error:"Lista de contas inválida"},400);
    if(section==="selected_entities"&&(!value||typeof value!=="object"||Array.isArray(value)||
      Object.values(value).some(v=>!Array.isArray(v)||v.some(x=>typeof x!=="string"))))
      return json({error:"Seleção inválida"},400);
    if(section==="dashboard_layout"&&(!value||typeof value!=="object"||Array.isArray(value)||
      !Array.isArray(value.order)||!Array.isArray(value.active)||
      [...value.order,...value.active].some((v:unknown)=>typeof v!=="string")))
      return json({error:"Layout inválido"},400);
    const {error}=await db.from("trackup_owner_preferences").update({[section]:value,updated_at:new Date().toISOString()})
       .eq("owner_meta_id",OWNER);
    return error?json({error:"Não foi possível salvar preferências."},500):json({ok:true});
  }
  if(action.action==="tracking_diagnostics"){
   const {data:rows,error}=await db.from("trackup_meta_deliveries")
    .select("product_id,status,match_coverage,trackup_sales!inner(platform)")
    .order("created_at",{ascending:false}).limit(5000);
   if(error)return json({error:"Não foi possível carregar a cobertura CAPI"},500);
   const keys=["fbp","fbc","em","ph","fn","ln","external_id","client_ip_address","client_user_agent","country","ct","st","zp","event_source_url","visit_match"];
   const groups=new Map<string,any>();
   for(const row of rows||[]){
    const platform=text(obj(row.trackup_sales).platform)||"unknown";
    const groupKey=String(row.product_id)+"|"+platform;
    let group=groups.get(groupKey);
    if(!group){group={product_id:row.product_id,platform,total:0,measured:0,legacy:0,sent:0,failed:0,pending:0,params:Object.fromEntries(keys.map(key=>[key,{present:0,percent:null}]))};groups.set(groupKey,group);}
    group.total++;
    if(row.status==="sent")group.sent++;else if(row.status==="failed")group.failed++;else if(row.status==="pending")group.pending++;
    const coverage=obj(row.match_coverage);
    if(!Object.keys(coverage).length){group.legacy++;continue;}
    group.measured++;
    for(const key of keys)if(coverage[key]===true)group.params[key].present++;
   }
   const diagnostics=Array.from(groups.values()).map(group=>{
    for(const key of keys)group.params[key].percent=group.measured?Math.round(group.params[key].present*100/group.measured):null;
    return group;
   });
   return json({diagnostics,checked_at:new Date().toISOString(),truncated:(rows||[]).length>=5000,metric:"Cobertura de parâmetros nos envios CAPI Purchase registrados; eventos sem medição aparecem como legados."});
  }
  if(action.action==="list"){
    const [ps,cs]=await Promise.all([db.from("trackup_products").select("id,name,currency,active,created_at").eq("owner_meta_id",OWNER).order("created_at",{ascending:false}),db.from("trackup_webhook_connections").select("id,product_id,platform,external_product_id,webhook_key_encrypted,provider_secret_encrypted,enabled,created_at,last_event_at").eq("owner_meta_id",OWNER).order("created_at",{ascending:false})]);
    if(ps.error||cs.error)return json({error:"Não foi possível carregar produtos"},500);
    const connections=await Promise.all((cs.data||[]).map(async c=>({id:c.id,product_id:c.product_id,platform:c.platform,external_product_id:c.external_product_id,enabled:c.enabled,has_provider_secret:!!c.provider_secret_encrypted,created_at:c.created_at,last_event_at:c.last_event_at,webhook_url:c.webhook_key_encrypted?endpoint+"?key="+await decrypt(c.webhook_key_encrypted):null})));
    return json({products:ps.data||[],connections});
  }
  if(action.action==="create_product"){
    const name=text(action.name).trim();const currency=text(action.currency||"BRL").toUpperCase();
    if(name.length<3||name.length>140||!/^[A-Z]{3}$/.test(currency))return json({error:"Nome ou moeda inválida"},400);
    const {data,error}=await db.from("trackup_products").insert({owner_meta_id:OWNER,name,currency}).select("id,name,currency,active,created_at").single();
    return error?json({error:"Falha ao cadastrar produto"},500):json({product:data});
  }
  if(action.action==="create_connection"){
    const product_id=text(action.product_id);const platform=text(action.platform).toLowerCase();
    const external_product_id=text(action.external_product_id).trim()||null;
    const provider_secret=text(action.provider_secret).trim();
    if(!/^[a-f0-9-]{36}$/.test(product_id)||!["cakto","hotmart","vega","wiven","zuptos","other"].includes(platform))return json({error:"Produto ou plataforma inválido"},400);
    if(platform==="zuptos"&&(provider_secret.length<32||provider_secret.length>512))return json({error:"Para Zuptos, gere um token de autenticação de 32 a 512 caracteres."},400);
    if(provider_secret&&provider_secret.length<8)return json({error:"O segredo de autenticação deve ter pelo menos 8 caracteres."},400);
    if(external_product_id && external_product_id.length>180)return json({error:"ID externo longo demais"},400);
    const {data:product}=await db.from("trackup_products").select("id").eq("id",product_id).eq("owner_meta_id",OWNER).maybeSingle();
    if(!product)return json({error:"Produto não encontrado"},404);
    const token=bytes();
    const {data,error}=await db.from("trackup_webhook_connections").insert({owner_meta_id:OWNER,product_id,platform,external_product_id,secret_hash:await sha(token),webhook_key_encrypted:await encrypt(token),provider_secret_encrypted:provider_secret?await encrypt(provider_secret):null}).select("id,platform,product_id,enabled").single();
    return error?json({error:"Falha ao criar integração. Verifique se já existe conexão idêntica."},409):json({connection:{...data,webhook_url:endpoint+"?key="+token}});
  }
  if(action.action==="set_provider_secret"){
    const id=text(action.id),provider_secret=text(action.provider_secret).trim();
    if(provider_secret.length<8||provider_secret.length>512)return json({error:"Informe um token válido, com 8 a 512 caracteres."},400);
    const {data:connection}=await db.from("trackup_webhook_connections").select("id,platform").eq("id",id).eq("owner_meta_id",OWNER).maybeSingle();
    if(!connection)return json({error:"Integração não encontrada"},404);
    if(connection.platform==="zuptos"&&provider_secret.length<32)return json({error:"O token Zuptos deve ter pelo menos 32 caracteres."},400);
    if(!["hotmart","cakto","wiven","zuptos"].includes(connection.platform))return json({error:"Essa plataforma não exige token de validação."},400);
    const {error}=await db.from("trackup_webhook_connections").update({provider_secret_encrypted:await encrypt(provider_secret)}).eq("id",id).eq("owner_meta_id",OWNER);
    return error?json({error:"Não foi possível salvar o segredo."},500):json({ok:true,has_provider_secret:true});
  }
  if(action.action==="set_external_product_id"){
    const id=text(action.id),external_product_id=text(action.external_product_id).trim()||null;
    if(external_product_id&&external_product_id.length>180)return json({error:"ID externo longo demais"},400);
    const {data,error}=await db.from("trackup_webhook_connections").update({external_product_id}).eq("id",id).eq("owner_meta_id",OWNER).select("id,external_product_id").maybeSingle();
    return error||!data?json({error:"Não foi possível atualizar o identificador externo"},400):json({connection:data});
  }
  if(action.action==="toggle_connection"){
    const id=text(action.id);
    const {data,error}=await db.from("trackup_webhook_connections").update({enabled:action.enabled===true}).eq("id",id).eq("owner_meta_id",OWNER).select("id,enabled").maybeSingle();
    return error||!data?json({error:"Integração não encontrada"},404):json({connection:data});
  }
  if(action.action==="pixel_config"){
    const {data,error}=await db.from("trackup_product_pixels").select("product_id,pixel_id,enabled,test_event_code,updated_at,access_token_encrypted").eq("product_id",text(action.product_id)).maybeSingle();
    if(error)return json({error:"Falha ao obter Pixel"},500);
    return json({pixel:data?{product_id:data.product_id,pixel_id:data.pixel_id,enabled:data.enabled,test_event_code:data.test_event_code,has_token:!!data.access_token_encrypted}:null});
  }
  if(action.action==="verify_pixel"){
    const product_id=text(action.product_id);
    const {data:owned}=await db.from("trackup_products").select("id").eq("id",product_id).eq("owner_meta_id",OWNER).maybeSingle();
    if(!owned)return json({error:"Produto não autorizado"},403);
    const {data:pixel,error}=await db.from("trackup_product_pixels")
      .select("pixel_id,enabled,access_token_encrypted,updated_at").eq("product_id",product_id).maybeSingle();
    if(error)return json({error:"Falha ao consultar o Pixel"},500);
    if(!pixel)return json({verified:false,status:"not_configured",message:"Nenhum Pixel salvo neste produto."});
    if(!pixel.access_token_encrypted)return json({verified:false,status:"missing_token",pixel_id:pixel.pixel_id,message:"Pixel salvo, mas o token CAPI está ausente."});
    try{
      const accessToken=await decrypt(pixel.access_token_encrypted);
      const url="https://graph.facebook.com/v24.0/"+encodeURIComponent(pixel.pixel_id)+"?fields=id,name&access_token="+encodeURIComponent(accessToken);
      const response=await fetch(url,{method:"GET",signal:AbortSignal.timeout(10000)});
      const body=await response.json();
      if(response.ok&&text(body.id)===text(pixel.pixel_id)){
        return json({verified:true,status:"verified",pixel_id:pixel.pixel_id,pixel_name:text(body.name)||null,
          enabled:pixel.enabled,checked_at:new Date().toISOString(),
          message:"A Meta reconheceu o Pixel e autorizou a consulta com o token salvo. Isso não confirma a entrega de eventos Purchase."});
      }
      const code=Number(body?.error?.code||0);
      return json({verified:false,status:"rejected",pixel_id:pixel.pixel_id,
        error_code:code||null,message:"A Meta não confirmou o acesso a este Pixel com o token salvo. Verifique o Pixel ID e o token CAPI."});
    }catch{
      return json({verified:false,status:"unavailable",pixel_id:pixel.pixel_id,
        message:"Não foi possível consultar a Meta agora. Nenhuma configuração foi alterada."});
    }
  }
  if(action.action==="save_pixel"){
    const product_id=text(action.product_id),pixel_id=text(action.pixel_id),token=text(action.access_token).trim();
    if(!/^[a-f0-9-]{36}$/.test(product_id)||!/^\d{8,30}$/.test(pixel_id))return json({error:"Produto ou Pixel ID inválido"},400);
    const {data:product}=await db.from("trackup_products").select("id").eq("id",product_id).eq("owner_meta_id",OWNER).maybeSingle();
    if(!product)return json({error:"Produto não autorizado"},403);
    const {data:prev}=await db.from("trackup_product_pixels").select("access_token_encrypted,pixel_id").eq("product_id",product_id).maybeSingle();
    if(!token&&!prev?.access_token_encrypted)return json({error:"Informe token CAPI do Gerenciador de Eventos"},400);
    if(!token&&prev?.pixel_id!==pixel_id)return json({error:"Informe novo token ao trocar o Pixel"},400);
    const record={product_id,pixel_id,access_token_encrypted:token?await encrypt(token):prev?.access_token_encrypted,
      test_event_code:text(action.test_event_code).trim()||null,enabled:action.enabled===true,updated_at:new Date().toISOString()};
    const {error}=await db.from("trackup_product_pixels").upsert(record,{onConflict:"product_id"});
    return error?json({error:"Falha ao salvar Pixel"},500):json({ok:true,pixel_id,enabled:record.enabled});
  }
  if(action.action==="recent_sales"){
    const {data:products}=await db.from("trackup_products").select("id,name").eq("owner_meta_id",OWNER);
    const names=new Map((products||[]).map(p=>[p.id,p.name]));
    const ids=[...names.keys()];
    if(!ids.length)return json({sales:[]});
    const {data,error}=await db.from("trackup_sales").select("id,product_id,platform,transaction_id,status,payment_method,amount,currency,tracking_visit_code,utm_campaign,campaign_id,adset_id,ad_id,created_at").in("product_id",ids).order("created_at",{ascending:false}).limit(100);
    if(error)return json({error:"Não foi possível consultar atribuições"},500);
    const saleIds=(data||[]).map(v=>v.id);
    const {data:deliveries}=saleIds.length?await db.from("trackup_meta_deliveries").select("sale_id,status,attempts,pixel_id,last_response").in("sale_id",saleIds):{data:[]};
    const states=new Map((deliveries||[]).map(d=>[d.sale_id,d]));
    const {data:pixels}=await db.from("trackup_product_pixels").select("product_id,pixel_id,enabled,test_event_code,updated_at").in("product_id",ids);
    const currentPixels=new Map((pixels||[]).map(p=>[p.product_id,p]));
    return json({sales:(data||[]).map(v=>({
     ...v,product_name:names.get(v.product_id)||"Produto",
     meta_delivery:states.get(v.id)?.status||"não enviado",
     meta_attempts:states.get(v.id)?.attempts||0,
     replay_target:replayEligibility(v,states.get(v.id),currentPixels.get(v.product_id)).eligible?currentPixels.get(v.product_id)?.pixel_id:null,
     replay_status:obj(obj(originalResponse(states.get(v.id)?.last_response).manual_replays)[currentPixels.get(v.product_id)?.pixel_id||""]).status||null,
     campaign_attributed:!!v.campaign_id||!!v.utm_campaign,
     click_identified:!!v.tracking_visit_code
    }))});
  }
  if(action.action==="visit_stats"){
    const product_id=text(action.product_id);
    const {data:product}=await db.from("trackup_products").select("id,name").eq("id",product_id).eq("owner_meta_id",OWNER).maybeSingle();
    if(!product)return json({error:"Produto não autorizado"},403);
    const {count:visits,error:visitError}=await db.from("trackup_page_visits").select("id",{count:"exact",head:true}).eq("product_id",product_id);
    const {count:checkoutClicks,error:clickError}=await db.from("trackup_page_visits").select("id",{count:"exact",head:true}).eq("product_id",product_id).not("checkout_clicked_at","is",null);
    if(visitError||clickError)return json({error:"Falha ao consultar visitas e cliques"},500);
    return json({product_id,visits:visits||0,checkout_visits:checkoutClicks||0,
      recording_since:"2026-11-15",note:"Cliques anteriores à ativação do registro não podem ser recuperados; clique não equivale necessariamente ao evento Meta InitiateCheckout."});
  }
  if(action.action==="stats"){
    const {data:products}=await db.from("trackup_products").select("id,name,currency").eq("owner_meta_id",OWNER);
    const allIds=(products||[]).map(p=>p.id);
    const requested=text(action.product_id);
    const ids=requested?allIds.filter(id=>id===requested):allIds;
    if(requested&&!ids.length)return json({error:"Produto não autorizado"},403);
    if(!ids.length)return json({product_pie:[],payment_pie:[],approved_count:0,revenue_by_currency:{},pending_count:0,pending_by_currency:{}});
    const {data,error}=await db.from("trackup_sales").select("product_id,status,payment_method,amount,currency,created_at").in("product_id",ids).order("created_at",{ascending:false}).limit(10000);
    if(error)return json({error:"Não foi possível obter vendas"},500);
    const since=typeof action.since==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(action.since)?action.since:null;
    const until=typeof action.until==="string"&&/^\d{4}-\d{2}-\d{2}$/.test(action.until)?action.until:null;
    const inPeriod=(data||[]).filter(v=>(!since||v.created_at.slice(0,10)>=since)&&(!until||v.created_at.slice(0,10)<=until));
     const filtered=inPeriod.filter(v=>v.status==="approved");
     const pending=inPeriod.filter(v=>v.status==="pending");
     const pendingByCurrency:Record<string,number>={};
     for(const sale of pending){pendingByCurrency[sale.currency]=(pendingByCurrency[sale.currency]||0)+Number(sale.amount); }
    const productMap=new Map((products||[]).map(p=>[p.id,p.name]));
    const p=new Map<string,number>();const m=new Map<string,number>();const revenues:Record<string,number>={};
    for(const sale of filtered){const label=productMap.get(sale.product_id)||"Outro produto";p.set(label,(p.get(label)||0)+1);const method=sale.payment_method==="pix"?"Pix":sale.payment_method==="card"?"Cartão":sale.payment_method==="boleto"?"Boleto":"Outros";m.set(method,(m.get(method)||0)+1);revenues[sale.currency]=(revenues[sale.currency]||0)+Number(sale.amount);}
    return json({product_pie:[...p].map(([name,value])=>({name,value})),payment_pie:[...m].map(([name,value])=>({name,value})),approved_count:filtered.length,revenue_by_currency:revenues,pending_count:pending.length,pending_by_currency:pendingByCurrency,limited:(data||[]).length===10000});
  }
  return json({error:"Ação desconhecida"},400);
 }catch(e){console.error("trackup checkout error",e instanceof Error?e.message:"unknown");return json({error:"Erro ao processar solicitação"},500);}
});