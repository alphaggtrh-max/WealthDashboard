// Equity discovery and company-specific news. Credentials remain server-side.
const FINNHUB=process.env.FINNHUB_API_KEY;
const EODHD=process.env.EODHD_API_TOKEN||process.env.EODHistoricalData;
function send(res,status,data){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","s-maxage=180, stale-while-revalidate=300");res.end(JSON.stringify(data));}
async function json(url){const r=await fetch(url,{headers:{"User-Agent":"WealthTerminal/2.0"}});if(!r.ok)throw Error("Provider HTTP "+r.status);return r.json();}
function clean(s){return String(s||"").replace(/<!\[CDATA\[|\]\]>/g,"").replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/\s+/g," ").trim();}
function tag(x,n){const m=x.match(new RegExp("<"+n+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+n+">","i"));return m?clean(m[1]):"";}
async function search(q){
 if(FINNHUB){const d=await json("https://finnhub.io/api/v1/search?q="+encodeURIComponent(q)+"&token="+encodeURIComponent(FINNHUB));return (d.result||[]).filter(x=>x.type==="Common Stock"||/stock/i.test(x.type||"")).slice(0,12).map(x=>({symbol:x.symbol,name:x.description||x.displaySymbol,exchange:x.primaryExchange||"",type:x.type||"Equity",source:"Finnhub"}));}
 if(EODHD){const d=await json("https://eodhd.com/api/search/"+encodeURIComponent(q)+"?api_token="+encodeURIComponent(EODHD)+"&fmt=json");return (Array.isArray(d)?d:[]).slice(0,12).map(x=>({symbol:x.Code+(x.Exchange?("."+x.Exchange):""),name:x.Name||x.Code,exchange:x.Exchange||"",type:x.Type||"Equity",source:"EODHD"}));}
 throw Error("Equity search requires FINNHUB_API_KEY or EODHD_API_TOKEN in Vercel.");
}
async function companyNews(symbol,name){
 const to=new Date(),from=new Date(Date.now()-30*86400000),iso=d=>d.toISOString().slice(0,10);
 if(FINNHUB){try{const d=await json("https://finnhub.io/api/v1/company-news?symbol="+encodeURIComponent(symbol.replace(/\.US$/,""))+"&from="+iso(from)+"&to="+iso(to)+"&token="+encodeURIComponent(FINNHUB));if(Array.isArray(d)&&d.length)return d.slice(0,30).map(x=>({title:x.headline,description:x.summary||"",link:x.url,publishedAt:x.datetime?new Date(x.datetime*1000).toISOString():"",source:x.source||"Finnhub"})).filter(x=>x.title&&x.link);}catch(e){if(!EODHD)throw e;}}
 const query=encodeURIComponent('"'+(name||symbol)+'" stock OR shares');
 const xml=await (await fetch("https://news.google.com/rss/search?q="+query+"&hl=en-US&gl=US&ceid=US:en",{headers:{"User-Agent":"Mozilla/5.0 WealthTerminal/2.0"}})).text();
 return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0,30).map(m=>{const b=m[1];const link=tag(b,"link");return {title:tag(b,"title"),description:tag(b,"description"),link,publishedAt:tag(b,"pubDate"),source:tag(b,"source")||"Google News"};}).filter(x=>x.title&&x.link.startsWith("http"));
}
module.exports=async(req,res)=>{
 const action=String(req.query.action||"search").toLowerCase();
 try{
  if(action==="search"){const q=String(req.query.q||"").trim();if(q.length<2)return send(res,200,{results:[]});const results=await search(q);return send(res,200,{results,provider:results[0]?.source||"—",updatedAt:new Date().toISOString()});}
  if(action==="news"){const symbol=String(req.query.symbol||"").trim().toUpperCase(),name=String(req.query.name||"").trim();if(!symbol)return send(res,400,{error:"A stock symbol is required."});const items=await companyNews(symbol,name);return send(res,200,{items,updatedAt:new Date().toISOString(),source:FINNHUB?"Finnhub / Google News":"Google News"});}
  return send(res,400,{error:"Use action=search or action=news."});
 }catch(e){return send(res,502,{error:e.message||"Market data request failed"});}
};
