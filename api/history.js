// Historical EOD prices via EODHD. Provider coverage and plan determine availability.
const TOKEN = process.env.EODHD_API_TOKEN || process.env.EODHistoricalData;
function send(res,status,body){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","s-maxage=900, stale-while-revalidate=1800");res.end(JSON.stringify(body));}
async function providerError(response){
  const body=(await response.text()).trim().slice(0,500);
  if(response.status===404)return "EODHD could not find this ticker (HTTP 404). Check the exchange suffix; examples: AAPL.US, SAP.XETRA. Provider response: "+(body||"Ticker not found");
  return "EODHD HTTP "+response.status+(body?": "+body:"");
}
module.exports=async(req,res)=>{
  if(!TOKEN)return send(res,503,{error:"Historical charts require EODHD_API_TOKEN in the Vercel environment."});
  const symbol=String(req.query.symbol||"").trim().toUpperCase();
  if(!/^[A-Z0-9.^_-]{1,24}(\.[A-Z0-9]{1,8})?$/.test(symbol))return send(res,400,{error:"Invalid symbol."});
  const range=String(req.query.range||"1y");
  const days={"1w":7,"1m":31,"3m":93,"6m":186,"1y":366,"2y":731,"5y":1827};
  if(!days[range])return send(res,400,{error:"Unsupported range."});
  const end=new Date(),start=new Date(Date.now()-days[range]*86400000);
  const from=start.toISOString().slice(0,10),to=end.toISOString().slice(0,10);
  try{
    const url="https://eodhd.com/api/eod/"+encodeURIComponent(symbol)+"?api_token="+encodeURIComponent(TOKEN)+"&fmt=json&period=d&from="+from+"&to="+to;
    const r=await fetch(url);
    if(!r.ok)throw new Error(await providerError(r));
    const raw=await r.json();if(!Array.isArray(raw))throw new Error(raw.message||"Unexpected EODHD historical-data response.");
    const data=raw.map(x=>({date:x.date,close:Number(x.adjusted_close??x.close),volume:Number(x.volume||0)})).filter(x=>x.date&&Number.isFinite(x.close));
    if(!data.length)throw new Error("EODHD returned no historical prices for "+symbol+". Check the ticker and exchange coverage.");
    return send(res,200,{symbol,range,data,source:"EODHD",updatedAt:new Date().toISOString()});
  }catch(e){return send(res,502,{error:e.message||"Historical data unavailable."});}
};