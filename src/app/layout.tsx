import type { Metadata, Viewport } from "next";
import { Inter, Playfair_Display } from "next/font/google";
import { ThemeProvider } from "next-themes";
import "./globals.css";
import { SwRegister } from "@/components/sw-register";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const playfair = Playfair_Display({ subsets: ["latin"], variable: "--font-playfair", display: "swap" });

export const metadata: Metadata = {
  title: { default: "PropertyHub", template: "%s · PropertyHub" },
  description: "Property sales, associates and commission management.",
};
export const viewport: Viewport = { themeColor: "#14213d", width: "device-width", initialScale: 1 };
metadata.appleWebApp = { capable: true, title: "PropertyHub", statusBarStyle: "black-translucent" };
metadata.icons = { icon: "/icons/icon-192.png", apple: "/icons/icon-192.png" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${playfair.variable}`}>
      <body className="min-h-dvh antialiased">
        <ThemeProvider attribute="class" defaultTheme="light" enableSystem={false}>
          {children}
          <SwRegister />
        </ThemeProvider>
      </body>
    </html>
  );
}
