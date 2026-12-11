'use client'

import type React from "react"
import { useEffect, useState } from "react"
import { usePathname, useRouter } from "next/navigation"
import { TopBar } from "@/components/dashboard/TopBar"
import { Sidebar } from "@/components/dashboard/Sidebar"
import { RequireAuth } from "@/components/require-auth"
import { SidebarProvider } from "@/contexts/SidebarContext"
import { PermissionsProvider } from "@/components/permissions/PermissionsProvider"
import { RouteGuard } from "@/components/permissions/RouteGuard"
import { PendingAdvanceApprovals } from "@/components/advances/PendingAdvanceApprovals"
import { BirthdayWish } from "@/components/dashboard/BirthdayWish"
import { TodayRemindersPopup } from "@/components/dashboard/TodayRemindersPopup"

function MainContent({ children, mustChangePassword }: { children: React.ReactNode; mustChangePassword: boolean }) {
  return (
    <main
      className="flex-1 min-h-0 min-w-0 overflow-y-auto overflow-x-auto p-6 md:p-8"
      id="main-content"
    >
      <RouteGuard>
        <div className="w-full min-w-0">
          {mustChangePassword ? null : <BirthdayWish />}
          {mustChangePassword ? null : <TodayRemindersPopup />}
          {mustChangePassword ? null : <PendingAdvanceApprovals />}
          {children}
        </div>
      </RouteGuard>
    </main>
  )
}

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const router = useRouter()
  const [mustChangePassword, setMustChangePassword] = useState(() => {
    if (typeof window === "undefined") return false
    try {
      return JSON.parse(localStorage.getItem("authUser") || "{}").mustChangePassword === true
    } catch {
      return false
    }
  })
  const passwordPath = "/dashboard/settings/password"

  useEffect(() => {
    let mustChange = false
    try {
      mustChange = JSON.parse(localStorage.getItem("authUser") || "{}").mustChangePassword === true
    } catch {
      mustChange = false
    }
    setMustChangePassword(mustChange)
    if (mustChange && pathname !== passwordPath) router.replace(passwordPath)
  }, [pathname, router])

  useEffect(() => {
    const html = document.documentElement
    const body = document.body
    const prevHtml = html.style.overflow
    const prevBody = body.style.overflow
    html.style.overflow = 'hidden'
    body.style.overflow = 'hidden'
    return () => {
      html.style.overflow = prevHtml
      body.style.overflow = prevBody
    }
  }, [])

  if (mustChangePassword && pathname !== passwordPath) {
    return <div className="p-6 text-sm text-neutral-600">Choose a new password before continuing.</div>
  }

  return (
    <div className="flex h-[100dvh] max-h-[100dvh] overflow-hidden bg-neutral-50/50">
      <Sidebar />
      {/* pl-16: room for fixed collapsed sidebar on small screens */}
      <div className="flex h-full min-h-0 min-w-0 flex-1 flex-col overflow-hidden pl-16 md:pl-0">
        <TopBar />
        <MainContent mustChangePassword={mustChangePassword}>{children}</MainContent>
      </div>
    </div>
  )
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireAuth>
      <PermissionsProvider>
        <SidebarProvider>
          <DashboardLayoutContent>{children}</DashboardLayoutContent>
        </SidebarProvider>
      </PermissionsProvider>
    </RequireAuth>
  )
}
