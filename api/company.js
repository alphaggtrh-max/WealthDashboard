// Compact company profile and key fundamentals via EODHD Fundamentals API.
const TOKEN=process.env.EODHD_API_TOKEN||process.env.EODHistoricalData;
function send(res,status,body){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","s-maxage=3600, stale-while-revalidate=7200");res.end(JSON.stringify(body));}
const pick=(o,keys)=>{const out={};for(const k of keys)if(o&&o[k]!==undefined&&o[k]!==null&&o[k]!=="")out[k]=o[k];return out};
async function providerError(response){
 const body=(await response.text()).trim().slice(0,500);
 if(response.status===404)return "EODHD could not find company fundamentals for this ticker (HTTP 404). Check the exchange-qualified symbol; examples: AAPL.US, SAP.XETRA. Provider response: "+(body||"Ticker not found");
 return "EODHD HTTP "+response.status+(body?": "+body:"");
}
module.exports=async(req,res)=>{
 if(!TOKEN)return send(res,503,{error:"Company intelligence requires EODHD_API_TOKEN in Vercel."});
 const symbol=String(req.query.symbol||"").trim().toUpperCase();
 if(!/^[A-Z0-9.^_-]{1,24}(\\.[A-Z0-9]{1,8})?$/.test(symbol))return send(res,400,{error:"Invalid symbol."});
 try{
  const url="https://eodhd.com/api/fundamentals/"+encodeURIComponent(symbol)+"?api_token="+encodeURIComponent(TOKEN)+"&fmt=json";
  const r=await fetch(url);if(!r.ok)throw new Error(await providerError(r));
  const d=await r.json();if(!d||!d.General)throw new Error("No company fundamentals found. Check the symbol and provider coverage.");
  const g=d.General||{},h=d.Highlights||{},v=d.Valuation||{},s=d.SharesStats||{},a=d.AnalystRatings||{},t=d.Technicals||{};
  return send(res,200,{symbol,source:"EODHD",updatedAt:new Date().toISOString(),
   general:pick(g,["Code","Name","Exchange","CurrencyCode","CountryName","Sector","Industry","Description","Website","IPODate","FullTimeEmployees","FiscalYearEnd"]),
   highlights:pick(h,["MarketCapitalization","MarketCapitalizationMln","EBITDA","PERatio","PEGRatio","WallStreetTargetPrice","BookValue","DividendYield","EarningsShare","RevenueTTM","GrossProfitTTM","DilutedEpsTTM","ProfitMargin","OperatingMarginTTM","ReturnOnAssetsTTM","ReturnOnEquityTTM"]),
   valuation:pick(v,["TrailingPE","ForwardPE","PriceSalesTTM","PriceBookMRQ","EnterpriseValue","EnterpriseValueRevenue","EnterpriseValueEbitda"]),
   shares:pick(s,["SharesOutstanding","SharesFloat","PercentInsiders","PercentInstitutions","SharesShort","ShortRatio"]),
   analystRatings:pick(a,["Rating","TargetPrice","StrongBuy","Buy","Hold","Sell","StrongSell"]),
   technicals:pick(t,["Beta","52WeekHigh","52WeekLow","50DayMA","200DayMA"])
  });
 }catch(e){return send(res,502,{error:e.message||"Company data unavailable."});}
};