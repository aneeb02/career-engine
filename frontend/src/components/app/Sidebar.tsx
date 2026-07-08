'use client'

import {
  Briefcase,
  FileText,
  LayoutDashboard,
  LogOut,
  Search,
  Sparkles,
  User,
} from 'lucide-react'
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'

import { useAuth } from '@/lib/auth/AuthContext'
import { cn } from '@/lib/utils'

const NAV = [
  { href: '/dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { href: '/search', label: 'Search', icon: Search },
  { href: '/matches', label: 'Matches', icon: Sparkles },
  { href: '/applications', label: 'Applications', icon: Briefcase },
  { href: '/documents', label: 'Documents', icon: FileText },
  { href: '/profile', label: 'Profile', icon: User },
] as const

export function Sidebar() {
  const pathname = usePathname()
  const router = useRouter()
  const { user, logout } = useAuth()

  async function handleLogout() {
    await logout()
    router.push('/login')
  }

  return (
    <aside className="flex w-64 shrink-0 flex-col border-r border-brand-border bg-brand-surface">
      {/* Brand */}
      <div className="flex h-16 items-center px-6">
        <span className="font-display text-lg font-bold text-brand-ink">Hire Journey</span>
      </div>

      {/* Nav */}
      <nav className="flex flex-1 flex-col gap-1 px-3 py-4">
        {NAV.map(({ href, label, icon: Icon }) => {
          const active = pathname === href || pathname.startsWith(`${href}/`)
          return (
            <Link
              key={href}
              href={href}
              className={cn(
                'flex items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium transition-colors',
                active
                  ? 'bg-brand-violet text-white'
                  : 'text-brand-muted hover:bg-brand-border/50 hover:text-brand-ink',
              )}
            >
              <Icon className="h-5 w-5" />
              {label}
            </Link>
          )
        })}
      </nav>

      {/* User + logout */}
      <div className="border-t border-brand-border px-3 py-4">
        {user && (
          <div className="mb-2 px-3">
            <p className="truncate text-sm font-medium text-brand-ink">{user.username}</p>
            <p className="truncate font-mono text-xs text-brand-muted">{user.email}</p>
          </div>
        )}
        <button
          onClick={handleLogout}
          className="flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm font-medium text-brand-muted transition-colors hover:bg-brand-border/50 hover:text-brand-ink"
        >
          <LogOut className="h-5 w-5" />
          Log out
        </button>
      </div>
    </aside>
  )
}
