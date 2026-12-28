import type { Metadata, Viewport } from "next";
import { VisitCounter } from "@/components/visit-counter";
import { APP_NAME, APP_TAGLINE } from "@/config";
import { fontVariables } from "./fonts";
import "./globals.css";

export const metadata: Metadata = { title: APP_NAME, description: APP_TAGLINE };
export const viewport: Viewport = {
  themeColor: "#a3142e",
  viewportFit: "cover",
  // The keyboard makes the page shorter instead of covering the message box.
  interactiveWidget: "resizes-content",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en-IN" className={fontVariables}>
      <body className="font-sans text-[17px] leading-snug antialiased">
        {children}
        <VisitCounter />
      </body>
    </html>
  );
}
