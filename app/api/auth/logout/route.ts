import { NextResponse } from "next/server";
export async function POST(){
 const response=NextResponse.json({ok:true});
 const options={httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax" as const,path:"/",maxAge:0};
 response.cookies.set("wealth_access","",options);
 response.cookies.set("tradinggh_session","",options);
 return response;
}
