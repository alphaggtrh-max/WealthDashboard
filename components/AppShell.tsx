"use client";
import {usePathname} from "next/navigation";
import Sidebar from "@/components/sidebar";
export default function AppShell({children}:{children:React.ReactNode}){
 const pathname=usePathname();
 if(pathname==="/login")return <>{children}</>;
 return <div className="app-shell"><Sidebar/><main className="main-content">{children}</main></div>;
}
