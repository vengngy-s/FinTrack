import * as React from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import {
  ArrowDownCircle, ArrowLeftRight, ArrowUpCircle, BarChart3, FileSpreadsheet, LayoutDashboard,
  LogOut, Menu, PiggyBank, Settings, Target, X,
} from 'lucide-react'
import { useAuth } from '@/contexts/AuthContext'
import { cn } from '@/lib/utils'
import { Logo } from './Logo'
import { ThemeToggle } from '@/components/ThemeToggle'
import { InstallAppButton } from '@/components/InstallApp'
import { ReminderPrompt } from '@/components/ReminderPrompt'

export const NAV = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/money-in', label: 'Money In', icon: ArrowDownCircle },
  { to: '/money-out', label: 'Money Out', icon: ArrowUpCircle },
  { to: '/savings', label: 'Savings', icon: PiggyBank },
  { to: '/transactions', label: 'Transactions', icon: ArrowLeftRight },
  { to: '/budget', label: 'Budget Management', icon: Target },
  { to: '/analytics', label: 'Financial Analytics', icon: BarChart3 },
  { to: '/import-export', label: 'Excel Import / Export', icon: FileSpreadsheet },
  { to: '/settings', label: 'Settings', icon: Settings },
]

function initials(name: string, email: string) {
  const src = name.trim() || email
  const parts = src.split(/\s+/).filter(Boolean)
  return ((parts[0]?.[0] ?? '') + (parts[1]?.[0] ?? '')).toUpperCase() || '?'
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { profile, user, signOut } = useAuth()
  const name = profile?.full_name || user?.user_metadata?.full_name || ''
  const email = user?.email ?? ''
  return (
    <div className="flex h-full flex-col">
      <div className="flex h-16 items-center px-5"><Logo /></div>
      <nav className="flex-1 space-y-0.5 overflow-y-auto px-3 py-2" aria-label="Main">
        {NAV.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) => cn(
              'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
              isActive ? 'bg-primary text-primary-foreground shadow-sm' : 'text-muted-foreground hover:bg-secondary hover:text-secondary-foreground',
            )}
          >
            <Icon className="h-[18px] w-[18px]" />
            {label}
          </NavLink>
        ))}
      </nav>
      <div className="space-y-2 border-t p-3">
        <ThemeToggle className="flex w-full" />
        <InstallAppButton variant="ghost" className="w-full justify-start gap-3 px-3 text-muted-foreground" />
        <div className="flex items-center gap-3 rounded-lg px-2 py-2">
          {profile?.avatar_url ? (
            <img src={profile.avatar_url} alt="" className="h-9 w-9 rounded-full object-cover" />
          ) : (
            <div className="flex h-9 w-9 items-center justify-center rounded-full bg-secondary text-sm font-semibold text-primary">{initials(name, email)}</div>
          )}
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-medium">{name || 'Your account'}</p>
            <p className="truncate text-xs text-muted-foreground">{email}</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void signOut()}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-muted-foreground hover:bg-red-50 hover:text-red-700"
        >
          <LogOut className="h-[18px] w-[18px]" /> Log out
        </button>
      </div>
    </div>
  )
}

export function AppLayout() {
  const [open, setOpen] = React.useState(false)
  const location = useLocation()
  React.useEffect(() => setOpen(false), [location.pathname])
  React.useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])
  React.useEffect(() => {
    const current = NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to)))
    document.title = current ? `${current.label} · MyFinance` : 'MyFinance'
  }, [location.pathname])

  return (
    <div className="min-h-screen">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 border-r bg-card lg:block">
        <SidebarContent />
      </aside>

      {/* Mobile top bar */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between border-b bg-card/95 px-4 backdrop-blur lg:hidden">
        <Logo />
        <button type="button" aria-label="Open menu" onClick={() => setOpen(true)} className="rounded-md p-2 hover:bg-muted">
          <Menu className="h-5 w-5" />
        </button>
      </header>

      {/* Mobile drawer */}
      {open && (
        <div className="fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 max-w-[85vw] overflow-y-auto bg-card shadow-xl">
            <button type="button" aria-label="Close menu" onClick={() => setOpen(false)} className="absolute right-3 top-4 rounded-md p-1.5 hover:bg-muted">
              <X className="h-5 w-5" />
            </button>
            <SidebarContent onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}

      <main className="lg:pl-64">
        <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8">
          <ReminderPrompt />
          <Outlet />
        </div>
      </main>
    </div>
  )
}
