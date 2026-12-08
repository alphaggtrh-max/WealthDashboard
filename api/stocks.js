// Equity discovery and company-specific news. Credentials remain server-side.
const FINNHUB = process.env.FINNHUB_API_KEY;
const EODHD = process.env.EODHD_API_TOKEN || process.env.EODHistoricalData;
function send(res,status,data){res.statusCode=status;res.setHeader("Content-Type","application/json; charset=utf-8");res.setHeader("Cache-Control","s-maxage=180, stale-while-revalidate=300");res.end(JSON.stringify(data));}
async function fetchText(url,provider){const r=await fetch(url,{headers:{"User-Agent":"WealthDashboard/2.1"}});const body=await r.text();if(!r.ok)throw Error(provider+" HTTP "+r.status+(body?" · "+body.replace(/\s+/g," ").slice(0,160):""));return body;}
async function fetchJson(url,provider){const body=await fetchText(url,provider);try{return JSON.parse(body)}catch{throw Error(provider+" returned invalid JSON")}}
function clean(s){return String(s||"").replace(/<!\[CDATA\[|\]\]>/g,"").replace(/<[^>]*>/g," ").replace(/&amp;/g,"&").replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&lt;/g,"<").replace(/&gt;/g,">").replace(/&#x([0-9a-f]+);/gi,(_,h)=>String.fromCodePoint(parseInt(h,16))).replace(/\s+/g," ").trim();}
function tag(x,n){const m=x.match(new RegExp("<"+n+"(?:\\s[^>]*)?>([\\s\\S]*?)</"+n+">","i"));return m?clean(m[1]):"";}
const aliases=[
 ["NVIDIA","NVDA.US","NVIDIA Corporation","NASDAQ"],["NVDIA","NVDA.US","NVIDIA Corporation","NASDAQ"],["NVDA","NVDA.US","NVIDIA Corporation","NASDAQ"],["NVIDIA CORPORATION","NVDA.US","NVIDIA Corporation","NASDAQ"],
 ["APPLE","AAPL.US","Apple Inc.","NASDAQ"],["APPLE INC","AAPL.US","Apple Inc.","NASDAQ"],
 ["GOOGLE","GOOGL.US","Alphabet Inc. Class A","NASDAQ"],["GOOGL","GOOGL.US","Alphabet Inc. Class A","NASDAQ"],["GOOG","GOOG.US","Alphabet Inc. Class C","NASDAQ"],["ALPHABET","GOOGL.US","Alphabet Inc. Class A","NASDAQ"],
 ["MICROSOFT","MSFT.US","Microsoft Corporation","NASDAQ"],["AMAZON","AMZN.US","Amazon.com, Inc.","NASDAQ"],
 ["META","META.US","Meta Platforms, Inc.","NASDAQ"],["FACEBOOK","META.US","Meta Platforms, Inc.","NASDAQ"],
 ["TESLA","TSLA.US","Tesla, Inc.","NASDAQ"],["BROADCOM","AVGO.US","Broadcom Inc.","NASDAQ"],
 ["AMD","AMD.US","Advanced Micro Devices, Inc.","NASDAQ"],["ASML","ASML.AS","ASML Holding N.V.","Euronext Amsterdam"],
 ["SAP","SAP.XETRA","SAP SE","XETRA"],["SERVICENOW","NOW.US","ServiceNow, Inc.","NYSE"],
 ["PALANTIR","PLTR.US","Palantir Technologies Inc.","NASDAQ"],["TAIWAN SEMICONDUCTOR","TSM.US","Taiwan Semiconductor Manufacturing Company","NYSE"]
];
function aliasResults(q){const n=q.trim().toUpperCase().replace(/\s+(INC\.?|CORP\.?|CORPORATION|PLC|AG)$/,"");return aliases.filter(a=>a[0].includes(n)||n.includes(a[0])).slice(0,8).map(a=>({symbol:a[1],name:a[2],exchange:a[3],type:"Common Stock",source:"Company directory"}));}
async function search(q){
 const errors=[],all=[];
 if(FINNHUB){try{const d=await fetchJson("https://finnhub.io/api/v1/search?q="+encodeURIComponent(q)+"&token="+encodeURIComponent(FINNHUB),"Finnhub search");all.push(...(d.result||[]).filter(x=>x.type==="Common Stock"||/stock/i.test(x.type||"")).slice(0,12).map(x=>({symbol:x.symbol,name:x.description||x.displaySymbol,exchange:x.primaryExchange||"",type:x.type||"Equity",source:"Finnhub"})));}catch(e){errors.push(e.message);}}
 if(!all.length&&EODHD){try{const budget=await require("../lib/eodhd-quota")(1);if(!budget.allowed)throw Error("EODHD search skipped: "+budget.reason);const d=await fetchJson("https://eodhd.com/api/search/"+encodeURIComponent(q)+"?api_token="+encodeURIComponent(EODHD)+"&fmt=json","EODHD search");all.push(...(Array.isArray(d)?d:[]).slice(0,12).map(x=>({symbol:x.Code+(x.Exchange?"."+x.Exchange:""),name:x.Name||x.Code,exchange:x.Exchange||"",type:x.Type||"Equity",source:"EODHD"})));}catch(e){errors.push(e.message);}}
 if(!all.length)all.push(...aliasResults(q));
 if(!all.length&&errors.length)throw Error(errors.join(" | "));
 return all.filter((x,i,a)=>x.symbol&&a.findIndex(y=>y.symbol===x.symbol)===i).slice(0,12);
}
async function googleNews(symbol,name){
 const q=encodeURIComponent('"'+(name||symbol)+'" stock OR shares');
 const xml=await fetchText("https://news.google.com/rss/search?q="+q+"&hl=en-US&gl=US&ceid=US:en","Google News");
 return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)].slice(0,30).map(m=>{const b=m[1],link=tag(b,"link");return {title:tag(b,"title"),description:tag(b,"description"),link,publishedAt:tag(b,"pubDate"),source:tag(b,"source")||"Google News"};}).filter(x=>x.title&&x.link.startsWith("http"));
}
async function companyNews(symbol,name){
 const errors=[];
 if(FINNHUB){try{const to=new Date(),from=new Date(Date.now()-30*86400000),iso=d=>d.toISOString().slice(0,10);const d=await fetchJson("https://finnhub.io/api/v1/company-news?symbol="+encodeURIComponent(symbol.replace(/\.US$/,""))+"&from="+iso(from)+"&to="+iso(to)+"&token="+encodeURIComponent(FINNHUB),"Finnhub company news");if(Array.isArray(d)&&d.length)return d.slice(0,30).map(x=>({title:x.headline,description:x.summary||"",link:x.url,publishedAt:x.datetime?new Date(x.datetime*1000).toISOString():"",source:x.source||"Finnhub"})).filter(x=>x.title&&x.link);}catch(e){errors.push(e.message);}}
 try{return await googleNews(symbol,name)}catch(e){errors.push(e.message)}
 if(errors.length)throw Error(errors.join(" | "));
 return [];
}
module.exports=async(req,res)=>{
 const action=String(req.query.action||"search").toLowerCase();
 try{
  if(action==="search"){const q=String(req.query.q||"").trim();if(q.length<2)return send(res,200,{results:[]});const results=await search(q);return send(res,200,{results,provider:results[0]?.source||"—",updatedAt:new Date().toISOString()});}
  if(action==="news"){const symbol=String(req.query.symbol||"").trim().toUpperCase(),name=String(req.query.name||"").trim();if(!symbol)return send(res,400,{error:"A stock symbol is required."});const items=await companyNews(symbol,name);return send(res,200,{items,updatedAt:new Date().toISOString(),source:items[0]?.source||"Google News"});}
  return send(res,400,{error:"Use action=search or action=news."});
 }catch(e){return send(res,502,{error:e.message||"Market data request failed"});}
};
