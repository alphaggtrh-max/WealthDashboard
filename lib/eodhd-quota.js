// Shared, atomic daily EODHD request budget. Requires a Vercel KV / Upstash Redis REST connection.
const LIMIT=20;
module.exports=async function reserveEodhdCall(){
 const base=process.env.KV_REST_API_URL||process.env.UPSTASH_REDIS_REST_URL;
 const token=process.env.KV_REST_API_TOKEN||process.env.UPSTASH_REDIS_REST_TOKEN;
 // Fail closed: never spend EODHD quota if a shared counter is not configured.
 if(!base||!token)return {allowed:false,reason:"Shared daily quota storage is not configured"};
 const day=new Date().toISOString().slice(0,10),key="wealthdashboard:eodhd:requests:"+day;
 const response=await fetch(base.replace(/\/$/,"")+"/pipeline",{method:"POST",headers:{Authorization:"Bearer "+token,"Content-Type":"application/json"},body:JSON.stringify([["INCR",key],["EXPIRE",key,172800]])});
 if(!response.ok)return {allowed:false,reason:"Daily quota counter unavailable"};
 const result=await response.json(),count=Number(result?.[0]?.result);
 if(!Number.isFinite(count))return {allowed:false,reason:"Daily quota counter returned an invalid response"};
 return {allowed:count<=LIMIT,count,limit:LIMIT,remaining:Math.max(0,LIMIT-count)};
};
