/** Referência usada antes da implantação do histórico ARQ. Não é uma cotação oficial. */
export const LEGACY_USD_BRL_RATE = 6.20;

export type DailyFxRate = {
  rate_date: string;
  usd_brl: number;
  captured_at: string;
  source: "dolarhoy_arq";
};

export type FxPeriod = {
  rate: number;
  days: number;
  capturedDays: number;
  carriedDays: number;
  legacyDays: number;
  lastQuoteDate: string | null;
};

const DAY = 86_400_000;
function dateNumber(date: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return NaN;
  const value = Date.parse(date + "T00:00:00Z");
  return Number.isFinite(value) && new Date(value).toISOString().slice(0,10) === date ? value / DAY : NaN;
}
export function fxDate(time = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {timeZone:"America/Manaus",year:"numeric",month:"2-digit",day:"2-digit"}).formatToParts(time);
  const get = (type: string) => parts.find(p => p.type === type)?.value ?? "";
  return get("year") + "-" + get("month") + "-" + get("day");
}
export function normalizeFxRates(value: unknown): DailyFxRate[] {
  if (!Array.isArray(value)) return [];
  const byDate = new Map<string,DailyFxRate>();
  for (const item of value) {
    if (!item || typeof item !== "object" || item.source !== "dolarhoy_arq") continue;
    const rate = Number(item.usd_brl);
    if (typeof item.rate_date !== "string" || !Number.isFinite(dateNumber(item.rate_date)) ||
        typeof item.captured_at !== "string" || !Number.isFinite(Date.parse(item.captured_at)) ||
        !Number.isFinite(rate) || rate < 1 || rate > 20) continue;
    byDate.set(item.rate_date,{rate_date:item.rate_date,usd_brl:rate,captured_at:item.captured_at,source:"dolarhoy_arq"});
  }
  return Array.from(byDate.values()).sort((a,b)=>a.rate_date.localeCompare(b.rate_date));
}

/** For one day, select its fixed rate or the last earlier quote. For a range,
 * compute the calendar-day average, an estimate when Meta only supplies total spend.
 * Never use a future quote to fill an earlier date. Days before the first quote retain
 * the old manual reference. */
export function periodFx(rates: DailyFxRate[], since: string, until: string): FxPeriod {
  const start = dateNumber(since), end = dateNumber(until);
  if (!Number.isFinite(start) || !Number.isFinite(end) || end < start)
    return {rate:LEGACY_USD_BRL_RATE,days:0,capturedDays:0,carriedDays:0,legacyDays:0,lastQuoteDate:null};
  const available = normalizeFxRates(rates).filter(r=>dateNumber(r.rate_date)<=end);
  const days = end - start + 1;
  let total = 0, legacyDays = 0, capturedDays = 0, carriedDays = 0;
  let cursor = start, rate = LEGACY_USD_BRL_RATE, lastQuoteDate:string|null = null;
  const add = (count:number) => {
    if(count<=0)return;
    total += rate * count;
    if(lastQuoteDate===null)legacyDays += count; else carriedDays += count;
  };
  for (const quote of available) {
    const day = dateNumber(quote.rate_date);
    if(day<start) {rate=quote.usd_brl;lastQuoteDate=quote.rate_date;continue;}
    add(day-cursor);
    rate=quote.usd_brl;
    lastQuoteDate=quote.rate_date;
    total+=rate;capturedDays++;
    cursor=day+1;
  }
  add(end-cursor+1);
  return {rate:total/days,days,capturedDays,carriedDays,legacyDays,lastQuoteDate};
}

/** Converte apenas contas em USD para BRL; demais moedas mantêm sua unidade. */
export function formatCurrencyInBRL(value: number, currency = "BRL", usdRate = LEGACY_USD_BRL_RATE): string {
  const isUSD = currency.toUpperCase() === "USD";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: isUSD ? "BRL" : currency,
    maximumFractionDigits: 2,
  }).format(isUSD ? value * usdRate : value);
}
