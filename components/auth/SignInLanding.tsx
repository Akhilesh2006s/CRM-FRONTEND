'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Image from 'next/image'
import {
  BadgeIndianRupee,
  CalendarCheck,
  GraduationCap,
  Loader2,
  MapPinned,
  Route,
  School,
  ShieldCheck,
  Smartphone,
  Truck,
} from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from '@/components/ui/dialog'
import { Toaster } from '@/components/ui/sonner'
import { toast } from 'sonner'
import { getCurrentUser, login } from '@/lib/auth'
import { apiRequest } from '@/lib/api'

/** Viswam Edutech brand colours (from the logo). */
const BRAND = { blue: '#0E7CC2', green: '#3BAA4A', orange: '#F7941D', red: '#E31E24' }

const FEATURES = [
  { icon: School, title: 'Leads & Schools', text: 'Every school from first visit to closed deal, renewals included.', color: BRAND.blue },
  { icon: MapPinned, title: 'Field Day & GPS', text: 'Start Day, school check-ins and the real km travelled.', color: BRAND.green },
  { icon: CalendarCheck, title: 'Attendance & Leave', text: 'Office and field attendance, leave and holiday calendar.', color: BRAND.orange },
  { icon: BadgeIndianRupee, title: 'Expenses & Payments', text: 'Claims with bills, two-level approval and collections.', color: BRAND.blue },
  { icon: Truck, title: 'DCs & Warehouse', text: 'Orders, delivery challans, stock and returns in one flow.', color: BRAND.green },
  { icon: GraduationCap, title: 'Trainings & Services', text: 'Trainer schedules, school services and feedback.', color: BRAND.orange },
]

function homeFor(user: { role?: string; _id?: string } | null) {
  if (user?.role === 'Executive Manager' && user._id) return `/dashboard/executive-managers/${user._id}/dashboard`
  return '/dashboard'
}

