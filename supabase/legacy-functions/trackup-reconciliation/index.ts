import {createClient} from "npm:@supabase/supabase-js@2.58.0";
const db=createClient(Deno.env.get("SUPABASE_URL")||"",Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")||"",{auth:{persistSession:false,autoRefreshToken:false}});
const origin="https://painelpessoallow.lovable.app";
const newEndpoint="https://ystxfmrhbqybdilmuzwc.supabase.co/functions/v1/trackup-checkouts";
const headers={"Access-Control-Allow-Origin":origin,"Access-Control-Allow-Headers":"authorization,content-type,apikey","Access-Control-Allow-Methods":"POST,OPTIONS","Content-Type":"application/json","Cache-Control":"no-store","Vary":"Origin"};
const json=(data:unknown,status=200)=>new Response(JSON.stringify(data),{status,headers});
const mapped:Record<string,string>={"Mecânica Automotiva do Zero":"3MKJ1N","Aprenda Mecanica Automotiva!":"3N1GNC"};
function localDay(ms:number){
 const parts=new Intl.DateTimeFormat("en-CA",{timeZone:"America/Sao_Paulo",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(new Date(ms));
 return ["year","month","day"].map(t=>parts.find(p=>p.type===t)?.value).join("-");
}
Deno.serve(async req=>{
 if(req.method==="OPTIONS")return new Response(null,{status:204,headers});
 if(req.method!=="POST"||req.headers.get("origin")!==origin)return json({error:"Origem não autorizada"},403);
 const auth=req.headers.get("authorization")||"";
 if(!/^Bearer [a-f0-9]{64}$/i.test(auth))return json({error:"Sessão necessária"},401);
 try{
  // Same owner session as the TrackUp panel. Forward only to the original session authority.
  const verification=await fetch(newEndpoint,{method:"POST",headers:{Origin:origin,Authorization:auth,"Content-Type":"application/json"},body:JSON.stringify({action:"health_authorize"}),signal:AbortSignal.timeout(8000)});
  if(!verification.ok||!(await verification.json()).authorized)return json({error:"Sessão inválida"},401);
  const now=Date.now(),from=localDay(now-6*86400000),to=localDay(now),cutoff=new Date(now-8*86400000).toISOString();
  const counts=new Map<string,any>();let limited=false;
  for(let offset=0;offset<10000;offset+=500){
   const {data,error}=await db.from("tracking_financial_sales").select("source_product_name,approved_at").eq("source_platform","appmax").eq("status","approved").in("source_product_name",Object.keys(mapped)).gte("approved_at",cutoff).order("approved_at",{ascending:false}).order("id",{ascending:true}).range(offset,offset+499);
   if(error)throw new Error("Erro na fonte financeira");
   for(const row of data||[]){
    const date=localDay(Date.parse(row.approved_at));if(date<from||date>to)continue;
    const id=mapped[row.source_product_name],key=date+"|"+id;
    if(!counts.has(key))counts.set(key,{date,external_product_id:id,approved:0});
    counts.get(key).approved++;
   }
   if((data||[]).length<500)break;
   if(offset===9500)limited=true;
  }
  const {data:last,error}=await db.from("appmax_webhook_inbox").select("received_at").order("received_at",{ascending:false}).limit(1).maybeSingle();
  if(error)throw new Error("Falha ao consultar última sincronização");
  return json({source:"appmax",counts:[...counts.values()],from,to,as_of:new Date().toISOString(),last_financial_webhook:last?.received_at||null,limited});
 }catch{return json({error:"Fonte financeira temporariamente indisponível"},503);}
});
