import { redirect } from 'next/navigation'

// The app lives under /dashboard (inside the (app) shell). `/` just forwards there;
// proxy.ts sends unauthenticated visitors to /login before this ever runs.
export default function Home() {
  redirect('/dashboard')
}