/** One page: Viswam Edutech and the CRM on the left, sign in on the right. */
export function SignInLanding() {
  const router = useRouter()
  const [mobile, setMobile] = useState('')
  const [password, setPassword] = useState('')
  const [loading, setLoading] = useState(false)

  const [forgotOpen, setForgotOpen] = useState(false)
  const [forgotStep, setForgotStep] = useState<'request' | 'reset'>('request')
  const [forgotId, setForgotId] = useState('')
  const [forgotOtp, setForgotOtp] = useState('')
  const [forgotNewPassword, setForgotNewPassword] = useState('')
  const [forgotLoading, setForgotLoading] = useState(false)

  // Already signed in on this browser: go straight to the dashboard.
  useEffect(() => {
    const user = getCurrentUser() as { role?: string; _id?: string; mustChangePassword?: boolean } | null
    if (user?.mustChangePassword) router.replace('/dashboard/settings/password')
    else if (user) router.replace(homeFor(user))
  }, [router])

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault()
    setLoading(true)
    try {
      const user = await login(mobile, password)
      toast.success('Welcome back! Redirecting…')
      if ((user as { mustChangePassword?: boolean }).mustChangePassword) {
        router.push('/dashboard/settings/password')
      } else {
        router.push(homeFor(user as { role?: string; _id?: string }))
      }
    } catch (err: any) {
      toast.error(err?.message || 'Login failed')
    } finally {
      setLoading(false)
    }
  }

  async function requestOtp(e: React.FormEvent) {
    e.preventDefault()
    if (!forgotId.trim()) return toast.error('Enter your official company number')
    setForgotLoading(true)
    try {
      await apiRequest('/auth/forgot-password', {
        method: 'POST',
        body: JSON.stringify({ mobile: forgotId.trim(), email: forgotId.trim() }),
      })
      toast.message('Password reset by text is unavailable. Ask an administrator to reset your password.')
    } catch (err: any) {
      toast.error(err?.message || 'Failed to send OTP')
    } finally {
      setForgotLoading(false)
    }
  }

  async function submitReset(e: React.FormEvent) {
    e.preventDefault()
    if (!forgotOtp.trim() || !forgotNewPassword.trim()) return toast.error('OTP and new password are required')
    setForgotLoading(true)
    try {
      await apiRequest('/auth/reset-password', {
        method: 'POST',
        body: JSON.stringify({ mobile: forgotId.trim(), email: forgotId.trim(), otp: forgotOtp.trim(), newPassword: forgotNewPassword }),
      })
      toast.success('Password reset. You can sign in now.')
      setForgotOpen(false)
      setForgotStep('request')
      setForgotOtp('')
      setForgotNewPassword('')
    } catch (err: any) {
      toast.error(err?.message || 'Reset failed')
    } finally {
      setForgotLoading(false)
    }
  }

  return (
    <div className="min-h-screen bg-white text-slate-900 lg:grid lg:grid-cols-[1.15fr_1fr]">
      {/* Left: who we are and what the CRM does */}
      <section className="relative overflow-hidden bg-gradient-to-br from-sky-50 via-white to-orange-50 px-6 py-8 sm:px-10 lg:px-14 lg:py-12">
        <div aria-hidden className="pointer-events-none absolute -left-24 -top-24 h-72 w-72 rounded-full opacity-25 blur-3xl" style={{ background: BRAND.blue }} />
        <div aria-hidden className="pointer-events-none absolute -bottom-28 left-1/3 h-72 w-72 rounded-full opacity-20 blur-3xl" style={{ background: BRAND.green }} />
        <div aria-hidden className="pointer-events-none absolute -right-20 top-1/3 h-64 w-64 rounded-full opacity-20 blur-3xl" style={{ background: BRAND.orange }} />

        <div className="relative mx-auto flex h-full max-w-2xl flex-col">
          <Image src="/viswam-wordmark.png" alt="Viswam Edutech – A Skill Curriculum Company" width={500} height={110} priority className="h-auto w-56 sm:w-72" />

          <div className="mt-8 lg:mt-14">
            <span className="inline-flex items-center gap-2 rounded-full border border-sky-200 bg-white/80 px-3 py-1 text-xs font-semibold uppercase tracking-wider text-sky-700">
              <ShieldCheck className="h-3.5 w-3.5" /> Viswam CRM
            </span>
            <h1 className="mt-4 text-3xl font-extrabold leading-tight tracking-tight sm:text-4xl lg:text-5xl">
              Schools, sales and field teams,{' '}
              <span className="bg-gradient-to-r from-[#0E7CC2] via-[#3BAA4A] to-[#F7941D] bg-clip-text text-transparent">in one place.</span>
            </h1>
            <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600 sm:text-lg">
              The working system of Viswam Edutech: from the first school visit to the deal, delivery, training and payment. The
              same data on the web and in the mobile app.
            </p>
          </div>

          <div className="mt-8 hidden gap-3 sm:grid sm:grid-cols-2 lg:mt-10">
            {FEATURES.map(({ icon: Icon, title, text, color }) => (
              <div key={title} className="flex gap-3 rounded-2xl border border-white bg-white/75 p-4 shadow-sm backdrop-blur">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl" style={{ background: `${color}1A`, color }}>
                  <Icon className="h-5 w-5" />
                </span>
                <div>
                  <div className="font-semibold text-slate-900">{title}</div>
                  <div className="mt-0.5 text-sm leading-snug text-slate-600">{text}</div>
                </div>
              </div>
            ))}
          </div>

          <div className="mt-8 hidden flex-wrap gap-x-6 gap-y-2 text-sm text-slate-600 sm:flex lg:mt-auto lg:pt-10">
            <span className="inline-flex items-center gap-2"><Route className="h-4 w-4" style={{ color: BRAND.green }} /> Weekly and monthly PJP</span>
            <span className="inline-flex items-center gap-2"><Smartphone className="h-4 w-4" style={{ color: BRAND.blue }} /> Android app for the field</span>
            <span className="inline-flex items-center gap-2"><ShieldCheck className="h-4 w-4" style={{ color: BRAND.orange }} /> Role-based access</span>
          </div>
        </div>
      </section>

      {/* Right: sign in */}
      <section className="flex items-center justify-center px-6 py-10 sm:px-10 lg:py-12">
        <div className="w-full max-w-md">
          <Image src="/viswam-logo.png" alt="" width={56} height={56} className="mb-6 hidden h-14 w-14 lg:block" />
          <h2 className="text-2xl font-bold tracking-tight sm:text-3xl">Sign in</h2>
          <p className="mt-1 text-sm text-slate-500">Welcome back. Use your official company number.</p>

          <form onSubmit={onSubmit} className="mt-8 space-y-5">
            <div className="space-y-2">
              <Label htmlFor="mobile">Official Company Number</Label>
              <Input
                id="mobile"
                type="tel"
                inputMode="numeric"
                autoComplete="username"
                value={mobile}
                onChange={(e) => setMobile(e.target.value.replace(/\D/g, '').slice(0, 15))}
                required
                placeholder="10-digit company number"
                className="h-11"
              />
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Password</Label>
                <button
                  type="button"
                  className="text-sm font-medium hover:underline"
                  style={{ color: BRAND.blue }}
                  onClick={() => {
                    setForgotId(mobile)
                    setForgotStep('request')
                    setForgotOpen(true)
                  }}
                >
                  Forgot password?
                </button>
              </div>
              <Input
                id="password"
                type="password"
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
                placeholder="••••••••"
                className="h-11"
              />
            </div>
            <Button type="submit" disabled={loading} className="h-11 w-full text-base font-semibold text-white hover:opacity-95" style={{ background: BRAND.blue }}>
              {loading ? (
                <>
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Signing in…
                </>
              ) : (
                'Sign in'
              )}
            </Button>
          </form>

          <p className="mt-6 rounded-xl bg-slate-50 px-4 py-3 text-xs leading-relaxed text-slate-500">
            For Viswam Edutech employees only. New login or locked out? Contact HR or your reporting manager.
          </p>
          <p className="mt-8 text-center text-xs text-slate-400">© {new Date().getFullYear()} Viswam Edutech · vedutech.com</p>
        </div>
      </section>

      <Dialog open={forgotOpen} onOpenChange={setForgotOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Reset password</DialogTitle>
            <DialogDescription>
              {forgotStep === 'request' ? 'Enter your company number or email to get a one-time code.' : 'Enter the OTP and your new password.'}
            </DialogDescription>
          </DialogHeader>
          {forgotStep === 'request' ? (
            <form onSubmit={requestOtp} className="space-y-4">
              <div className="space-y-2">
                <Label>Company number or email</Label>
                <Input value={forgotId} onChange={(e) => setForgotId(e.target.value)} required />
              </div>
              <Button type="submit" disabled={forgotLoading} className="w-full text-white" style={{ background: BRAND.blue }}>
                {forgotLoading ? 'Sending…' : 'Send OTP'}
              </Button>
            </form>
          ) : (
            <form onSubmit={submitReset} className="space-y-4">
              <div className="space-y-2">
                <Label>OTP</Label>
                <Input value={forgotOtp} onChange={(e) => setForgotOtp(e.target.value)} required />
              </div>
              <div className="space-y-2">
                <Label>New password</Label>
                <Input type="password" value={forgotNewPassword} onChange={(e) => setForgotNewPassword(e.target.value)} minLength={6} required />
              </div>
              <Button type="submit" disabled={forgotLoading} className="w-full text-white" style={{ background: BRAND.blue }}>
                {forgotLoading ? 'Saving…' : 'Reset password'}
              </Button>
              <button type="button" className="w-full text-center text-sm text-slate-500 hover:text-slate-800" onClick={() => setForgotStep('request')}>
                Back
              </button>
            </form>
          )}
        </DialogContent>
      </Dialog>
      <Toaster richColors position="top-center" />
    </div>
  )
}
