import {describe,expect,it} from "vitest";
import {fxDate,formatCurrencyInBRL,normalizeFxRates,periodFx,LEGACY_USD_BRL_RATE} from "./currency";

const sample=(day:string,rate:number)=>({rate_date:day,usd_brl:rate,captured_at:day+"T15:00:00Z",source:"dolarhoy_arq" as const});
describe("ARQ daily exchange rates",()=>{
  const historical=[sample("2026-12-22",5.71),sample("2026-12-24",5.80)];
  it("uses the captured date and never uses a future quote",()=>{
    expect(periodFx(historical,"2026-12-22","2026-12-22").rate).toBe(5.71);
    expect(periodFx(historical,"2026-12-21","2026-12-21").rate).toBe(LEGACY_USD_BRL_RATE);
    expect(periodFx(historical,"2026-12-23","2026-12-23")).toMatchObject({rate:5.71,carriedDays:1,lastQuoteDate:"2026-12-22"});
  });
  it("discloses missing dates and uses the period average",()=>{
    const p=periodFx(historical,"2026-12-21","2026-12-24");
    expect(p).toMatchObject({days:4,capturedDays:2,carriedDays:1,legacyDays:1});
    expect(p.rate).toBeCloseTo((6.2+5.71+5.71+5.8)/4);
  });
  it("only converts USD",()=>{
    expect(formatCurrencyInBRL(100,"USD",5.71).replace(/\s/g," ")).toBe("R$ 571,00");
    expect(formatCurrencyInBRL(100,"BRL",5.71).replace(/\s/g," ")).toBe("R$ 100,00");
    expect(formatCurrencyInBRL(100,"EUR",5.71)).toBe(formatCurrencyInBRL(100,"EUR",6.2));
  });
  it("validates data and fixes the cutoff to Manaus",()=>{
    expect(normalizeFxRates([...historical,sample("2026-12-33",5.5),sample("2026-12-23",0)])).toEqual(historical);
    expect(fxDate(new Date("2026-12-22T03:59:00Z"))).toBe("2026-12-21");
    expect(fxDate(new Date("2026-12-22T04:00:00Z"))).toBe("2026-12-22");
  });
});
