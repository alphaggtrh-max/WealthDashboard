import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { PrismaClient } from "@prisma/client";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
const prisma = new PrismaClient();
const BRAND_KEY = "wealthdashboard:workspace:identity";
const PASSWORD_KEY = "wealthdashboard:auth:password_hash";
const json = (body: unknown, status=200) => NextResponse.json(body,{status,headers:{"Cache-Control":"no-store, max-age=0"}});
async function ensureTable(){await prisma.$executeRawUnsafe('CREATE TABLE IF NOT EXISTS "AppPreference" ("key" TEXT PRIMARY KEY, "value" TEXT NOT NULL, "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP)');}
async function read(key:string){const rows=await prisma.$queryRawUnsafe<Array<{value:string}>>('SELECT "value" FROM "AppPreference" WHERE "key"=$1',key);return rows[0]?.value??null;}
async function write(key:string,value:string){await prisma.$executeRawUnsafe('INSERT INTO "AppPreference" ("key","value","updatedAt") VALUES ($1,$2,NOW()) ON CONFLICT ("key") DO UPDATE SET "value"=EXCLUDED."value","updatedAt"=NOW()',key,value);}
function hashPassword(password:string){const salt=randomBytes(16).toString("hex");return salt+":"+scryptSync(password,salt,64).toString("hex");}
function verifyPassword(password:string,stored:string){try{const [salt,hex]=stored.split(":");const actual=scryptSync(password,salt,64);const expected=Buffer.from(hex,"hex");return expected.length===actual.length&&timingSafeEqual(actual,expected)}catch{return false}}
export async function GET(){
 try{await ensureTable();const raw=await read(BRAND_KEY);const value=raw?JSON.parse(raw):{};return json({appName:value.appName||"WEALTH TERMINAL",appLogo:value.appLogo||null,appLogos:value.appLogos||{},activeAppLogoId:value.activeAppLogoId||null,avatarUrl:value.avatarUrl||null,username:value.username||"My account",passwordConfigured:!!(await read(PASSWORD_KEY))||!!process.env.SITE_PASSWORD});}
 catch{return json({error:"Workspace settings could not be loaded."},500)}
}
export async function POST(request:NextRequest){
 try{
  await ensureTable();
  const body=await request.json().catch(()=>null);
  if(!body||typeof body!=="object"||Array.isArray(body))return json({error:"Invalid settings."},400);
  const currentRaw=await read(BRAND_KEY);const current=currentRaw?JSON.parse(currentRaw):{};
  const next={appName:"WEALTH TERMINAL",appLogos:{},...current};
  for(const key of ["appName","appLogo","appLogos","activeAppLogoId","avatarUrl","username"]){if(Object.prototype.hasOwnProperty.call(body,key))next[key]=body[key]}
  if(typeof next.appName!=="string"||next.appName.length>80)return json({error:"App name is too long."},400);
  if(next.appLogo!==null&&next.appLogo!==undefined&&(typeof next.appLogo!=="string"||next.appLogo.length>400000))return json({error:"Logo must be an image or SVG under 300 KB."},400);
  if(next.avatarUrl!==null&&next.avatarUrl!==undefined&&(typeof next.avatarUrl!=="string"||next.avatarUrl.length>400000))return json({error:"Profile image must be under 300 KB."},400);
  if(next.appLogos&&(!Array.isArray(Object.entries(next.appLogos))||Object.keys(next.appLogos).length>40||Object.values(next.appLogos).some((v:any)=>typeof v!=="string"||v.length>400000)))return json({error:"Invalid logo library."},400);
  await write(BRAND_KEY,JSON.stringify(next));
  if(typeof body.newPassword==="string"&&body.newPassword.length>=10&&body.newPassword.length<=1024){
    const oldHash=await read(PASSWORD_KEY);const oldPassword=typeof body.currentPassword==="string"?body.currentPassword:"";
    if(oldHash?!verifyPassword(oldPassword,oldHash):(!process.env.SITE_PASSWORD||oldPassword!==process.env.SITE_PASSWORD))return json({error:"Current password is incorrect."},401);
    await write(PASSWORD_KEY,hashPassword(body.newPassword));
  }else if(body.newPassword!==undefined)return json({error:"New password must contain at least 10 characters."},400);
  return json({success:true,appName:next.appName,appLogo:next.appLogo,appLogos:next.appLogos||{},activeAppLogoId:next.activeAppLogoId||null,avatarUrl:next.avatarUrl||null,username:next.username||"My account",passwordConfigured:!!(await read(PASSWORD_KEY))||!!process.env.SITE_PASSWORD});
 }catch{return json({error:"Could not save workspace settings."},500)}
}
