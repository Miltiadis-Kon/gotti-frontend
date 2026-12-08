import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { GottiDataProvider } from "@/components/providers/gotti-data-provider";
import { ToastProvider } from "@/components/providers/toast-provider";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Gotti",
  description: "A stock trading platform",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark" >
      <body className={inter.className}>
        <ToastProvider>
          <GottiDataProvider>{children}</GottiDataProvider>
        </ToastProvider>
      </body>
    </html>
  );
}
