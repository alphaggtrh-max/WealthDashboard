import type { Metadata } from "next";
import "./globals.css";
import AppShell from "@/components/AppShell";
export const metadata: Metadata = { title: "WealthDashboard | Personal Market Terminal", description: "Personal market intelligence and portfolio workspace." };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
 return <html lang="en" data-tradinggh-theme="modern"><body><AppShell>{children}</AppShell></body></html>;
}
