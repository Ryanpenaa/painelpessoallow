import {createClient} from "npm:@supabase/supabase-js@2.58.0";
const db=createClient(Deno.env.get("SUPABASE_URL")||"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",{auth:{persistSession:false,autoRefreshToken:false}});
const secret=Deno.env.get("META_APP_SECRET")||"";
const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Methods":"GET,POST,OPTIONS","Content-Type":"application/json","Cache-Control":"no-store"};
const reply=(d:unknown,status=200)=>new Response(JSON.stringify(d),{status,headers:cors});
const utf8=new TextEncoder();
const enc=(a:Uint8Array)=>btoa(String.fromCharCode(...a));
async function cipher(s:string){const key=await crypto.subtle.importKey("raw",await crypto.subtle.digest("SHA-256",utf8.encode("trackup-checkout-webhooks-v1:"+secret)),{name:"AES-GCM"},false,["encrypt"]);const iv=crypto.getRandomValues(new Uint8Array(12));const buf=new Uint8Array(await crypto.subtle.encrypt({name:"AES-GCM",iv},key,utf8.encode(s)));return enc(iv)+"."+enc(buf);}
const safe=(s:unknown,limit=220)=>typeof s==="string"?s.slice(0,limit):null;
Deno.serve(async req=>{
 try{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:cors});
  const url=new URL(req.url);
  const product=url.searchParams.get("product")||"";
  if(!/^[a-f0-9-]{36}$/.test(product))return reply({error:"Identificador de produto inválido"},400);
  if(req.method==="GET"){
   const {data}=await db.from("trackup_product_pixels").select("pixel_id,enabled").eq("product_id",product).maybeSingle();
   const {data:prod}=await db.from("trackup_products").select("id,active").eq("id",product).maybeSingle();
   if(!prod?.active)return reply({error:"Produto indisponível"},404);
   return reply({pixel_id:data?.enabled?data.pixel_id:null,tracking_enabled:true});
  }
  if(req.method!=="POST")return reply({error:"Use GET ou POST"},405);
  if(!secret)return reply({error:"Rastreamento não configurado"},503);
  if(Number(req.headers.get("content-length")||0)>12000)return reply({error:"Payload grande demais"},413);
  const data=await req.json().catch(()=>null);
  if(!data||typeof data!=="object")return reply({error:"JSON inválido"},400);
  const visit_code=safe(data.visit_code,70)||"";
  if(!(/^[a-f0-9]{24,64}$/.test(visit_code)||/^trk_[a-z0-9_]{18,60}$/i.test(visit_code)))return reply({error:"ID de visita inválido"},400);
  if(data.event!=="page_view"&&data.event!=="checkout_click")return reply({error:"Evento não permitido"},400);
  const landing_url=safe(data.landing_url,1600);
  let landing:URL;
  try{landing=new URL(landing_url||"");}catch{return reply({error:"URL de origem inválida"},400);}
  if(!["https:","http:"].includes(landing.protocol))return reply({error:"Protocolo inválido"},400);
  const claimed=req.headers.get("origin");
  if(claimed&&claimed!=="null"&&new URL(claimed).host!==landing.host)return reply({error:"Origem divergente"},403);
  const {data:productRow}=await db.from("trackup_products").select("id,active").eq("id",product).maybeSingle();
  if(!productRow?.active)return reply({error:"Produto indisponível"},404);
  const ip=(req.headers.get("cf-connecting-ip")||req.headers.get("x-real-ip")||"").slice(0,65);
  const now=new Date().toISOString();
  const fields={
   product_id:product,visit_code,fbp:safe(data.fbp,200),fbc:safe(data.fbc,400),fbclid:safe(data.fbclid,350),
   utm_source:safe(data.utm_source),utm_medium:safe(data.utm_medium),utm_campaign:safe(data.utm_campaign),utm_content:safe(data.utm_content),utm_term:safe(data.utm_term),
   campaign_id:safe(data.campaign_id),adset_id:safe(data.adset_id),ad_id:safe(data.ad_id),
   landing_url:landing.origin+landing.pathname,user_agent:safe(req.headers.get("user-agent"),400),ip_encrypted:ip?await cipher(ip):null,updated_at:now
  };
  const {data:prev}=await db.from("trackup_page_visits").select("id").eq("product_id",product).eq("visit_code",visit_code).maybeSingle();
  if(prev){
    const {data:original}=await db.from("trackup_page_visits")
      .select("fbp,fbc,fbclid,utm_source,utm_medium,utm_campaign,utm_content,utm_term,campaign_id,adset_id,ad_id,user_agent,ip_encrypted")
      .eq("id",prev.id).maybeSingle();
    const patch:Record<string,unknown>={updated_at:now};
    // Later browser refreshes may reveal Meta cookies or UTMs after async tags load.
    // Fill missing values only so the first captured attribution is preserved.
    for(const key of ["fbp","fbc","fbclid","utm_source","utm_medium","utm_campaign","utm_content","utm_term","campaign_id","adset_id","ad_id","user_agent","ip_encrypted"]){
      if(!original?.[key]&&fields[key])patch[key]=fields[key];
    }
    if(data.event==="checkout_click")patch.checkout_clicked_at=now;
    if(Object.keys(patch).length>1){const {error:updateError}=await db.from("trackup_page_visits").update(patch).eq("id",prev.id);if(updateError)return reply({error:"Falha ao registrar clique no checkout"},500);}
    return reply({ok:true,visit_code});
  }
  const {error}=await db.from("trackup_page_visits").insert({...fields,...(data.event==="checkout_click"?{checkout_clicked_at:now}:{})});
  if(error&&!String(error.message).includes("duplicate"))return reply({error:"Falha ao registrar visita"},500);
  return reply({ok:true,visit_code});
 }catch(e){console.error("visitor exception",e instanceof Error?e.message:"error");return reply({error:"Falha no rastreamento"},500);}
});