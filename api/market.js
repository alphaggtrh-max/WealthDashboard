// Vercel serverless market-data gateway. Finnhub primary; EODHD quota-limited fallback.
const reserveEodhdCall = require("../lib/eodhd-quota");
// Never synthesize prices.
const EODHD = process.env.EODHD_API_TOKEN || process.env.EODHistoricalData;
const FINNHUB = process.env.FINNHUB_API_KEY;
const FRED_SERIES = ["DFF", "DGS10", "DGS2", "CPIAUCSL", "UNRATE", "GDP"];

function json(res, status, body) {
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "s-maxage=30, stale-while-revalidate=60");
  res.end(JSON.stringify(body));
}
async function getJson(url) {
  const r = await fetch(url, { headers: { "User-Agent": "PersonalBloomberg/1.0" } });
  if (!r.ok) throw new Error("Provider returned HTTP " + r.status);
  return r.json();
}
async function quote(symbol) {
  const clean=String(symbol||"").trim().toUpperCase();
  if(!/^[A-Z0-9.^_-]{1,24}(\.[A-Z0-9]{1,8})?$/.test(clean))throw new Error("Invalid symbol");
  // Finnhub first: routine dashboard refreshes do not consume EODHD's limited daily quota.
  if(FINNHUB){
    try{
      const ticker=clean.endsWith(".US")?clean.slice(0,-3):clean;
      if(!clean.includes(".")||clean.endsWith(".US")){
        const d=await getJson("https://finnhub.io/api/v1/quote?symbol="+encodeURIComponent(ticker)+"&token="+encodeURIComponent(FINNHUB));
        if(Number(d.c)>0)return {symbol:clean,name:clean,price:Number(d.c),change:Number(d.d||0),changePercent:Number(d.dp||0),volume:null,timestamp:d.t?new Date(d.t*1000).toISOString():new Date().toISOString(),source:"Finnhub"};
      }
    }catch(_){}
  }
  if(EODHD){
    const budget=await reserveEodhdCall();
    if(budget.allowed){
      const d=await getJson("https://eodhd.com/api/real-time/"+encodeURIComponent(clean)+"?api_token="+encodeURIComponent(EODHD)+"&fmt=json");
      const q=Array.isArray(d)?d[0]:d;
      if(q&&Number.isFinite(Number(q.close??q.price)))return {symbol:clean,name:q.name||clean,price:Number(q.close??q.price),change:Number(q.change||0),changePercent:Number(q.change_p||q.change_percent||0),volume:Number(q.volume||0),currency:q.currency||"USD",timestamp:q.timestamp?new Date(Number(q.timestamp)*1000).toISOString():new Date().toISOString(),source:"EODHD",quotaRemaining:budget.remaining};
    }
  }
  throw new Error("No quote for "+clean+". Finnhub is the primary provider; EODHD fallback requires remaining daily quota and shared KV quota storage.");
}
