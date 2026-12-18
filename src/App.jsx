import { Toaster } from "@/components/ui/toaster"
import { QueryClientProvider } from '@tanstack/react-query'
import { queryClientInstance } from '@/lib/query-client'
import { useEffect } from 'react';
import { BrowserRouter as Router, Route, Routes, useLocation } from 'react-router-dom';
import ConsentBanner from "@/components/ConsentBanner";
import { trackPageView } from "@/lib/analytics";
import PageNotFound from './lib/PageNotFound';
import { AuthProvider, useAuth } from '@/lib/AuthContext';
import UserNotRegisteredError from '@/components/UserNotRegisteredError';
import ScrollToTop from './components/ScrollToTop';
// Add page imports here
import Home from '@/pages/Home';
import CityChapterDetail from '@/pages/CityChapterDetail';
import Login from '@/pages/Login';
import Register from '@/pages/Register';
import ForgotPassword from '@/pages/ForgotPassword';
import ResetPassword from '@/pages/ResetPassword';
import ArtistCommunity from '@/pages/ArtistCommunity';
import ForumPostDetail from '@/pages/ForumPostDetail';
import ArtistProfileEdit from '@/pages/ArtistProfileEdit';
import ArtistProfileView from '@/pages/ArtistProfileView';
import ArtworkDetail from '@/pages/ArtworkDetail';
import CollectionPage from '@/pages/CollectionPage';
import ArtistsDirectory from '@/pages/ArtistsDirectory';
import Upgrade from '@/pages/Upgrade';
import Messages from '@/pages/Messages';
import GalleryShowcase from '@/pages/GalleryShowcase';
import GalleryProfile from '@/pages/GalleryProfile';
import EventCalendar from '@/pages/EventCalendar';
import EventDetail from '@/pages/EventDetail';
import Notifications from '@/pages/Notifications';
import OpenCalls from '@/pages/OpenCalls';
import OpenCallDetail from '@/pages/OpenCallDetail';
import ArtistMap from '@/pages/ArtistMap';
import GalleryMap from '@/pages/GalleryMap';
import Venues from '@/pages/Venues';
import Directory from '@/pages/Directory';
import Collectors from '@/pages/Collectors';
import CollectorPublic from '@/pages/CollectorPublic';
import Editorial from '@/pages/Editorial';
import ArticleReader from '@/pages/ArticleReader';
import EditorialWriter from '@/pages/EditorialWriter';
import AboutUs from '@/pages/AboutUs';
import TermsAndConditions from '@/pages/TermsAndConditions';
import PrivacyPolicy from '@/pages/PrivacyPolicy';
import CookiePolicy from '@/pages/CookiePolicy';
import MembershipPolicy from '@/pages/MembershipPolicy';
import Partnership from '@/pages/Partnership';
import AdminDashboard from '@/pages/AdminDashboard';
import CollectorProfilePage from '@/pages/CollectorProfilePage';
import EmailSettings from '@/pages/EmailSettings';
import Onboarding from '@/pages/Onboarding';
import CollectorProfileView from '@/pages/CollectorProfileView';
import ProtectedRoute from '@/components/ProtectedRoute';
import Layout from '@/components/Layout';
import LFrameCursor from '@/components/LFrameCursor';
import { Navigate } from 'react-router-dom';
import { PAYMENTS_ENABLED } from '@/lib/featureLimits';

