import { CreatorFeedbackNotice } from '@/components/CreatorFeedbackNotice';
import { Toaster } from "@/components/ui/toaster";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { TooltipProvider } from "@/components/ui/tooltip";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { BrowserRouter, Routes, Route, Navigate } from "react-router-dom";
import { ThemeProvider } from "next-themes";
import { AuthProvider } from "@/hooks/useAuth";
import { TextSizeProvider } from "@/hooks/useTextSize";
import Index from "./pages/Index";
import CinemaPreview from "./pages/CinemaPreview";
import GuideReader from "./pages/GuideReader";
import Login from "./pages/Login";
import Landing from "./pages/Landing";
import NotFound from "./pages/NotFound";
import CinematicPromo from "./pages/CinematicPromo";
import CinematicTargetPromo from "./pages/CinematicTargetPromo";
import Pricing from "./pages/Pricing";
import Register from "./pages/Register";
import Terms from "./pages/Terms";
import Privacy from "./pages/Privacy";
import DataPolicy from "./pages/DataPolicy";
import CopyrightPolicy from "./pages/CopyrightPolicy";
import PaymentPolicy from "./pages/PaymentPolicy";
import Support from "./pages/Support";
import Submissions from "./pages/Submissions";
import CreatorCreate from "./pages/CreatorCreate";
import CreatorReview from "./pages/CreatorReview";
import ResetPassword from "./pages/ResetPassword";
import { useState, useEffect } from "react";
import { SplashScreen } from "@/components/SplashScreen";
import { AnimatePresence } from "framer-motion";
import { Capacitor } from "@capacitor/core";
import { SplashScreen as CapSplashScreen } from "@capacitor/splash-screen";

const queryClient = new QueryClient();

const AppContent = () => {
  const [showSplash, setShowSplash] = useState(true);
  // On the native iOS app, boot straight into the app (/home) instead of the
  // marketing landing page. The web app (kin-txt.com) is unaffected.
  const isNative = Capacitor.isNativePlatform();

  useEffect(() => {
    // Hide native splash screen immediately when the web app mounts
    if (Capacitor.isNativePlatform()) {
      CapSplashScreen.hide().catch(err => {
        console.warn("Could not hide native splash: ", err);
      });
    }

    const timer = setTimeout(() => {
      setShowSplash(false);
    }, 3000);

    const handlePageShow = (event: any) => {
      if (event.persisted) {
        setShowSplash(true);
        setTimeout(() => setShowSplash(false), 3000);
      }
    };

    window.addEventListener('pageshow', handlePageShow);

    return () => {
      clearTimeout(timer);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, []);

  return (
    <>
      <AnimatePresence>
        {showSplash && <SplashScreen />}
      </AnimatePresence>
      <Routes>
        <Route path="/" element={isNative ? <Navigate to="/home" replace /> : <Landing />} />
        <Route path="/login" element={<Login />} />
        {!isNative && <Route path="/cinema" element={<CinemaPreview />} />}
        <Route path="/guide-reader" element={<GuideReader />} />
        <Route path="/pricing" element={<Pricing />} />
        <Route path="/register" element={<Register />} />
        <Route path="/terms" element={<Terms />} />
        <Route path="/privacy" element={<Privacy />} />
        <Route path="/data" element={<DataPolicy />} />
        <Route path="/copyright" element={<CopyrightPolicy />} />
        <Route path="/payment-policy" element={<PaymentPolicy />} />
        <Route path="/support" element={<Support />} />
        <Route path="/submissions" element={<Submissions />} />
        <Route path="/create" element={<CreatorCreate />} />
        <Route path="/creator-review" element={<CreatorReview />} />
        <Route path="/reset-password" element={<ResetPassword />} />
        <Route path="/tiktok" element={<CinematicPromo />} />
        <Route path="/target" element={<CinematicTargetPromo />} />

        <Route
          path="/home"
          element={<Index />}
        />
        <Route path="*" element={<NotFound />} />
      </Routes>
    </>
  );
};

const App = () => (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider attribute="class" defaultTheme="dark" enableSystem>
      <TextSizeProvider>
        <TooltipProvider>
          <BrowserRouter>
            <AuthProvider>
              <Toaster />
              <Sonner />
              <CreatorFeedbackNotice />
              <AppContent />
            </AuthProvider>
          </BrowserRouter>
        </TooltipProvider>
      </TextSizeProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

export default App;
