import {useEffect,useRef,useState} from "react";
import {Copy,Plus,RefreshCw,ShieldCheck,Link2,CheckCircle2,AlertTriangle} from "lucide-react";

const endpoint="https://ystxfmrhbqybdilmuzwc.supabase.co/functions/v1/trackup-checkouts";
type Product={id:string;name:string;currency:string;active:boolean};
type Connection={id:string;product_id:string;platform:string;external_product_id:string|null;webhook_url:string|null;enabled:boolean;has_provider_secret:boolean;last_event_at:string|null};
type TrackedSale={id:string;product_name:string;platform:string;status:string;transaction_id:string;payment_method:string;amount:number;currency:string;campaign_id:string|null;utm_campaign:string|null;tracking_visit_code:string|null;meta_delivery:string;created_at:string};
type CoverageGroup={product_id:string;platform:string;total:number;measured:number;legacy:number;sent:number;failed:number;pending:number;params:Record<string,{present:number;percent:number|null}>};
const coverageFields=[["fbp","FBP"],["fbc","FBC"],["em","E-mail"],["ph","Telefone"],["fn","Nome"],["ln","Sobrenome"],["external_id","External ID"],["client_ip_address","IP do cliente"],["client_user_agent","User Agent"],["country","País"],["ct","Cidade"],["st","Estado"],["zp","CEP"],["event_source_url","URL do evento"],["visit_match","Visita vinculada"]];
const platforms=[{id:"cakto",name:"Cakto"},{id:"hotmart",name:"Hotmart"},{id:"vega",name:"Vega Checkout"},{id:"wiven",name:"Wiven"},{id:"other",name:"Outra plataforma"}];
export default function CheckoutIntegrations({session}:{session:string|null}){
 const [products,setProducts]=useState<Product[]>([]);
 const [connections,setConnections]=useState<Connection[]>([]);
 const [recentSales,setRecentSales]=useState<TrackedSale[]>([]);
 const [saleStatusFilter,setSaleStatusFilter]=useState("all");
 const filteredSales=recentSales.filter(sale=>saleStatusFilter==="all"||sale.status===saleStatusFilter);
 const saleStatusLabels:Record<string,string>={approved:"Aprovado",pending:"Pagamento pendente",refused:"Recusado",refunded:"Reembolsado",chargeback:"Chargeback",canceled:"Cancelado"};
 const [visitStats,setVisitStats]=useState<{visits:number;checkout_visits:number;note:string}|null>(null);
 const [visitStatsBusy,setVisitStatsBusy]=useState(false);
 const [coverageGroups,setCoverageGroups]=useState<CoverageGroup[]>([]);
 const [coverageBusy,setCoverageBusy]=useState(false);
 const [name,setName]=useState("");
 const [currency,setCurrency]=useState("BRL");
 const [productId,setProductId]=useState("");
 const [platform,setPlatform]=useState("cakto");
 const [externalId,setExternalId]=useState("");
 const [providerSecret,setProviderSecret]=useState("");
 const [secretsByConnection,setSecretsByConnection]=useState<Record<string,string>>({});
 const [externalByConnection,setExternalByConnection]=useState<Record<string,string>>({});
 const selectedConnections=connections.filter(c=>c.product_id===productId);
 const availablePlatforms=platforms.filter(p=>!selectedConnections.some(c=>c.platform===p.id));
 const [pixelId,setPixelId]=useState("");
 const [capiToken,setCapiToken]=useState("");
 const [testEventCode,setTestEventCode]=useState("");
 const [pixelEnabled,setPixelEnabled]=useState(false);
 const [pixelHasToken,setPixelHasToken]=useState(false);
 const [pixelSaved,setPixelSaved]=useState(false);
 const [pixelCheck,setPixelCheck]=useState<{verified:boolean;status:string;message:string;pixel_name?:string|null;checked_at?:string}|null>(null);
 const [checkingPixel,setCheckingPixel]=useState(false);
 const [busy,setBusy]=useState(false);
 const [feedback,setFeedback]=useState("");
 const [error,setError]=useState("");
 const [copiedKey,setCopiedKey]=useState("");
 const copyReset=useRef<ReturnType<typeof setTimeout>|null>(null);
 useEffect(()=>()=>{if(copyReset.current)clearTimeout(copyReset.current);},[]);
 const copyValue=async(value:string,key:string)=>{
  try{
   await navigator.clipboard.writeText(value);
   setCopiedKey(key);
   if(copyReset.current)clearTimeout(copyReset.current);
   copyReset.current=setTimeout(()=>setCopiedKey(""),1500);
  }catch{
   setError("Não foi possível copiar automaticamente. Selecione e copie o texto.");
  }
 };
 const fetchApi=async(action:string,details:Record<string,unknown>={})=>{
   if(!session)throw Error("Conecte seu Facebook antes de cadastrar integrações.");
   const res=await fetch(endpoint,{method:"POST",headers:{"Content-Type":"application/json",Authorization:"Bearer "+session},body:JSON.stringify({action,...details})});
   const result=await res.json();
   if(!res.ok)throw Error(result.error||"Falha ao comunicar com Supabase.");
   return result;
 };
 const refresh=async()=>{
  setError("");
  try{
   const data=await fetchApi("list");
   setProducts(data.products||[]);
   setConnections(data.connections||[]);
   const recent=await fetchApi("recent_sales").catch(()=>({sales:[]}));
   setRecentSales(recent.sales||[]);
   const coverage=await fetchApi("tracking_diagnostics").catch(()=>({diagnostics:[]}));
   setCoverageGroups(coverage.diagnostics||[]);
   setProductId(id=>(data.products||[]).some((p:Product)=>p.id===id)?id:(data.products||[])[0]?.id||"");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível carregar produtos.");}
 };
 useEffect(()=>{if(session)void refresh();else{setProducts([]);setConnections([]);}},[session]);
 const loadCoverage=async()=>{
  if(!session)return;
  setCoverageBusy(true);
  try{const result=await fetchApi("tracking_diagnostics");setCoverageGroups(result.diagnostics||[]);}
  catch(e){setError(e instanceof Error?e.message:"Não foi possível carregar o diagnóstico CAPI.");}
  finally{setCoverageBusy(false);}
 };
 const selectedCoverage=coverageGroups.filter(group=>group.product_id===productId);
 const loadVisitStats=async(id:string)=>{
  if(!id||!session){setVisitStats(null);return;}
  setVisitStats(null);setVisitStatsBusy(true);
  try{
    const result=await fetchApi("visit_stats",{product_id:id});
    setVisitStats(result);
  }catch{setVisitStats(null);}
  finally{setVisitStatsBusy(false);}
 };
 useEffect(()=>{if(productId&&session)void loadVisitStats(productId);else setVisitStats(null);},[productId,session]);
 const createProduct=async()=>{
  if(!name.trim())return;
  setBusy(true);setError("");setFeedback("");
  try{const value=await fetchApi("create_product",{name:name.trim(),currency});setName("");setProductId(value.product.id);await refresh();setFeedback("Produto criado. Agora escolha sua plataforma e gere a URL exclusiva.");}
  catch(e){setError(e instanceof Error?e.message:"Falha ao criar produto.");}
  finally{setBusy(false);}
 };
 const loadPixel=async(id:string)=>{
  if(!id){setPixelId("");setPixelEnabled(false);setPixelHasToken(false);setPixelSaved(false);setPixelCheck(null);return;}
  setPixelCheck(null);setPixelSaved(false);
  try{
   const response=await fetchApi("pixel_config",{product_id:id});
   setPixelId(response.pixel?.pixel_id||"");
   setPixelSaved(!!response.pixel);
   setPixelEnabled(!!response.pixel?.enabled);
   setPixelHasToken(!!response.pixel?.has_token);
   setTestEventCode(response.pixel?.test_event_code||"");
   setCapiToken("");
  }catch(e){setPixelSaved(false);setError(e instanceof Error?e.message:"Erro ao consultar Pixel.");}
 };
 useEffect(()=>{if(session&&productId)void loadPixel(productId);},[session,productId]);
 const savePixel=async()=>{
  setBusy(true);setError("");setFeedback("");
  try{
   await fetchApi("save_pixel",{product_id:productId,pixel_id:pixelId.trim(),access_token:capiToken.trim(),enabled:pixelEnabled,test_event_code:testEventCode.trim()});
   setCapiToken("");setPixelHasToken(true);setPixelSaved(true);setPixelCheck(null);
   setFeedback("Pixel salvo no TrackUp. Clique em Verificar conexão para conferir o acesso na Meta.");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível salvar a configuração do Pixel.");}
  finally{setBusy(false);}
 };
 const verifyPixel=async()=>{
  if(!productId)return;
  setCheckingPixel(true);setError("");setPixelCheck(null);
  try{
   const result=await fetchApi("verify_pixel",{product_id:productId});
   setPixelCheck(result);
  }catch(e){
   setPixelCheck({verified:false,status:"unavailable",message:e instanceof Error?e.message:"Não foi possível verificar a conexão."});
  }finally{setCheckingPixel(false);}
 };
 const adParams="?utm_source=facebook&utm_medium=paid&utm_campaign={{campaign.name}}&utm_content={{ad.name}}&campaign_id={{campaign.id}}&adset_id={{adset.id}}&ad_id={{ad.id}}";
 const installCode=productId?'<script async src="https://painelpessoallow.lovable.app/trackup-site.js?product='+encodeURIComponent(productId)+'"></script>':"";
 const createConnection=async(chosenPlatform=platform)=>{
  if(!productId)return;
  setBusy(true);setError("");setFeedback("");
  try{
   await fetchApi("create_connection",{product_id:productId,platform:chosenPlatform,external_product_id:chosenPlatform===platform?externalId.trim():"",provider_secret:chosenPlatform===platform?providerSecret.trim():""});
   setExternalId("");setProviderSecret("");
   await refresh();setFeedback("URL exclusiva criada. Cadastre-a na plataforma e informe o token de validação, quando exigido.");
  }catch(e){setError(e instanceof Error?e.message:"Falha ao criar webhook.");}
  finally{setBusy(false);}
 };
 const saveExternalId=async(c:Connection)=>{
  setBusy(true);setError("");setFeedback("");
  try{await fetchApi("set_external_product_id",{id:c.id,external_product_id:(externalByConnection[c.id]??c.external_product_id??"").trim()});await refresh();setFeedback("ID externo atualizado. A URL do webhook continua a mesma.");}
  catch(e){setError(e instanceof Error?e.message:"Falha ao atualizar ID externo.");}finally{setBusy(false);}
 };
 const saveProviderSecret=async(c:Connection)=>{
  const value=(secretsByConnection[c.id]||"").trim();
  if(value.length<8)return;
  setBusy(true);setError("");setFeedback("");
  try{
   await fetchApi("set_provider_secret",{id:c.id,provider_secret:value});
   setSecretsByConnection(old=>({...old,[c.id]:""}));
   await refresh();setFeedback("Token guardado. O checkout pode enviar eventos autenticados ao TrackUp.");
  }catch(e){setError(e instanceof Error?e.message:"Não foi possível guardar o token.");}
  finally{setBusy(false);}
 };
 const toggle=async(c:Connection)=>{
  setBusy(true);setError("");
  try{await fetchApi("toggle_connection",{id:c.id,enabled:!c.enabled});await refresh();}
  catch(e){setError(e instanceof Error?e.message:"Falha ao atualizar integração.");}
  finally{setBusy(false);}
 };
 const inputClass="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm outline-none focus:border-blue-500";
 return <div className="space-y-5">
  <div className="flex flex-wrap items-start justify-between gap-3">
   <div><h2 className="text-lg font-semibold text-[#102142]">Integração de vendas por produto</h2><p className="mt-1 text-sm text-slate-500">Vários checkouts por produto, com uma URL exclusiva para cada plataforma e um único Pixel. Eventos de aprovação, pendência, reembolso e chargeback alimentam o TrackUp.</p><p className="mt-2 inline-flex items-center gap-1 rounded-lg bg-green-50 px-2 py-1 text-xs font-medium text-green-800"><ShieldCheck size={14}/>Produtos, URLs, Hottok e Pixel ficam guardados com segurança no Supabase, mesmo após fechar o TrackUp.</p></div>
   <button onClick={()=>void refresh()} disabled={busy||!session} className="flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-sm font-semibold"><RefreshCw size={15}/>Atualizar</button>
  </div>
  {!session&&<p className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-sm text-amber-800">Faça login com seu Facebook pessoal em Integrações → Facebook Ads antes de cadastrar produtos.</p>}
  {error&&<p role="alert" className="rounded-lg bg-red-50 p-3 text-sm text-red-700">{error}</p>}
  {feedback&&<p role="status" className="rounded-lg bg-green-50 p-3 text-sm text-green-700"><CheckCircle2 size={15} className="mr-2 inline"/>{feedback}</p>}
  <section className="rounded-xl border border-[#dae3f2] bg-white p-4 sm:p-5">
   <div className="mb-4 flex items-center gap-2"><span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">1</span><h3 className="font-semibold">Cadastrar produto no TrackUp</h3></div>
   <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_100px_auto]">
    <label className="text-xs text-slate-500">Nome do produto<input value={name} onChange={e=>setName(e.target.value)} placeholder="Ex.: Formação Mecânico Automotivo" className={inputClass}/></label>
    <label className="text-xs text-slate-500">Moeda<select value={currency} onChange={e=>setCurrency(e.target.value)} className={inputClass}><option>BRL</option><option>USD</option><option>EUR</option></select></label>
    <button disabled={!session||busy||name.trim().length<3} onClick={()=>void createProduct()} className="self-end rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"><Plus size={15} className="mr-1 inline"/>Criar produto</button>
   </div>
  </section>
  <section className="rounded-xl border border-[#dae3f2] bg-white p-4 sm:p-5">
   <div className="mb-4 flex items-center gap-2"><span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">2</span><h3 className="font-semibold">Adicionar checkouts ao produto</h3></div>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="text-xs text-slate-500">Produto cadastrado<select className={inputClass} value={productId} onChange={e=>setProductId(e.target.value)}><option value="">Selecione um produto</option>{products.map(p=><option key={p.id} value={p.id}>{p.name} ({p.currency})</option>)}</select></label>
    <label className="text-xs text-slate-500">Checkout a adicionar<select className={inputClass} value={platform} onChange={e=>{setPlatform(e.target.value);setProviderSecret("");setExternalId("");}}>{platforms.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label className="text-xs text-slate-500">ID do produto na plataforma (opcional)<input className={inputClass} value={externalId} onChange={e=>setExternalId(e.target.value)} placeholder="Deixe vazio se o checkout não fornece ID"/></label>
    <label className="text-xs text-slate-500">{platform==="hotmart"?"Hottok da Hotmart":platform==="cakto"?"Chave secreta do webhook Cakto":platform==="wiven"?"Token de validação da Wiven":"Token adicional (opcional)"}<input className={inputClass} type="password" autoComplete="off" value={providerSecret} onChange={e=>setProviderSecret(e.target.value)} placeholder={platform==="hotmart"?"Pode deixar vazio e informar depois":platform==="cakto"||platform==="wiven"?"Pode deixar vazio e informar depois":"Opcional para esta plataforma"}/></label>
   </div>
   <p className="mt-3 text-xs leading-5 text-slate-500">{platform==="cakto"?"Você pode criar a URL primeiro e informar depois a chave secreta do webhook Cakto.":platform==="hotmart"?"Primeiro gere a URL sem Hottok, cadastre-a na Hotmart e depois volte para informar o Hottok na conexão criada.":platform==="wiven"?"Wiven: gere a URL, cadastre o webhook para um único produto e volte para informar o token de validação. Cada checkout usa o mesmo Pixel do produto. CAPI Wiven habilitada somente para MEC - BR; demais produtos sujeitos a revisão.":platform==="vega"?"Vega: use a URL exclusiva como segredo de acesso; a documentação consultada não confirmou cabeçalho de assinatura para o webhook.":"Outra plataforma: o formato do evento precisará ser compatível ou ter um adaptador próprio."}</p>
   <button disabled={!session||busy||!productId||selectedConnections.some(c=>c.platform===platform&&!externalId.trim())} onClick={()=>void createConnection()} className="mt-4 flex items-center gap-2 rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40"><Link2 size={16}/>Adicionar checkout e gerar webhook</button>
   {productId&&<div className="mt-4 rounded-lg border border-blue-200 bg-blue-50/50 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2"><strong className="text-sm">Checkouts deste produto ({selectedConnections.length})</strong><span className="text-xs text-slate-600">Mesmo Pixel · webhooks separados</span></div>
    <div className="mt-2 flex flex-wrap gap-2">{selectedConnections.map(c=><span key={c.id} className="rounded-md border bg-white px-2 py-1 text-xs">{platforms.find(p=>p.id===c.platform)?.name||c.platform} · {c.enabled?"Ativo":"Desativado"}</span>)}{!selectedConnections.length&&<span className="text-xs text-slate-500">Nenhum checkout vinculado</span>}</div>
    <div className="mt-3 flex flex-wrap gap-2">{availablePlatforms.map(p=><button key={p.id} type="button" disabled={!session||busy} onClick={()=>{setPlatform(p.id);setExternalId("");setProviderSecret("");}} className="inline-flex items-center gap-1 rounded-lg border border-blue-200 bg-white px-3 py-2 text-xs font-semibold text-blue-800 disabled:opacity-40"><Plus size={14}/>Adicionar {p.name}</button>)}</div>
    <p className="mt-2 text-xs text-slate-500">Escolha outro checkout acima e clique em Adicionar checkout e gerar webhook. Não é necessário criar outro produto ou Pixel.</p>
   </div>}
  </section>
  <section className="rounded-xl border border-[#dae3f2] bg-white p-4 sm:p-5">
   <div className="mb-4 flex items-center gap-2"><span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">3</span><h3 className="font-semibold">Pixel Meta + API de Conversões (CAPI)</h3></div>
   <p className="mb-4 text-xs leading-5 text-slate-600">Vincule o Pixel ao produto cadastrado. Os dados do anúncio são captados na página, e a compra aprovada recebida pelo webhook é enviada ao Pixel via servidor. A Meta atribui o evento automaticamente usando seus identificadores.</p>
   <div className="grid gap-3 sm:grid-cols-2">
    <label className="text-xs text-slate-500">Pixel ID (Gerenciador de Eventos)<input value={pixelId} onChange={e=>setPixelId(e.target.value)} className={inputClass} placeholder="123456789012345"/></label>
    <label className="text-xs text-slate-500">Token da API de Conversões (não fica no site)<input type="password" autoComplete="off" value={capiToken} onChange={e=>setCapiToken(e.target.value)} className={inputClass} placeholder={pixelHasToken?"Token já salvo; deixe vazio para manter":"Cole o token CAPI gerado pela Meta"}/></label>
    <label className="text-xs text-slate-500">Código de evento de teste (opcional)<input value={testEventCode} onChange={e=>setTestEventCode(e.target.value)} className={inputClass} placeholder="TEST12345"/></label>
    <label className="flex items-center gap-2 self-end rounded-lg border border-slate-200 px-3 py-2 text-sm"><input type="checkbox" checked={pixelEnabled} onChange={e=>setPixelEnabled(e.target.checked)} className="h-4 w-4 accent-blue-600"/>Enviar compras aprovadas para a Meta</label>
   </div>
   <div className="mt-4 flex flex-wrap items-center gap-2">
    <button onClick={()=>void savePixel()} disabled={!session||busy||!productId||!/^\d{8,30}$/.test(pixelId)||(pixelEnabled&&!capiToken&&!pixelHasToken)} className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-40">Guardar Pixel e CAPI</button>
    <button type="button" onClick={()=>void verifyPixel()} disabled={!session||busy||checkingPixel||!productId||!pixelSaved} className="inline-flex items-center gap-2 rounded-lg border border-blue-200 bg-blue-50 px-4 py-2 text-sm font-semibold text-blue-800 disabled:opacity-40"><ShieldCheck size={16}/>{checkingPixel?"Verificando…":"Verificar conexão"}</button>
    <span className={"text-xs font-medium "+(pixelSaved&&pixelHasToken?"text-green-700":"text-amber-700")}>{pixelSaved?(pixelHasToken?"Pixel e token salvos no TrackUp":"Pixel salvo, token ausente"):"Pixel ainda não cadastrado neste produto"}</span>
   </div>
   {pixelCheck&&<div role="status" className={"mt-3 rounded-lg border px-3 py-2 text-xs leading-5 "+(pixelCheck.verified?"border-green-200 bg-green-50 text-green-900":"border-amber-200 bg-amber-50 text-amber-900")}>
     <div className="flex items-center gap-2 font-semibold">{pixelCheck.verified?<CheckCircle2 size={16}/>:<AlertTriangle size={16}/>}
       {pixelCheck.verified?"Conexão com a Meta confirmada":"Verificação não concluída"}
     </div>
     <p className="mt-1">{pixelCheck.message}</p>
     {pixelCheck.verified&&<p className="mt-1">Pixel: {pixelId}{pixelCheck.pixel_name?" · "+pixelCheck.pixel_name:""} · {pixelEnabled?"Envio CAPI ativado":"Envio CAPI desativado"}</p>}
   </div>}
   <p className="mt-2 text-[11px] leading-5 text-slate-500">A verificação consulta a Meta sem criar eventos fictícios. Para confirmar o recebimento de Purchase, consulte os Eventos de Teste da Meta após uma venda de teste real.</p>
  </section>
  <section className="rounded-xl border border-[#dae3f2] bg-white p-4 sm:p-5">
   <div className="mb-3 flex items-center gap-2"><span className="rounded-full bg-blue-50 px-2 py-1 text-xs font-semibold text-blue-700">4</span><h3 className="font-semibold">Código de rastreamento da página</h3></div>
   <p className="mb-3 text-xs leading-5 text-slate-600">Instale o código na página de vendas do produto selecionado. O TrackUp captura os parâmetros de anúncio e acrescenta um identificador ao link do checkout, para conectar a visita à compra recebida por webhook.</p>
   <textarea className="h-20 w-full rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs" readOnly value={installCode} placeholder="Selecione um produto para gerar o código"/>
   <button type="button" className="mt-2 flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold" disabled={!installCode} onClick={()=>installCode&&void copyValue(installCode,"script")}><Copy size={14}/>{copiedKey==="script"?"Copiado!":"Copiar código da página"}</button>
   <div className="mt-4 rounded-lg border border-slate-200 p-3">
    <div className="mb-2 text-xs font-semibold text-slate-700">Parâmetros para colocar no URL do anúncio (Meta Ads)</div>
    <textarea readOnly value={adParams} className="h-20 w-full rounded-lg bg-slate-50 p-2 font-mono text-[11px]" aria-label="Parâmetros Meta para atribuição"/>
    <button type="button" className="mt-2 flex items-center gap-1 rounded-lg border px-3 py-2 text-xs font-semibold" onClick={()=>void copyValue(adParams,"params")}><Copy size={14}/>{copiedKey==="params"?"Copiado!":"Copiar parâmetros da campanha"}</button>
    <p className="mt-2 text-[11px] text-slate-500">Acrescente esses parâmetros ao link da página de vendas. O TrackUp grava campanha, conjunto e anúncio e tenta associar à transação via identificador enviado ao checkout. A Meta faz sua própria atribuição usando fbp/fbc e outros identificadores; não é possível forçar uma campanha no evento CAPI.</p>
   </div>
   <p className="mt-3 text-xs text-amber-700">Evite duplicar o evento Purchase: se seu checkout já envia Purchase por Pixel/CAPI para esse mesmo Pixel, desative o envio paralelo ou configure deduplicação com o mesmo event_id antes de ativar esta integração. Siga também os requisitos de consentimento e privacidade aplicáveis.</p>
  </section>
  <section className="rounded-xl border border-[#dae3f2] bg-white p-4 sm:p-5">
   <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Visitas e cliques no checkout</h3><button type="button" className="rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-40" disabled={visitStatsBusy||!productId} onClick={()=>void loadVisitStats(productId)}>{visitStatsBusy?"Consultando…":"Atualizar métricas"}</button></div>
   <div className="grid grid-cols-2 gap-3">
    <div className="rounded-lg bg-slate-50 p-3"><p className="text-xs text-slate-500">Visitas rastreadas</p><p className="mt-1 text-2xl font-bold text-slate-800">{visitStats?.visits??"—"}</p></div>
    <div className="rounded-lg bg-blue-50 p-3"><p className="text-xs text-blue-700">Visitas com clique no checkout</p><p className="mt-1 text-2xl font-bold text-blue-900">{visitStats?.checkout_visits??"—"}</p></div>
   </div>
   <p className="mt-2 text-xs text-slate-500">Os cliques começaram a ser armazenados após a atualização do rastreador. Não representa necessariamente o InitiateCheckout da Meta. Eventos anteriores não podem ser recuperados retroativamente.</p>
  </section>
  <section className="rounded-xl border border-[#dae3f2] bg-white p-4 sm:p-5">
   <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><div><h3 className="font-semibold">Qualidade do rastreamento CAPI</h3><p className="mt-1 text-xs text-slate-500">Cobertura dos dados realmente enviados em Purchase, separada por checkout.</p></div><button type="button" disabled={coverageBusy||!session} onClick={()=>void loadCoverage()} className="rounded-lg border px-3 py-1.5 text-xs font-semibold disabled:opacity-40">{coverageBusy?"Atualizando…":"Atualizar diagnóstico"}</button></div>
   {!productId?<p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Selecione um produto para visualizar a cobertura.</p>:!selectedCoverage.length?<p className="rounded-lg bg-slate-50 p-4 text-sm text-slate-500">Nenhum envio CAPI registrado para este produto ainda.</p>:<div className="grid gap-4 xl:grid-cols-2">
    {selectedCoverage.map(group=><div key={group.product_id+group.platform} className="min-w-0 rounded-lg border border-slate-200 p-3">
     <div className="flex flex-wrap items-center justify-between gap-2"><strong className="capitalize">{platforms.find(p=>p.id===group.platform)?.name||group.platform}</strong><span className="text-xs text-slate-500">{group.sent} enviados · {group.failed} falhas · {group.pending} pendentes</span></div>
     <p className="mt-1 text-[11px] text-slate-500">{group.measured} compras medidas · {group.legacy} envios antigos sem medição</p>
     <div className="mt-3 overflow-x-auto"><table className="w-full min-w-[300px] text-left text-xs"><thead className="border-b text-slate-500"><tr><th className="py-2 pr-2">Parâmetro</th><th className="py-2">Cobertura</th></tr></thead><tbody>
      {coverageFields.map(([key,label])=>{const p=group.params[key];return <tr key={key} className="border-b border-slate-100"><td className="py-1.5 pr-2">{label}</td><td className="py-1.5">{p?.percent===null||!p?"—":p.percent+"% ("+p.present+"/"+group.measured+")"}</td></tr>;})}
     </tbody></table></div>
    </div>)}
   </div>}
   <p className="mt-3 text-[11px] leading-5 text-slate-500">Os percentuais contam apenas envios registrados após a medição ser ativada. Eventos legados são exibidos separadamente; nenhuma compra antiga foi reenviada. FBP/FBC e PII dependem da disponibilidade de dados reais do checkout e do consentimento aplicável.</p>
  </section>
  <section className="rounded-xl border border-[#dae3f2] bg-white p-4 sm:p-5">
   <h3 className="mb-1 font-semibold">Conexões configuradas</h3>
   <p className="mb-4 text-xs text-slate-500">{connections.length} conexões · compartilhe cada URL somente com a plataforma correspondente. Selecione compra aprovada, pagamento pendente, reembolso e chargeback.</p>
   <div className="space-y-3">
    {connections.map(c=><div key={c.id} className="rounded-xl border border-slate-200 p-3">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
       <div className="min-w-0"><div className="flex flex-wrap items-center gap-2 text-sm font-semibold">{products.find(p=>p.id===c.product_id)?.name||"Produto"}<span className="rounded-md bg-blue-50 px-2 py-0.5 text-xs font-medium text-blue-700">{platforms.find(p=>p.id===c.platform)?.name||c.platform}</span></div><div className="mt-1 text-xs text-slate-500">ID plataforma: {c.external_product_id||"não informado"} · Último evento: {c.last_event_at?new Date(c.last_event_at).toLocaleString("pt-BR"):"aguardando"}</div></div>
       <label className="flex cursor-pointer items-center gap-2 text-xs font-semibold text-slate-600"><input type="checkbox" checked={c.enabled} onChange={()=>void toggle(c)} disabled={busy} className="h-4 w-4 accent-blue-600"/>{c.enabled?"Ativo":"Desativado"}</label>
      </div>
      <div className="flex items-center gap-2"><input className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-slate-50 p-2 font-mono text-[11px]" value={c.webhook_url||""} readOnly aria-label="URL exclusiva do webhook"/><button className="flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold" onClick={()=>c.webhook_url&&void copyValue(c.webhook_url,"webhook-"+c.id)} disabled={!c.webhook_url}><Copy size={14}/>{copiedKey==="webhook-"+c.id?"Copiado!":"Copiar"}</button></div>
      <div className="mt-3 flex flex-wrap items-end gap-2"><label className="min-w-40 flex-1 text-xs text-slate-500">ID externo (opcional)<input className={inputClass} value={externalByConnection[c.id]??c.external_product_id??""} onChange={e=>setExternalByConnection(old=>({...old,[c.id]:e.target.value}))} placeholder="Vazio se não houver ID"/></label><button type="button" disabled={busy} onClick={()=>void saveExternalId(c)} className="rounded-lg border px-3 py-2 text-xs font-semibold disabled:opacity-40">Salvar ID</button></div>
      {(c.platform==="hotmart"||c.platform==="cakto"||c.platform==="wiven")&&<div className="mt-3 rounded-lg border border-slate-200 bg-slate-50 p-3">
        <div className="mb-2 text-xs font-semibold text-slate-700">{c.platform==="hotmart"?"Autenticação Hotmart (Hottok)":c.platform==="wiven"?"Token de validação Wiven":"Segredo do webhook Cakto"} — {c.has_provider_secret?"Configurado":"Pendente"}</div>
        <p className="mb-2 text-[11px] text-slate-500">{c.has_provider_secret?"Você pode substituir a chave salva se necessário.":"Cadastre a URL acima no checkout, obtenha a chave de autenticação e cole aqui para habilitar o processamento seguro."}</p>
        <div className="flex flex-wrap gap-2">
          <input type="password" autoComplete="off" value={secretsByConnection[c.id]||""} onChange={e=>setSecretsByConnection(old=>({...old,[c.id]:e.target.value}))} className="min-w-48 flex-1 rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm" placeholder={c.platform==="hotmart"?"Cole o Hottok da Hotmart":c.platform==="wiven"?"Cole o token da Wiven":"Cole o segredo da Cakto"}/>
          <button type="button" disabled={busy||(secretsByConnection[c.id]||"").trim().length<8} onClick={()=>void saveProviderSecret(c)} className="rounded-lg bg-blue-600 px-3 py-2 text-xs font-semibold text-white disabled:opacity-40">Guardar autenticação</button>
        </div>
      </div>}
    </div>)}
    {!connections.length&&<p className="rounded-lg border border-dashed border-slate-200 p-8 text-center text-sm text-slate-500">Nenhum webhook configurado. Crie um produto e gere sua primeira conexão.</p>}
   </div>
  </section>
  <section className="rounded-xl border border-[#dae3f2] bg-white p-4 sm:p-5">
   <div className="mb-3 flex flex-wrap items-center justify-between gap-2"><h3 className="font-semibold">Últimas vendas e origem dos anúncios</h3><div className="flex flex-wrap items-center gap-2"><label className="text-xs text-slate-600">Status <select aria-label="Filtrar pagamentos por status" value={saleStatusFilter} onChange={e=>setSaleStatusFilter(e.target.value)} className="rounded-md border border-slate-200 bg-white px-2 py-1"><option value="all">Todos</option>{Object.entries(saleStatusLabels).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label><span className="text-xs text-slate-500">{filteredSales.length} de {recentSales.length} registros recentes</span></div></div>
   <div className="overflow-x-auto">
    <table className="w-full min-w-[720px] text-left text-xs">
     <thead className="border-b text-slate-500"><tr><th className="p-3">Produto / plataforma</th><th className="p-3">Venda</th><th className="p-3">Campanha (UTM / ID)</th><th className="p-3">Identificou visita?</th><th className="p-3">Meta CAPI</th></tr></thead>
     <tbody>{filteredSales.map(sale=><tr key={sale.id} className="border-b border-slate-100">
      <td className="p-3"><strong className="block">{sale.product_name}</strong><span className="text-slate-500">{sale.platform}</span></td>
      <td className="p-3"><strong className={"block "+(sale.status==="pending"?"text-amber-700":sale.status==="approved"?"text-green-700":"text-slate-700")}>{saleStatusLabels[sale.status]||sale.status}</strong><span>{new Intl.NumberFormat("pt-BR",{style:"currency",currency:sale.currency}).format(sale.amount)}</span><span className="block text-[10px] text-slate-500">{sale.payment_method==="pix"?"Pix":sale.payment_method==="card"?"Cartão":sale.payment_method==="boleto"?"Boleto":sale.payment_method||"—"}</span><span className="block text-[10px] text-slate-400">{sale.transaction_id}</span></td>
      <td className="p-3"><span className="block break-all">{sale.utm_campaign||"—"}</span><span className="block break-all text-slate-500">{sale.campaign_id||"ID da campanha não captado"}</span></td>
      <td className="p-3">{sale.tracking_visit_code?"Sim":"Não"}</td>
      <td className="p-3">{sale.meta_delivery==="sent"?"Enviado":sale.meta_delivery==="failed"?"Falhou":sale.meta_delivery==="pending"?"Pendente":"Não enviado"}</td>
     </tr>)}</tbody>
    </table>
    {!filteredSales.length&&<p className="py-8 text-center text-xs text-slate-500">{recentSales.length?"Nenhum pagamento com este status entre os registros recentes.":"Sem vendas recebidas por webhook. Quando entrar uma compra, o TrackUp mostrará aqui a campanha identificada e a situação do envio à Meta."}</p>}
   </div>
  </section>
  <div className="flex items-start gap-3 rounded-lg bg-amber-50 p-4 text-xs leading-5 text-amber-800"><AlertTriangle size={18} className="shrink-0"/><span>Webhooks recebem novas notificações, não recuperam vendas antigas automaticamente. Antes de usar comercialmente, faça um evento de teste e confira a venda em TrackUp. Nunca coloque a URL secreta em anúncios ou páginas públicas.</span></div>
 </div>;
}