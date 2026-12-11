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

test("Wiven checkoutUrl recognizes click_id and keeps UTMs and campaign IDs", () => {
  const id = "trk_mj3abcd1_0123456789abcdef";
  const result = originTracking("wiven", { checkoutUrl: "https://checkout.wiven.com.br/checkout/test?click_id=" + id + "&utm_campaign=launch&campaign_id=123" });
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

test("CAPI enriches real customer fields and blocks website events missing required metadata", () => {
  assert.match(edge, /\[\["first_name","fn"\]/);
  assert.match(edge, /\[\["last_name","ln"\]/);
  assert.match(edge, /event_name:"Purchase"/);
  assert.match(edge, /!userData\.client_user_agent\|\|!event\.event_source_url/);
});

test("Wiven is recognized in the browser script and app-managed InitiateCheckout is not duplicated", () => {
  const site = readFileSync(new URL("../../../public/trackup-site.js", import.meta.url), "utf8");
  assert.match(site, /checkout\.wiven\.com\.br/);
  assert.match(site, /data-trackup-managed/);
  assert.match(site, /event\.button===0/);
});

test("the public tracker sends the expected browser funnel events, never Purchase", () => {
  const site = readFileSync(new URL("../../../public/trackup-site.js", import.meta.url), "utf8");
  assert.match(site, /sendPixel\("PageView"/);
  assert.match(site, /sendPixel\("ViewContent"/);
  assert.match(site, /sendPixel\("InitiateCheckout"/);
  assert.doesNotMatch(site, /sendPixel\("Purchase"/);
});
