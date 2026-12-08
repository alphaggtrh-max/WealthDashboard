// Company profile and metrics: Finnhub primary, EODHD shared-quota fallback.
const EODHD = process.env.EODHD_API_TOKEN || process.env.EODHistoricalData;
const FINNHUB = process.env.FINNHUB_API_KEY;
function send(res, status, body) { res.statusCode = status; res.setHeader("Content-Type", "application/json; charset=utf-8"); res.setHeader("Cache-Control", "s-maxage=3600, stale-while-revalidate=7200"); res.end(JSON.stringify(body)); }
const pick = (o, keys) => { const out = {}; for (const k of keys) if (o && o[k] !== undefined && o[k] !== null && o[k] !== "") out[k] = o[k]; return out; };
async function checkedJson(url, provider) { const r = await fetch(url, { headers: { "User-Agent": "WealthDashboard/2.1" } }); if (!r.ok) { const body = (await r.text()).trim().replace(/\s+/g, " ").slice(0, 180); throw new Error(provider + " HTTP " + r.status + (body ? ": " + body : "")); } return r.json(); }
async function eodhd(symbol) {
 const eodSymbol = symbol.includes(".") ? symbol : symbol + ".US";
 const d = await checkedJson("https://eodhd.com/api/fundamentals/" + encodeURIComponent(eodSymbol) + "?api_token=" + encodeURIComponent(EODHD) + "&fmt=json", "EODHD");
 if (!d?.General) throw new Error("No EODHD company fundamentals");
 const g=d.General||{},h=d.Highlights||{},v=d.Valuation||{},s=d.SharesStats||{},a=d.AnalystRatings||{},t=d.Technicals||{};
 return {symbol,source:"EODHD",general:pick(g,["Code","Name","Exchange","CurrencyCode","CountryName","Sector","Industry","Description","Website","IPODate","FullTimeEmployees","FiscalYearEnd"]),highlights:pick(h,["MarketCapitalization","MarketCapitalizationMln","EBITDA","PERatio","PEGRatio","WallStreetTargetPrice","BookValue","DividendYield","EarningsShare","RevenueTTM","GrossProfitTTM","DilutedEpsTTM","ProfitMargin","OperatingMarginTTM","ReturnOnAssetsTTM","ReturnOnEquityTTM"]),valuation:pick(v,["TrailingPE","ForwardPE","PriceSalesTTM","PriceBookMRQ","EnterpriseValue","EnterpriseValueRevenue","EnterpriseValueEbitda"]),shares:pick(s,["SharesOutstanding","SharesFloat","PercentInsiders","PercentInstitutions","SharesShort","ShortRatio"]),analystRatings:pick(a,["Rating","TargetPrice","StrongBuy","Buy","Hold","Sell","StrongSell"]),technicals:pick(t,["Beta","52WeekHigh","52WeekLow","50DayMA","200DayMA"])};
}
async function finnhub(symbol) {
 const ticker=symbol.endsWith(".US")?symbol.slice(0,-3):symbol;
 if(symbol.includes(".")&&!symbol.endsWith(".US")) throw new Error("Finnhub fundamentals currently support US tickers only.");
 const [p,m]=await Promise.all([
  checkedJson("https://finnhub.io/api/v1/stock/profile2?symbol="+encodeURIComponent(ticker)+"&token="+encodeURIComponent(FINNHUB),"Finnhub profile"),
  checkedJson("https://finnhub.io/api/v1/stock/metric?symbol="+encodeURIComponent(ticker)+"&metric=all&token="+encodeURIComponent(FINNHUB),"Finnhub metrics")
 ]);
 const x=m.metric||{};
 if(!p.name&&!p.ticker)throw new Error("Finnhub returned no company profile");
 return {symbol,source:"Finnhub",general:pick({Code:p.ticker,Name:p.name,Exchange:p.exchange,CurrencyCode:p.currency,Sector:p.finnhubIndustry,Website:p.weburl,IPODate:p.ipo,CountryName:p.country,Description:p.name},["Code","Name","Exchange","CurrencyCode","CountryName","Sector","Description","Website","IPODate"]),highlights:pick({MarketCapitalization:p.marketCapitalization,PERatio:x.peTTM,ForwardPE:x.peForwardAnnual,DividendYield:x.dividendYieldIndicatedAnnual,"52WeekHigh":x["52WeekHigh"],"52WeekLow":x["52WeekLow"],Beta:x.beta,RevenueTTM:x.revenuePerShareTTM},["MarketCapitalization","PERatio","ForwardPE","DividendYield","52WeekHigh","52WeekLow","Beta","RevenueTTM"]),valuation:{},shares:{},analystRatings:{},technicals:pick(x,["52WeekHigh","52WeekLow","50DayMA","200DayMA","beta"])};
}
module.exports=async(req,res)=>{
 const symbol=String(req.query.symbol||"").trim().toUpperCase();
 if(!/^[A-Z0-9.^_-]{1,24}(\.[A-Z0-9]{1,8})?$/.test(symbol))return send(res,400,{error:"Invalid symbol."});
 const errors=[];
 if(FINNHUB){try{return send(res,200,{...(await finnhub(symbol)),updatedAt:new Date().toISOString()});}catch(e){errors.push(e.message);}}
 if(EODHD){const budget=await require("../lib/eodhd-quota")(10);if(budget.allowed){try{return send(res,200,{...(await eodhd(symbol)),updatedAt:new Date().toISOString(),fallback:Boolean(FINNHUB),quotaRemaining:budget.remaining,quotaStorage:budget.storage});}catch(e){errors.push(e.message);}}else errors.push("EODHD fallback skipped: "+budget.reason);}
 if(!FINNHUB&&!EODHD)errors.push("Set FINNHUB_API_KEY and/or EODHD_API_TOKEN in Vercel.");
 return send(res,FINNHUB||EODHD?502:503,{error:"Company data unavailable. "+errors.join(" | ")});
};
