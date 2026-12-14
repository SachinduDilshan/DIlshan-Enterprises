import { Inter } from "next/font/google";
// @ts-ignore: CSS modules declaration not found for side-effect import
import "./globals.css";
import { AuthProvider } from "@/hooks/useAuth";
import { ThemeProvider } from "@/hooks/useTheme";

const inter = Inter({ subsets: ["latin"] });

export const metadata = {
  title: "Dilshan Enterprises — Tire Distributors",
  description: "Tire distribution management — Anuradhapura District",
  manifest:"/manifest.json",
};

export const viewport = {
  themeColor: "#383364",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
};

// Runs before the page is drawn, so a saved dark theme shows from the very first frame
const THEME_SCRIPT = `(function(){try{var t=localStorage.getItem('app-theme');var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);if(d){var r=document.documentElement;r.classList.add('dark');r.style.colorScheme='dark';}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} />
      </head>
      <body>
        <ThemeProvider>
          <AuthProvider>
            {children}
          </AuthProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}