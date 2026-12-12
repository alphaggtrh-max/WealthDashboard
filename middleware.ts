import { NextRequest, NextResponse } from "next/server";
const COOKIE="wealth_access";
const MAX_AGE=7*24*60*60;
function decode(value:string){try{const normalized=value.replace(/-/g,"+").replace(/_/g,"/");return Uint8Array.from(atob(normalized+"=".repeat((4-normalized.length%4)%4)),c=>c.charCodeAt(0))}catch{return new Uint8Array()}}
async function validToken(token:string,secret:string){
 const [issued,signature,...rest]=token.split(".");
 if(!issued||!signature||rest.length)return false;
 const timestamp=Number(issued);
 if(!Number.isFinite(timestamp)||Date.now()/1000-timestamp>MAX_AGE||timestamp>Date.now()/1000+60)return false;
 const key=await crypto.subtle.importKey("raw",new TextEncoder().encode(secret),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
 return crypto.subtle.verify("HMAC",key,decode(signature),new TextEncoder().encode(issued));
}
export async function middleware(request:NextRequest){
 const {pathname}=request.nextUrl;
 if(pathname==="/login"||pathname==="/api/auth/login"||pathname==="/api/auth/logout"||pathname==="/api/wkrx"||pathname==="/api/cfd-trades"||pathname==="/api/special-income"||pathname==="/api/history-refresh"||pathname.startsWith("/_next/")||pathname==="/favicon.ico"||pathname==="/robots.txt")return NextResponse.next();
 const secret=process.env.SITE_AUTH_SECRET;
 const password=process.env.SITE_PASSWORD;
 if(!secret||!password){const url=request.nextUrl.clone();url.pathname="/login";url.searchParams.set("setup","1");return NextResponse.redirect(url)}
 const token=request.cookies.get(COOKIE)?.value||"";
 if(await validToken(token,secret))return NextResponse.next();
 const url=request.nextUrl.clone();url.pathname="/login";url.searchParams.set("next",pathname+request.nextUrl.search);
 return NextResponse.redirect(url);
}
export const config={matcher:["/((?!_next/static|_next/image).*)"]};
