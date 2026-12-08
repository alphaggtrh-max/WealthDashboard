import { createHmac, timingSafeEqual } from "node:crypto";
import { NextRequest,NextResponse } from "next/server";
export const runtime="nodejs";
export async function POST(request:NextRequest){
 const password=process.env.SITE_PASSWORD,secret=process.env.SITE_AUTH_SECRET;
 if(!password||!secret)return NextResponse.json({error:"Password protection is not configured. Add SITE_PASSWORD and SITE_AUTH_SECRET in Vercel."},{status:503});
 let body:any;try{body=await request.json()}catch{return NextResponse.json({error:"Invalid request."},{status:400})}
 const submitted=typeof body.password==="string"?Buffer.from(body.password):Buffer.alloc(0);
 const expected=Buffer.from(password);
 if(submitted.length!==expected.length||!timingSafeEqual(submitted,expected))return NextResponse.json({error:"Incorrect password."},{status:401});
 const issued=Math.floor(Date.now()/1000).toString();
 const signature=createHmac("sha256",secret).update(issued).digest("base64url");
 const response=NextResponse.json({ok:true});
 response.cookies.set("wealth_access",issued+"."+signature,{httpOnly:true,secure:process.env.NODE_ENV==="production",sameSite:"lax",path:"/",maxAge:7*24*60*60});
 return response;
}