const AuthenticatedApp = () => {
  const { isLoadingAuth, isLoadingPublicSettings, authError, navigateToLogin } = useAuth();

  // Show loading spinner while checking app public settings or auth
  if (isLoadingPublicSettings || isLoadingAuth) {
    return (
      <div className="fixed inset-0 flex items-center justify-center">
        <div className="w-8 h-8 border-4 border-slate-200 border-t-slate-800 rounded-full animate-spin"></div>
      </div>
    );
  }

  // Handle authentication errors
  if (authError) {
    if (authError.type === 'user_not_registered') {
      return <UserNotRegisteredError />;
    } else if (authError.type === 'auth_required') {
      // Redirect to login automatically
      navigateToLogin();
      return null;
    }
  }

  // Render the main app
  return (
    <>
      {/*
        Mounted ONCE here, above <Routes>, rather than per page, so every
        route (auth pages render outside <Layout>) gets the artwork frame.

        It no longer replaces the mouse pointer: the normal pointer shows
        everywhere, and the L-frame only appears around an artwork's picture
        while the mouse is over it (Julie, 18/12/2026: the old cursor was
        distracting).
      */}
      <LFrameCursor />
      <RouteAnalytics />
    <Routes>
      {/* Pages wrapped in the site header + footer layout */}
      <Route element={<Layout />}>
        <Route path="/" element={<Home />} />
        <Route path="/chapter/:slug" element={<CityChapterDetail />} />
        <Route path="/artists" element={<ArtistsDirectory />} />
        <Route path="/artists/:id" element={<ArtistProfileView />} />
        {/* C3: an artwork's own page. */}
        <Route path="/artists/:id/works/:work" element={<ArtworkDetail />} />
        {/* C5: a collection's own page. */}
        <Route path="/collections/:id" element={<CollectionPage />} />
        {/* Payment pages go to the home page while payments are paused (featureLimits.js). */}
        <Route path="/upgrade" element={PAYMENTS_ENABLED ? <Upgrade /> : <Navigate to="/" replace />} />
        <Route path="/gallery" element={<GalleryShowcase />} />
        <Route path="/gallery/:id" element={<GalleryProfile />} />
        <Route path="/events" element={<EventCalendar />} />
        <Route path="/events/:id" element={<EventDetail />} />
        <Route path="/open-calls" element={<OpenCalls />} />
        <Route path="/open-calls/:id" element={<OpenCallDetail />} />
        <Route path="/editorial" element={<Editorial />} />
        <Route path="/editorial/:slug" element={<ArticleReader />} />
        <Route path="/editorial/writer/:writer" element={<EditorialWriter />} />
        <Route path="/map" element={<ArtistMap />} />
        <Route path="/gallery-map" element={<GalleryMap />} />
        <Route path="/venues" element={<Venues />} />
        <Route path="/venues/:id" element={<GalleryProfile />} />
        {/* B11: art stores, framers, printers. Listings use the space page. */}
        <Route path="/directory" element={<Directory />} />
        <Route path="/directory/:id" element={<GalleryProfile />} />
        {/* B10: members only — the pages check, and the database enforces. */}
        <Route path="/collectors" element={<Collectors />} />
        <Route path="/collectors/:id" element={<CollectorPublic />} />
        <Route path="/about" element={<AboutUs />} />
        {/* Batch F: from the link in every email; no sign-in. */}
        <Route path="/email-settings" element={<EmailSettings />} />
        <Route path="/terms" element={<TermsAndConditions />} />
        <Route path="/privacy" element={<PrivacyPolicy />} />
        <Route path="/cookies" element={<CookiePolicy />} />
        <Route path="/membership-policy" element={PAYMENTS_ENABLED ? <MembershipPolicy /> : <Navigate to="/" replace />} />
        <Route path="/partnership" element={<Partnership />} />
        <Route path="/admin" element={<AdminDashboard />} />
        <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
          <Route path="/community" element={<ArtistCommunity />} />
          <Route path="/community/post/:id" element={<ForumPostDetail />} />
          <Route path="/profile/edit" element={<ArtistProfileEdit />} />
          <Route path="/notifications" element={<Notifications />} />
          <Route path="/collector-profile" element={<CollectorProfilePage />} />
          <Route path="/collector-profile/view" element={<CollectorProfileView />} />
        </Route>
      </Route>
      {/* Standalone (own focused chrome) */}
      <Route element={<ProtectedRoute unauthenticatedElement={<Navigate to="/login" replace />} />}>
        <Route path="/messages" element={<Messages />} />
      </Route>
      <Route path="/onboarding" element={<Onboarding />} />
      {/* Auth routes */}
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="*" element={<PageNotFound />} />
    </Routes>
    </>
  );
};


/**
 * One Google Analytics page view per route change.
 *
 * A single-page app loads index.html once, so the Google tag counts exactly
 * one view and never learns that somebody moved from the home page to a
 * gallery to an artist. All 36 routes would report as a handful of landing
 * pages. The tag is configured with send_page_view: false in index.html for
 * this reason, so every view — the first included — comes from here.
 *
 * The search string is included because it carries the filters people
 * actually used; the hash is not, because it is only an anchor.
 */
function RouteAnalytics() {
  const { pathname, search } = useLocation();
  useEffect(() => {
    // After paint, so document.title is the new page's, not the old one's.
    const id = window.setTimeout(() => trackPageView(pathname + search), 0);
    return () => window.clearTimeout(id);
  }, [pathname, search]);
  return null;
}

function App() {

  return (
    <AuthProvider>
      <QueryClientProvider client={queryClientInstance}>
        <Router>
          <ScrollToTop />
          <AuthenticatedApp />
          <ConsentBanner />
        </Router>
        <Toaster />
      </QueryClientProvider>
    </AuthProvider>
  )
}

export default App