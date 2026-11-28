
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { Metadata } from "next";
import MainNotificationContainer from "@/components/Notifications/ManNotificationCard";
import { AuthProvider } from "@/components/context/AuthContext";
import { getSessionUser } from "@/server-actions/user.actions";
import { fetchSubscriptions } from "@/server-actions/subscription.actions";
import { SSubscription } from "@/common/Entities";
import { SubscriptionsProvider } from "@/context/SubscriptionContext";
import { Toaster } from "sonner";
import QueryProvider from "@/components/context/QueryProvider";
import SmoothScrollProvider from "@/components/context/SmoothScrollProvider";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "WeddConnect - Find Top Wedding Vendors in Rwanda",
  metadataBase: new URL("https://weddconnect.com"),
  description:
    "WeddConnect helps couples connect with the best wedding vendors in Rwanda, from venues to photographers, catering, and more. Plan your perfect wedding with ease.",
  keywords: [
    "wedding vendors in Rwanda",
    "wedding planning in Rwanda",
    "wedding services in Rwanda",
    "best wedding venues in Rwanda",
    "wedding photographers in Rwanda",
    "wedding decorators in Rwanda",
    "wedding caterers in Rwanda",
    "bridal makeup in Rwanda",
    "wedding dresses in Rwanda",
    "wedding florists in Rwanda",
    "wedding entertainment in Rwanda",
    "wedding event planning in Rwanda",
    "Weddconnect Rwanda"
  ],
  openGraph: {
    title: "WeddConnect - Your Ultimate Wedding Vendor Marketplace",
    description:
      "Find and connect with top wedding vendors for your special day. WeddConnect makes wedding planning stress-free and seamless.",
    url: "https://weddconnect.com",
    type: "website",
    images: [
      {
        url: "https://weddconnect.com/og-image.png", // Replace with an actual image URL
        width: 1200,
        height: 675,
        alt: "WeddConnect - Wedding Vendor Marketplace in Rwanda",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    site: "@weddconnect", // Replace with your Twitter handle
    title: "WeddConnect - Connect with Top Wedding Vendors in Rwanda",
    description:
      "Plan your dream wedding by connecting with the best wedding vendors in Rwanda.",
    images: ["https://weddconnect.com/og-image.png"], // Replace with an actual image URL
  },
  robots: "index, follow",
  alternates: {
    canonical: "https://weddconnect.com",
  },
};



export default async function RootLayout({ 
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const {user} = await getSessionUser();
  const subscriptions = await fetchSubscriptions(SSubscription);
  return (
    <html lang="en">
      <body
        className={`${geistSans.variable} ${geistMono.variable} antialiased w-screen overflow-x-hidden relative bg-black`}
      >
        <QueryProvider>
          <SmoothScrollProvider>
          <AuthProvider authUser={user}>
          <SubscriptionsProvider subs={subscriptions}>
          {children}
          </SubscriptionsProvider>
          <MainNotificationContainer />
          <Toaster
              position="top-right"
              theme="dark"
              expand={false}
              closeButton
              richColors={false}
              duration={6000}
              style={{ zIndex: 2147483646 }}
              toastOptions={{
                classNames: {
                  toast: "!bg-gray-950/95 !backdrop-blur-xl !border !border-gray-700 !text-white !shadow-2xl !rounded-2xl !p-4 !gap-3 !text-sm",
                  title: "!text-white !font-semibold !text-sm",
                  description: "!text-gray-300 !text-sm",
                  icon: "!size-9 !rounded-xl !flex !items-center !justify-center !m-0",
                  success: "!border-emerald-400/40 !shadow-emerald-900/30 [&_[data-icon]]:!bg-emerald-500/15 [&_[data-icon]]:!text-emerald-300",
                  error: "!border-rose-400/40 !shadow-rose-900/30 [&_[data-icon]]:!bg-rose-500/15 [&_[data-icon]]:!text-rose-300",
                  warning: "!border-amber-400/40 !shadow-amber-900/30 [&_[data-icon]]:!bg-amber-500/15 [&_[data-icon]]:!text-amber-300",
                  info: "!border-blue-400/40 !shadow-blue-900/30 [&_[data-icon]]:!bg-blue-500/15 [&_[data-icon]]:!text-blue-300",
                  closeButton: "!bg-gray-800 !border-gray-700 !text-gray-400 hover:!text-white",
                  actionButton: "!bg-blue-600 !text-white hover:!bg-blue-700",
                  cancelButton: "!bg-gray-800 !text-gray-300 hover:!bg-gray-700",
                }
              }}
            />
        </AuthProvider>
          </SmoothScrollProvider>
        </QueryProvider>
        
      </body>
    </html>
  );
}
