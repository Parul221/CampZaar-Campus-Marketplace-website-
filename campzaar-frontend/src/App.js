import React, { lazy, Suspense } from 'react';
import { BrowserRouter as Router, Routes, Route, Navigate } from 'react-router-dom';
import { ThemeProvider } from './hooks/useTheme';
import { AuthProvider, useAuth } from './hooks/useAuth';
import Navbar from './components/layout/Navbar';
import LandingPage from './pages/LandingPage';
import './styles/globals.css';

const AuthPage = lazy(() => import('./pages/AuthPage'));
const FeedPage = lazy(() => import('./pages/FeedPage'));
const ProductPage = lazy(() => import('./pages/ProductPage'));
const AddListingPage = lazy(() => import('./pages/AddListingPage'));
const RentalsPage = lazy(() => import('./pages/RentalsPage'));
const StartupsPage = lazy(() => import('./pages/StartupsPage'));
const ChatPage = lazy(() => import('./pages/ChatPage'));
const ProfilePage = lazy(() => import('./pages/ProfilePage'));
const AddStartupPage = lazy(() => import('./pages/AddStartupPage'));

function RouteLoadingFallback() {
  return (
    <div role="status" aria-label="Loading page" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', minHeight: '70vh' }}>
      <div aria-hidden="true" style={{ width: 40, height: 40, borderRadius: '50%', border: '3px solid rgba(240,90,40,0.2)', borderTopColor: '#f05a28', animation: 'spin 0.7s linear infinite' }} />
    </div>
  );
}

function ProtectedRoute({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <RouteLoadingFallback />;
  return user ? children : <Navigate to="/auth" replace />;
}

function AppRoutes() {
  return (
    <>
      <Navbar />
      <Suspense fallback={<RouteLoadingFallback />}>
        <Routes>
          <Route path="/" element={<LandingPage />} />
          <Route path="/auth" element={<AuthPage />} />
          <Route path="/feed" element={<FeedPage />} />
          <Route path="/product/:id" element={<ProductPage />} />
          <Route path="/rentals" element={<RentalsPage />} />
          <Route path="/startups" element={<StartupsPage />} />
          <Route path="/add-startup" element={<ProtectedRoute><AddStartupPage /></ProtectedRoute>} />
          <Route path="/add-listing" element={<ProtectedRoute><AddListingPage /></ProtectedRoute>} />
          <Route path="/chat" element={<ProtectedRoute><ChatPage /></ProtectedRoute>} />
          <Route path="/profile" element={<ProtectedRoute><ProfilePage /></ProtectedRoute>} />
          <Route path="/profile/:id" element={<ProfilePage />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Suspense>
    </>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <ThemeProvider>
        <Router future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
          <AppRoutes />
        </Router>
      </ThemeProvider>
    </AuthProvider>
  );
}
