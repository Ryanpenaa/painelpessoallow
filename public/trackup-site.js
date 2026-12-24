/* TrackUp Analytics visitor attribution: embed one script per product.
   Install only when tracking consent requirements are satisfied.
   Never put Meta CAPI tokens or webhook secrets in this file. */
(function(){
  "use strict";
  var script=document.currentScript;
  if(!script)return;
  var src;
  try{src=new URL(script.src);}catch{return;}
  var product=src.searchParams.get("product")||"";
  if(!/^[0-9a-f-]{36}$/i.test(product))return;
  if(!window.__trackupInitialized)window.__trackupInitialized={};
  if(window.__trackupInitialized[product])return;
  window.__trackupInitialized[product]=true;
  var api="https://ystxfmrhbqybdilmuzwc.supabase.co/functions/v1/trackup-visitor?product="+encodeURIComponent(product);
  var current=new URL(location.href);
  var params=current.searchParams;
  var storageKey="trackup.attribution."+product;
  var now=Date.now();
  var session=null;
  try{session=JSON.parse(sessionStorage.getItem(storageKey)||"null");}catch{}
  var attributionKeys=["utm_source","utm_medium","utm_campaign","utm_content","utm_term","utm_id","campaign_id","adset_id","ad_id","src","sck","placement","fbclid"];
  var incoming={};
  attributionKeys.forEach(function(k){var v=params.get(k);if(v)incoming[k]=v;});
  // Keep utm_id separate: old links used it for either a campaign or an ad.
  function clean(v){return typeof v==="string"&&!/\{\{|\}\}|^(undefined|null|none)$/i.test(v.trim())?v.trim():"";}
  function id(v){return /^\d{1,30}$/.test(clean(v))?clean(v):"";}
  function legacyId(v){return /^\d{8,30}$/.test(clean(v))?clean(v):"";}
  attributionKeys.forEach(function(k){incoming[k]=clean(incoming[k]);if(!incoming[k])delete incoming[k];});
  var sourceAliases={fb:"facebook",facebook:"facebook",ig:"instagram",instagram:"instagram"};
  if(incoming.utm_source&&Object.prototype.hasOwnProperty.call(sourceAliases,incoming.utm_source.toLowerCase()))incoming.utm_source=sourceAliases[incoming.utm_source.toLowerCase()];
  if(/^(facebook|instagram)$/.test(incoming.utm_source||"")&&/^(paid|paid_social)$/i.test(incoming.utm_medium||""))incoming.utm_medium="paid_social";
  var oldSrc=legacyId(incoming.src),oldSck=legacyId(incoming.sck),pair=oldSrc&&oldSck&&oldSrc!==oldSck;
  incoming.campaign_id=id(incoming.campaign_id)||id(params.get("campaignId"))||legacyId(incoming.utm_campaign)||(pair?oldSrc:"");
  incoming.adset_id=id(incoming.adset_id)||id(params.get("adsetId"))||legacyId(incoming.utm_term);
  incoming.ad_id=id(incoming.ad_id)||id(params.get("adId"))||legacyId(incoming.utm_content)||(pair?oldSck:"");
  if(incoming.campaign_id===incoming.ad_id||incoming.campaign_id===incoming.adset_id)delete incoming.campaign_id;
  if(incoming.adset_id===incoming.ad_id)delete incoming.adset_id;
  ["campaign_id","adset_id","ad_id"].forEach(function(k){if(!incoming[k])delete incoming[k];});
  // A new ad click starts a fresh attribution session, rather than mixing campaigns.
  var previous=session&&session.attribution||{};
  var changed=!!(incoming.fbclid&&previous.fbclid&&incoming.fbclid!==previous.fbclid)||
    ["campaign_id","adset_id","ad_id","utm_campaign","utm_term","utm_content"].some(function(k){return incoming[k]&&previous[k]&&incoming[k]!==previous[k];});
  if(!session||!session.code||now-(session.created||0)>86400000||changed){
    var arr=new Uint8Array(16);crypto.getRandomValues(arr);
    session={code:Array.from(arr,function(x){return x.toString(16).padStart(2,"0");}).join(""),created:now};
  }
  session.attribution=Object.assign({},session.attribution||{},incoming);
  function cookie(name){
    var match=document.cookie.match(new RegExp("(?:^|;\\s*)"+name+"=([^;]*)"));
    try{return match?decodeURIComponent(match[1]):"";}catch{return "";}
  }
  var fbclid=session.attribution.fbclid||"";
  function compatibleFbc(value){return value&&(!fbclid||value.split(".").slice(3).join(".")===fbclid)?value:"";}
  var fbc=compatibleFbc(cookie("_fbc"))||compatibleFbc(session.fbc)||(fbclid?"fb.1."+now+"."+fbclid:"");
  session.fbc=fbc;
  try{sessionStorage.setItem(storageKey,JSON.stringify(session));}catch{}
  var utmNames=["utm_source","utm_medium","utm_campaign","utm_content","utm_term"];
  var tracked=session.attribution;
  // A genuine checkout-link click is recorded by TrackUp and sent to the
  // product's Meta Pixel as InitiateCheckout. Never use a global fbq("track")
  // because a sales page may have other Pixels installed.
  var pixelEventsEnabled=src.searchParams.get("pixel_events")!=="off";
  var configuredPixelId="";
  var pixelReady=false;
  var pendingCheckoutIC=[];
  var lastChoice=null;
  function newEventId(){
    return typeof crypto.randomUUID==="function"?crypto.randomUUID():Array.from(crypto.getRandomValues(new Uint8Array(16)),function(x){return x.toString(16).padStart(2,"0");}).join("");
  }
  function sendPixel(name,data,eventId){
    if(!pixelEventsEnabled||!configuredPixelId||typeof window.fbq!=="function")return false;
    try{window.fbq("trackSingle",configuredPixelId,name,data||{},{eventID:eventId});return true;}catch(e){return false;}
  }
  function fireInitiateCheckout(entry){
    if(!pixelEventsEnabled)return;
    if(!pixelReady||!sendPixel("InitiateCheckout",entry.data,entry.id)){
      if(pendingCheckoutIC.length<20)pendingCheckoutIC.push(entry);
    }
  }
  function recordPlanChoice(options){
    options=options&&typeof options==="object"?options:{};
    var target=typeof options.url==="string"?options.url:"";
    var time=Date.now();
    if(lastChoice&&time-lastChoice.time<400&&(!target||!lastChoice.target||target===lastChoice.target))return lastChoice.id;
    var entry={id:newEventId(),data:{content_ids:[product],content_type:"product",num_items:1}};
    var currency=String(options.currency||"").toUpperCase();
    if(options.value!==undefined&&options.value!==null&&options.value!==""&&Number.isFinite(Number(options.value))&&Number(options.value)>=0&&/^[A-Z]{3}$/.test(currency)){
      entry.data.value=Number(options.value);entry.data.currency=currency;
    }
    lastChoice={time:time,target:target,id:entry.id};
    report("checkout_click",entry.id);
    fireInitiateCheckout(entry);
    return entry.id;
  }
  // Legacy API: call only when a real checkout is initiated, not for price scroll or informational modal.
  window.trackupPlanChoice=window.trackupPlanChoice||{};
  window.trackupPlanChoice[product]=recordPlanChoice;
  function report(event,eventId){
    var body={event:event,event_id:eventId,visit_code:session.code,landing_url:location.origin+location.pathname,
      fbp:cookie("_fbp"),fbc:compatibleFbc(cookie("_fbc"))||fbc,fbclid:fbclid,
      utm_source:tracked.utm_source,utm_medium:tracked.utm_medium,utm_campaign:tracked.utm_campaign,
      utm_content:tracked.utm_content,utm_term:tracked.utm_term,
      campaign_id:tracked.campaign_id,adset_id:tracked.adset_id,ad_id:tracked.ad_id,utm_id:tracked.utm_id,src:tracked.src,sck:tracked.sck};
    var payload=JSON.stringify(body);
    // sendBeacon survives immediate navigation to the external checkout.
    // text/plain avoids the cross-origin JSON preflight on click.
    if(event==="checkout_click"&&typeof navigator.sendBeacon==="function"){
      try{
        if(navigator.sendBeacon(api,new Blob([payload],{type:"text/plain;charset=UTF-8"})))return;
      }catch(e){}
    }
    fetch(api,{method:"POST",headers:{"Content-Type":"text/plain;charset=UTF-8"},body:payload,keepalive:true,mode:"cors"}).catch(function(){});
  }
  // Use a tracking code supported by the checkout provider and expected in its webhook.
  function provider(url){
    var h=url.hostname.toLowerCase();
    if(h==="pay.cakto.com.br"||h.endsWith(".cakto.com.br"))return "cakto";
    if(h==="pay.hotmart.com"||h.endsWith(".hotmart.com"))return "hotmart";
    if(h==="checkout.wiven.com.br"||h.endsWith(".wiven.com.br"))return "wiven";
    if(h==="app.zuptos.com.br"&&/^\/checkout(?:\/|$)/.test(url.pathname))return "zuptos";
    if(h.indexOf("vega")!==-1||h==="checkout.evangelhokids.cloud"||h==="checkout.kitpro.store"||h.endsWith(".kitpro.store"))return "vega";
    return "";
  }
  function checkoutUrl(raw){
    var url;
    try{url=new URL(raw,location.href);}catch{return null;}
    if(!/^https?:$/.test(url.protocol))return null;
    var mode=provider(url);
    if(!mode)return null;
    var existingId=["click_id","src","sck","xcod"].map(function(k){return url.searchParams.get(k)||"";})
      .find(function(v){return /^trk_[a-z0-9_]{18,60}$/i.test(v)||/^tu_[a-f0-9]{24,64}$/i.test(v);});
    var value=existingId||"tu_"+session.code;
    if(mode==="hotmart"){
      if(!url.searchParams.has("xcod"))url.searchParams.set("xcod",value);
    }else if(mode==="cakto"){
      if(!url.searchParams.has("sck"))url.searchParams.set("sck",value);
    }else if(!url.searchParams.has("src")){
      url.searchParams.set("src",value);
    }
    if(!url.searchParams.has("trackup_id"))url.searchParams.set("trackup_id",value);
    utmNames.concat(["utm_id","placement"]).forEach(function(k){if(tracked[k]&&!url.searchParams.has(k))url.searchParams.set(k,tracked[k]);});
    ["campaign_id","adset_id","ad_id"].forEach(function(k){if(tracked[k]&&!url.searchParams.has(k))url.searchParams.set(k,tracked[k]);});
    if(fbclid&&!url.searchParams.has("fbclid"))url.searchParams.set("fbclid",fbclid);
    return url.toString();
  }
  function tagCheckout(anchor){
    if(!anchor||!anchor.href)return null;
    var tagged=checkoutUrl(anchor.href);
    if(!tagged){delete anchor.dataset.trackupCheckout;return null;}
    if(anchor.href!==tagged)anchor.href=tagged;
    anchor.dataset.trackupCheckout="1";
    return tagged;
  }
  // Explicit helper for a checkout opened by JavaScript; only recognized providers are tagged.
  window.trackupCheckoutUrl=window.trackupCheckoutUrl||{};
  window.trackupCheckoutUrl[product]=function(raw){return checkoutUrl(raw)||raw;};
  function scan(){
    Array.prototype.forEach.call(document.querySelectorAll('a[href]'),tagCheckout);
  }
  scan();
  document.addEventListener("click",function(e){
    var a=e.target&&e.target.closest&&e.target.closest("a[href]");
    if(!a)return;
    var tagged=tagCheckout(a);
    if(tagged&&!a.hasAttribute("data-trackup-managed")&&!e.defaultPrevented&&e.button===0){
      recordPlanChoice({url:tagged,value:a.dataset.trackupValue,currency:a.dataset.trackupCurrency});
    }
  },true);
  if("MutationObserver"in window){
    var observer=new MutationObserver(function(){scan();});
    observer.observe(document.documentElement,{childList:true,subtree:true,attributes:true,attributeFilter:["href"]});
  }
  var pageEventId=newEventId();
  report("page_view",pageEventId);
  // Associate the product with its configured Meta Pixel, then flush any IC
  // click that happened before the asynchronous Pixel configuration loaded.
  // No Facebook Purchase is sent by this browser-side checkout click.
  function initializePixel(id){
    if(!/^\d{8,30}$/.test(String(id)))return;
    if(pixelReady&&configuredPixelId===String(id))return;
    configuredPixelId=String(id);
    var hasFbq=typeof window.fbq==="function";
    if(!hasFbq){
      !function(f,b,e,v,n,t,s){
        if(f.fbq)return;
        n=f.fbq=function(){n.callMethod?n.callMethod.apply(n,arguments):n.queue.push(arguments);};
        if(!f._fbq)f._fbq=n;n.push=n;n.loaded=!0;n.version="2.0";n.queue=[];
        t=b.createElement(e);t.async=!0;t.src=v;s=b.getElementsByTagName(e)[0];s.parentNode.insertBefore(t,s);
      }(window,document,"script","https://connect.facebook.net/en_US/fbevents.js");
    }
    var initialized=window.__trackupPixelIds||(window.__trackupPixelIds={});
    var exists=initialized[id]===true;
    try{
      if(typeof window.fbq.getState==="function"){
        var state=window.fbq.getState();
        exists=exists||!!(state&&Array.isArray(state.pixels)&&state.pixels.some(function(p){return String(p.id)===String(id);}));
      }
    }catch(e){}
    if(!exists){
      initialized[id]=true;
      window.fbq("init",id);
    }
    sendPixel("PageView",{},pageEventId);
    sendPixel("ViewContent",{content_ids:[product],content_type:"product"},newEventId());
    pixelReady=true;
    // Drain a snapshot: a throwing fbq must not cause an infinite loop.
    var queued=pendingCheckoutIC.splice(0);
    queued.forEach(fireInitiateCheckout);
  }
  // Only the server-side enabled pixel configuration is authoritative.
  // A URL parameter must not override a disabled or different product pixel.
  fetch(api,{method:"GET"}).then(function(r){return r.ok?r.json():null;}).then(function(cfg){
    if(!cfg||!cfg.pixel_id||!/^\d{8,30}$/.test(cfg.pixel_id))return;
    if(pixelEventsEnabled&&!pixelReady)initializePixel(String(cfg.pixel_id));
    setTimeout(function(){report("page_view",pageEventId);},1800);
  }).catch(function(){});
})();