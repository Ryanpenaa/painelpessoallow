import { useCallback, useEffect, useState } from "react";
import { normalizeFxRates, type DailyFxRate } from "../lib/currency";

// The publishable key gives read-only access to the public quotation table;
// all writes are server-side and protected by RLS.
const FX_URL = "https://ystxfmrhbqybdilmuzwc.supabase.co/rest/v1/trackup_fx_daily?select=rate_date,usd_brl,captured_at,source&order=rate_date.desc&limit=1000";
const FX_KEY = "sb_publishable_GAvjkE8dPmXTvDZmqNAYnw_akiILXaH";
const CACHE_KEY = "trackup.arq-fx.v1";

export function useArqRates() {
  const [rates,setRates] = useState<DailyFxRate[]>([]);
  const [status,setStatus] = useState<"loading"|"ready"|"offline">("loading");
  const [revision,setRevision] = useState(0);
  const refresh = useCallback(()=>setRevision(n=>n+1),[]);
  useEffect(()=>{
    try{setRates(normalizeFxRates(JSON.parse(localStorage.getItem(CACHE_KEY)||"[]")));}catch{}
  },[]);
  useEffect(()=>{
    let active = true;
    let controller:AbortController|undefined;
    let busy=false;
    const load = async () => {
      if(busy || !active)return;
      busy=true;
      controller=new AbortController();
      const timeout=window.setTimeout(()=>controller?.abort(),10000);
      try{
        const response=await fetch(FX_URL,{headers:{apikey:FX_KEY},signal:controller.signal,cache:"no-store"});
        if(!response.ok)throw new Error("Cotação indisponível");
        const data=await response.json();
        if(!Array.isArray(data))throw new Error("Resposta inválida");
        const next=normalizeFxRates(data);
        if(data.length!==next.length || !next.length)throw new Error("Nenhuma cotação válida");
        if(!active)return;
        setRates(next);
        try{localStorage.setItem(CACHE_KEY,JSON.stringify(next));}catch{}
        setStatus("ready");
      }catch{
        if(active)setStatus("offline");
      }finally{
        busy=false;
        window.clearTimeout(timeout);
      }
    };
    void load();
    const interval=window.setInterval(()=>{if(document.visibilityState==="visible")void load();},300000);
    const visible=()=>{if(document.visibilityState==="visible")void load();};
    document.addEventListener("visibilitychange",visible);
    return ()=>{active=false;controller?.abort();clearInterval(interval);document.removeEventListener("visibilitychange",visible);};
  },[revision]);
  return {rates,status,refresh};
}
