import type { Metadata } from "next";
import "./globals.css";
import Sidebar from "@/components/sidebar";
export const metadata: Metadata = { title: "WealthDashboard | Personal Market Terminal", description: "Personal market intelligence and portfolio workspace." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
 return <html lang="en"><body><div className="app-shell"><Sidebar/><main className="main-content">{children}</main></div></body></html>;
}
