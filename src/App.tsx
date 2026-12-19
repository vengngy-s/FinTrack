import { lazy, Suspense } from 'react'
import { HashRouter, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { Toaster } from 'sonner'
import { AuthProvider, useAuth } from '@/contexts/AuthContext'
import { useTheme } from '@/contexts/ThemeContext'
import { CategoriesProvider } from '@/contexts/CategoriesContext'
import { ConfirmProvider } from '@/components/common'
import { AppLayout } from '@/components/layout/AppLayout'
import { Spinner } from '@/components/ui/misc'
import { isSupabaseConfigured } from '@/lib/supabase'
import LoginPage from '@/pages/auth/LoginPage'
import RegisterPage from '@/pages/auth/RegisterPage'
import ForgotPasswordPage from '@/pages/auth/ForgotPasswordPage'
import ResetPasswordPage from '@/pages/auth/ResetPasswordPage'
import MoneyInPage from '@/pages/MoneyInPage'
import MoneyOutPage from '@/pages/MoneyOutPage'
import SavingsPage from '@/pages/SavingsPage'
import TransactionsPage from '@/pages/TransactionsPage'
import SettingsPage from '@/pages/SettingsPage'
import BudgetPage from '@/pages/BudgetPage'
import ConfigNeededPage from '@/pages/ConfigNeededPage'

// The Excel library is large, so it only loads when the Import / Export page is opened.
const ImportExportPage = lazy(() => import('@/pages/ImportExportPage'))
// Charts library loads only on pages with charts.
const DashboardPage = lazy(() => import('@/pages/DashboardPage'))
const AnalyticsPage = lazy(() => import('@/pages/AnalyticsPage'))

function Lazy({ children }: { children: React.ReactNode }) {
  return <Suspense fallback={<div className="flex justify-center py-12"><Spinner /></div>}>{children}</Suspense>
}

function FullScreenLoader() {
  return (
    <div className="flex min-h-screen items-center justify-center gap-2 text-sm text-muted-foreground">
      <Spinner /> Loading MyFinance…
    </div>
  )
}

function RequireAuth({ children }: { children: React.ReactNode }) {
  const { session, loading, recovery } = useAuth()
  const location = useLocation()
  if (loading) return <FullScreenLoader />
  if (recovery) return <Navigate to="/reset-password" replace />
  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />
  return <CategoriesProvider>{children}</CategoriesProvider>
}

function GuestOnly({ children }: { children: React.ReactNode }) {
  const { session, loading, recovery } = useAuth()
  if (loading) return <FullScreenLoader />
  if (recovery) return <Navigate to="/reset-password" replace />
  if (session) return <Navigate to="/" replace />
  return <>{children}</>
}

export default function App() {
  const { resolved } = useTheme()
  if (!isSupabaseConfigured) return <ConfigNeededPage />
  return (
    <HashRouter>
      <AuthProvider>
        <ConfirmProvider>
          <Routes>
            <Route path="/login" element={<GuestOnly><LoginPage /></GuestOnly>} />
            <Route path="/register" element={<GuestOnly><RegisterPage /></GuestOnly>} />
            <Route path="/forgot-password" element={<GuestOnly><ForgotPasswordPage /></GuestOnly>} />
            <Route path="/reset-password" element={<ResetPasswordPage />} />
            <Route element={<RequireAuth><AppLayout /></RequireAuth>}>
              <Route index element={<Lazy><DashboardPage /></Lazy>} />
              <Route path="money-in" element={<MoneyInPage />} />
              <Route path="money-out" element={<MoneyOutPage />} />
              <Route path="savings" element={<SavingsPage />} />
              <Route path="transactions" element={<TransactionsPage />} />
              <Route path="budget" element={<BudgetPage />} />
              <Route path="analytics" element={<Lazy><AnalyticsPage /></Lazy>} />
              <Route path="import-export" element={<Lazy><ImportExportPage /></Lazy>} />
              <Route path="settings" element={<SettingsPage />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
          <Toaster position="top-right" richColors closeButton theme={resolved} />
        </ConfirmProvider>
      </AuthProvider>
    </HashRouter>
  )
}
