import { Sidebar } from '@/components/app/Sidebar'

/**
 * Authenticated app shell. Server Component: renders the static frame and the
 * interactive (client) Sidebar, while page content stays server-renderable.
 * Route protection is handled by proxy.ts (cookie presence) + the API, not here.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <main className="flex-1 bg-brand-paper">
        <div className="mx-auto w-full max-w-[1280px] px-8 py-8">{children}</div>
      </main>
    </div>
  )
}
