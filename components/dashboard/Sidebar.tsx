'use client'

import { useState, useEffect, useRef } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import Link from 'next/link'
import { usePermissions } from '@/components/permissions/PermissionsProvider'
import { canAccessHref, TEAM_ATTENDANCE_ROLES } from '@/lib/access'
import {
  buildRbacSidebarNav,
  rbacCatalogHrefs,
  type BuiltRbacNavItem,
} from '@/lib/rbac-nav'
import { useSidebar } from '@/contexts/SidebarContext'
import {
  LayoutDashboard,
  Truck,
  PlusCircle,
  CheckCircle2,
  Save,
  Clock,
  UserCircle2,
  Users,
  CalendarCheck2,
  CalendarDays,
  GraduationCap,
  Boxes,
  RefreshCw,
  CreditCard,
  Landmark,
  Calculator,
  BarChart3,
  Settings,
  LogOut,
  FileText,
  Package,
  Building2,
  Receipt,
  AlertCircle,
  CheckCircle,
  XCircle,
  Activity,
  FileSearch,
  Database,
  Shield,
  MessageSquare,
  Copy,
  TrendingUp,
  Eye,
  History,
  Menu,
  X,
  Phone,
  ChevronDown,
  MapPin,
  FolderOpen,
} from 'lucide-react'
import { PJP_ROLES, PJP_TEAM_ROLES } from '@/lib/pjp'
import { isCoordinatorHiddenPath } from '@/lib/access'

function isChildRouteActive(
  pathname: string | null | undefined,
  href: string | undefined,
  siblings?: { href?: string }[]
) {
  if (!pathname || !href) return false
  // Links that pick a view by query (e.g. ?view=pending) match on path + query.
  if (href.includes('?')) {
    const [hrefPath, hrefQuery] = href.split('?')
    return pathname === hrefPath && typeof window !== 'undefined' && window.location.search.includes(hrefQuery)
  }
  if (pathname === href) return true
  if (href === '/dashboard' || !pathname.startsWith(href + '/')) return false
  const hasBetterMatch = siblings?.some(
    (other) =>
      !!other.href &&
      other.href !== href &&
      pathname.startsWith(other.href + '/') &&
      other.href.length > href.length
  )
  return !hasBetterMatch
}

function hasActiveChild(
  pathname: string | null | undefined,
  children?: { href?: string }[] | null
) {
  if (!pathname || !Array.isArray(children) || children.length === 0) return false
  return children.some((c) => isChildRouteActive(pathname, c.href, children))
}

type NavItem = {
  label: string
  icon?: any
  href?: string
  children?: { label: string; href: string; icon?: any; adminOnly?: boolean }[]
}

/**
 * Expense approval links. Admin-tagged approvers (any role) get the pending-list
 * permission from the API; Admin / Super Admin also manage who the approvers are.
 */
function ensureExpenseApprovalNav(
  nav: NavItem[],
  role: string | undefined,
  permissions: string[] | undefined
): NavItem[] {
  const r = String(role || '')
  const isAdmin = r === 'Admin' || r === 'Super Admin'
  const wanted: NonNullable<NavItem['children']> = []
  if (isAdmin || r === 'Finance Manager' || (permissions || []).includes('expenses.pending.page.view')) {
    wanted.push({ label: 'Pending Expenses List', href: '/dashboard/expenses/pending' })
  }
  if (isAdmin || r === 'Finance Manager') {
    wanted.push({ label: 'Expense Approvers', href: '/dashboard/expenses/approvers' })
  }
  // Every employee login can raise its own expenses.
  if (r && !NON_EMPLOYEE_NAV_ROLES.has(r)) {
    const linksCreate = nav.some((item) =>
      item.href === '/dashboard/expenses/create' || (item.children || []).some((c) => c.href === '/dashboard/expenses/create'))
    if (!linksCreate) {
      wanted.unshift(
        { label: 'Create Expenses', href: '/dashboard/expenses/create' },
        { label: 'All My Expenses', href: '/dashboard/expenses/my?view=all' },
      )
    }
  }
  if (wanted.length === 0) return nav

  const index = nav.findIndex((item) => item.label === 'Expenses')
  if (index >= 0) {
    const existing = nav[index]
    const children = [...(existing.children || [])]
    for (const child of wanted) {
      if (!children.some((c) => c.href === child.href)) children.push(child)
    }
    const next = [...nav]
    next[index] = { ...existing, children }
    return next
  }
  const signOut = nav.findIndex((item) => item.href === '/auth/login')
  const group: NavItem = { label: 'Expenses', icon: Calculator, children: wanted }
  return signOut >= 0 ? [...nav.slice(0, signOut), group, ...nav.slice(signOut)] : [...nav, group]
}

/**
 * Attendance (own check-in / check-out) on every login. A role whose menu already links the
 * team roster keeps it as "Team Attendance" next to its own Attendance.
 */
function ensureAttendanceNav(nav: NavItem[], role: string | undefined): NavItem[] {
  if (NON_EMPLOYEE_NAV_ROLES.has(String(role || ''))) return nav
  const own = '/dashboard/attendance'
  const roster = '/dashboard/employees/attendance'
  const has = (items: NavItem[] | undefined): boolean =>
    (items || []).some((item) => item.href === own || has(item.children))
  const teamLabel = <T extends { label: string; href?: string }>(item: T): T =>
    item.href === roster && item.label === 'Attendance' ? { ...item, label: 'Team Attendance' } : item
  const relabel = (items: NavItem[]): NavItem[] =>
    items.map((item) => ({ ...teamLabel(item), ...(item.children ? { children: item.children.map(teamLabel) } : {}) }))
  let next = relabel(nav)
  const hasRoster = (items: NavItem[] | undefined): boolean =>
    (items || []).some((item) => item.href === roster || hasRoster(item.children))
  // Viewers of other employees' attendance get Team Attendance as well as their own.
  if (TEAM_ATTENDANCE_ROLES.has(String(role || '')) && !hasRoster(next)) {
    const at = next.findIndex((entry) => entry.label === 'Settings' || entry.label === 'Sign out')
    const team: NavItem = { label: 'Team Attendance', icon: Clock, href: roster }
    next = at < 0 ? [...next, team] : [...next.slice(0, at), team, ...next.slice(at)]
  }
  if (has(next)) return next
  const item: NavItem = { label: 'Attendance', icon: Clock, href: own }
  const rosterIndex = next.findIndex((entry) => entry.href === roster)
  const insertAt = rosterIndex >= 0
    ? rosterIndex
    : next.findIndex((entry) => entry.label === 'Settings' || entry.label === 'Sign out')
  return insertAt < 0 ? [...next, item] : [...next.slice(0, insertAt), item, ...next.slice(insertAt)]
}

/**
 * Field Tracking for Admin / Super Admin (or the Field Tracking permission): everyone's GPS day,
 * approvals and approvers. Other team heads get Field Approvals for the people they review.
 */
function ensureTrackingNav(
  nav: NavItem[],
  role: string | undefined,
  permissions: string[] | undefined,
  superAdmin: boolean
): NavItem[] {
  const has = (items: NavItem[] | undefined, href: string): boolean =>
    (items || []).some((item) => item.href === href || has(item.children as NavItem[] | undefined, href))
  if (has(nav, '/dashboard/tracking') || has(nav, '/dashboard/tracking/approvals')) return nav
  const r = String(role || '')
  const admin = superAdmin || r === 'Admin' || r === 'Super Admin' || (permissions || []).includes('tracking.field_days.page.view')
  let entry: NavItem | null = null
  if (admin) {
    entry = {
      label: 'Field Tracking',
      icon: MapPin,
      children: [
        { label: 'Live Locations', href: '/dashboard/tracking/live' },
        { label: 'Field Days', href: '/dashboard/tracking' },
        { label: 'Home Locations', href: '/dashboard/tracking/homes' },
        { label: 'Field Approvals', href: '/dashboard/tracking/approvals' },
        { label: 'Field Approvers', href: '/dashboard/tracking/approvers' },
        { label: 'Distance Exceptions', href: '/dashboard/tracking/distance-exceptions' },
        { label: 'Office Locations', href: '/dashboard/settings/offices' },
      ],
    }
  } else if (TEAM_ATTENDANCE_ROLES.has(r)) {
    entry = {
      label: 'Field Tracking',
      icon: MapPin,
      children: [
        { label: 'Field Approvals', href: '/dashboard/tracking/approvals' },
        { label: 'Distance Exceptions', href: '/dashboard/tracking/distance-exceptions' },
      ],
    }
  } else if (r === 'Finance Manager') {
    entry = { label: 'Distance Exceptions', icon: MapPin, href: '/dashboard/tracking/distance-exceptions' }
  }
  if (!entry) return nav
  const at = nav.findIndex((item) => item.label === 'Settings' || item.label === 'Sign out')
  return at < 0 ? [...nav, entry] : [...nav.slice(0, at), entry, ...nav.slice(at)]
}

/** Coordinator: drop the pages it must not open (see COORDINATOR_HIDDEN_PATHS), and empty groups. */
function hideCoordinatorPages(nav: NavItem[], role: string | undefined): NavItem[] {
  if (role !== 'Coordinator') return nav
  return nav.flatMap((item) => {
    if (item.href && isCoordinatorHiddenPath(role, item.href)) return []
    if (!item.children) return [item]
    const children = item.children.filter((c) => !isCoordinatorHiddenPath(role, c.href))
    return children.length ? [{ ...item, children }] : []
  })
}

/** PJP: Sales, Trainers, managers, Admin and Super Admin plan visits; team heads also see Team PJP. */
function ensurePjpNav(nav: NavItem[], role: string | undefined, superAdmin: boolean): NavItem[] {
  const r = String(role || '')
  const has = (items: NavItem[] | undefined): boolean =>
    (items || []).some((item) => item.href === '/dashboard/pjp' || has(item.children as NavItem[] | undefined))
  if (has(nav) || !(superAdmin || PJP_ROLES.has(r))) return nav
  const team = superAdmin || PJP_TEAM_ROLES.has(r)
  const entry: NavItem = team
    ? {
        label: 'PJP',
        icon: CalendarDays,
        children: [
          { label: 'My PJP', href: '/dashboard/pjp' },
          { label: 'Team PJP', href: '/dashboard/pjp/team' },
        ],
      }
    : { label: 'My PJP', icon: CalendarDays, href: '/dashboard/pjp' }
  const at = nav.findIndex((item) => item.label === 'Settings' || item.label === 'Sign out')
  return at < 0 ? [...nav, entry] : [...nav.slice(0, at), entry, ...nav.slice(at)]
}

/** Finance Manager / HR Manager see the tickets a coordinator assigned to them. */
function ensureAssignedTicketsNav(nav: NavItem[], role: string | undefined): NavItem[] {
  if (!['Finance Manager', 'HR Manager'].includes(String(role || ''))) return nav
  const has = nav.some((item) => item.href === '/dashboard/complaints' || item.children?.some((c) => c.href === '/dashboard/complaints'))
  if (has) return nav
  const entry: NavItem = { label: 'Assigned Tickets', icon: AlertCircle, href: '/dashboard/complaints' }
  const at = nav.findIndex((item) => item.label === 'Settings' || item.label === 'Sign out')
  return at < 0 ? [...nav, entry] : [...nav.slice(0, at), entry, ...nav.slice(at)]
}

function ensureRaiseTicketNav(nav: NavItem[]): NavItem[] {
  const href = '/dashboard/complaints/raise'
  const withoutNestedRaiseTicket = nav.flatMap((item) => {
    if (item.href === href) return []
    if (!item.children) return [item]
    const children = item.children.filter((child) => child.href !== href)
    if (children.length === 0 && item.label === 'View Tickets') return []
    return [{ ...item, children }]
  })

  const item: NavItem = {
    label: 'Raise Ticket',
    icon: AlertCircle,
    href,
  }
  const insertAt = withoutNestedRaiseTicket.findIndex(
    (entry) => entry.label === 'Settings' || entry.label === 'Sign out'
  )
  if (insertAt < 0) return [...withoutNestedRaiseTicket, item]
  return [
    ...withoutNestedRaiseTicket.slice(0, insertAt),
    item,
    ...withoutNestedRaiseTicket.slice(insertAt),
  ]
}

/** Partner accounts are not employees and take no leave. */
const NON_EMPLOYEE_NAV_ROLES = new Set(['Vendor', 'Partner', 'Franchise'])
/** Roles that hold one of the two approvals on a leave (HR Executive views the queue). */
const LEAVE_APPROVER_NAV_ROLES = new Set(['HR Manager', 'HR Executive', 'Admin', 'Super Admin', 'Manager'])
/** Roles that view every leave, read-only. */
const LEAVE_REPORT_NAV_ROLES = new Set(['HR Manager', 'HR Executive', 'Admin', 'Super Admin', 'Coordinator', 'Senior Coordinator'])

/**
 * Leave Management on every employee dashboard: Apply for Leave and My Leaves
 * for everyone, plus the approval queue / report for the roles that use them.
 */
/**
 * Admin approves new employees in the same Employee Verification queue as Super Admin and HR
 * (the old "Employee Requests" page read a different, legacy queue).
 */
/** Old per-status expense links: All My Expenses has the Pending / Completed / Rejected filters. */
const OLD_EXPENSE_LINKS = new Set([
  '/dashboard/expenses/my?view=pending',
  '/dashboard/expenses/my?view=completed',
  '/dashboard/expenses/my?view=rejected',
  '/dashboard/advance/status',
  '/dashboard/reports/contact-queries',
])

/**
 * Same as the app on every login: Expenses = Create Expenses + All My Expenses (filters inside),
 * Advance = Request Advance + Advance History (all requests with status), inside Expenses.
 */
function normalizeExpensesNav(nav: NavItem[]): NavItem[] {
  const cleaned = nav
    .map((item) => {
      const isExpenses =
        item.label === 'Expense' || item.label === 'Expenses' ||
        (item.children || []).some((c) => c.href === '/dashboard/expenses/create')
      if (!item.children) return isExpenses && item.label === 'Expense' ? { ...item, label: 'Expenses' } : item
      const children = item.children
        .filter((c) => !c.href || !OLD_EXPENSE_LINKS.has(c.href))
        .map((c) => (c.href === '/dashboard/expenses/my' ? { ...c, label: 'All My Expenses', href: '/dashboard/expenses/my?view=all' } : c))
      return { ...item, label: isExpenses ? 'Expenses' : item.label, children }
    })
    .filter((item) => item.href || (item.children && item.children.length))
  return ensureChangePasswordNav(mergeAdvanceIntoExpenses(cleaned))
}

/** Change Password under Settings on every login (as in the app). */
function ensureChangePasswordNav(nav: NavItem[]): NavItem[] {
  const href = '/dashboard/settings/password'
  if (nav.some((item) => item.href === href || (item.children || []).some((c) => c.href === href))) return nav
  const link = { label: 'Change Password', href }
  const at = nav.findIndex((item) => item.label === 'Settings')
  if (at >= 0) {
    const settings = nav[at]
    const children = settings.children || (settings.href ? [{ label: 'Settings', href: settings.href, icon: settings.icon }] : [])
    return nav.map((item, i) => (i === at ? { ...item, href: undefined, children: [...children, link] } : item))
  }
  const signOut = nav.findIndex((item) => item.href === '/auth/login')
  const group: NavItem = { label: 'Settings', icon: Settings, children: [link] }
  return signOut >= 0 ? [...nav.slice(0, signOut), group, ...nav.slice(signOut)] : [...nav, group]
}

/** Advance options live inside Expenses, as in the app. */
function mergeAdvanceIntoExpenses(nav: NavItem[]): NavItem[] {
  const advance = nav.find((item) => item.label === 'Advance')
  const expenses = nav.find((item) => item.label === 'Expenses')
  if (!advance?.children?.length || !expenses) return nav
  const expenseChildren = expenses.children || (expenses.href ? [{ label: 'Expenses', href: expenses.href, icon: expenses.icon }] : [])
  const known = new Set(expenseChildren.map((c) => c.href))
  const merged: NavItem = { ...expenses, href: undefined, children: [...expenseChildren, ...advance.children.filter((c) => !known.has(c.href))] }
  return nav.filter((item) => item !== advance).map((item) => (item === expenses ? merged : item))
}

/** Own attendance and pay slips under "My Data", as in the app's More tab. */
function groupMyDataNav(nav: NavItem[], role: string | undefined): NavItem[] {
  if (NON_EMPLOYEE_NAV_ROLES.has(String(role || ''))) return nav
  const OWN = new Set(['/dashboard/attendance', '/dashboard/payslips'])
  const picked: NonNullable<NavItem['children']> = []
  const rest: NavItem[] = []
  for (const item of nav) {
    if (item.href && OWN.has(item.href) && !item.children) {
      picked.push({ label: item.href === '/dashboard/attendance' ? 'Attendance' : 'My Pay Slips', href: item.href, icon: item.icon })
      continue
    }
    if (item.children) {
      const keep = item.children.filter((c) => {
        if (c.href && OWN.has(c.href)) {
          picked.push({ label: c.href === '/dashboard/attendance' ? 'Attendance' : 'My Pay Slips', href: c.href, icon: c.icon })
          return false
        }
        return true
      })
      if (!keep.length && !item.href) continue
      rest.push(keep.length === item.children.length ? item : { ...item, children: keep })
      continue
    }
    rest.push(item)
  }
  if (!picked.length) return nav
  const seen = new Set<string>()
  const children = picked.filter((c) => (c.href && !seen.has(c.href) ? (seen.add(c.href), true) : false))
  const at = rest.findIndex((item) => item.label === 'Settings' || item.label === 'Sign out')
  const myData: NavItem = { label: 'My Data', icon: FolderOpen, children }
  return at < 0 ? [...rest, myData] : [...rest.slice(0, at), myData, ...rest.slice(at)]
}

function ensureEmployeeVerificationNav(nav: NavItem[], role: string | undefined): NavItem[] {
  if (String(role || '') !== 'Admin') return nav
  const href = '/dashboard/employees/verification'
  const has = (items: NavItem[] | undefined): boolean =>
    (items || []).some((item) => item.href === href || has(item.children))
  if (has(nav)) return nav
  const index = nav.findIndex((item) => item.label === 'Users / Employees')
  const link = { label: 'Employee Verification', href }
  if (index < 0) return [...nav, { label: 'Employee Verification', icon: UserCircle2, href }]
  const group = nav[index]
  return nav.map((item, i) => (i === index ? { ...group, children: [...(group.children || []), link] } : item))
}

function ensureLeaveManagementNav(nav: NavItem[], role: string | undefined): NavItem[] {
  const r = String(role || '')
  if (!r || NON_EMPLOYEE_NAV_ROLES.has(r)) return nav

  const wanted: NonNullable<NavItem['children']> = []
  if (LEAVE_APPROVER_NAV_ROLES.has(r)) {
    wanted.push({ label: 'Pending Leaves', href: '/dashboard/leaves/pending', icon: Clock })
  }
  if (LEAVE_REPORT_NAV_ROLES.has(r)) {
    wanted.push({ label: 'Leaves Report', href: '/dashboard/leaves/report', icon: FileText })
  }
  wanted.push(
    { label: 'Apply for Leave', href: '/dashboard/leaves/request', icon: PlusCircle },
    { label: 'My Leaves', href: '/dashboard/leaves/approved', icon: CheckCircle2 },
    { label: 'Holiday Calendar', href: '/dashboard/leaves/holidays', icon: CalendarDays }
  )

  const index = nav.findIndex((item) => item.label === 'Leave Management')
  if (index >= 0) {
    const existing = nav[index]
    // A single-link group (e.g. the Zonal Manager's team leaves) becomes its first child.
    const children = existing.children
      ? [...existing.children]
      : existing.href
        ? [{ label: 'Team Leaves', href: existing.href, icon: Users }]
        : []
    for (const child of wanted) {
      if (!children.some((c) => c.href === child.href)) children.push(child)
    }
    const next = [...nav]
    next[index] = { label: existing.label, icon: existing.icon || CalendarCheck2, children }
    return next
  }

  const item: NavItem = { label: 'Leave Management', icon: CalendarCheck2, children: wanted }
  const insertAt = nav.findIndex(
    (entry) => entry.label === 'Raise Ticket' || entry.label === 'Settings' || entry.label === 'Sign out'
  )
  if (insertAt < 0) return [...nav, item]
  return [...nav.slice(0, insertAt), item, ...nav.slice(insertAt)]
}

function HoverTooltip({ item, pathname, onClose }: { item: NavItem; pathname: string | null; onClose: () => void }) {
  const tooltipRef = useRef<HTMLDivElement>(null)
  const [position, setPosition] = useState({ top: 0, left: 64 })

  useEffect(() => {
    const updatePosition = () => {
      const element = document.querySelector(`[data-item="${item.label}"]`)
      if (element && tooltipRef.current) {
        const rect = element.getBoundingClientRect()
        setPosition({
          top: rect.top,
          left: rect.right + 8
        })
      }
    }

    updatePosition()
    window.addEventListener('scroll', updatePosition, true)
    window.addEventListener('resize', updatePosition)

    return () => {
      window.removeEventListener('scroll', updatePosition, true)
      window.removeEventListener('resize', updatePosition)
    }
  }, [item.label])

  if (!item.children) return null

  return (
    <div
      ref={tooltipRef}
      className="hover-tooltip-container fixed z-[9999] pointer-events-none"
      style={{ top: `${position.top}px`, left: `${position.left}px` }}
      onMouseEnter={() => {}} // Keep tooltip open
      onMouseLeave={onClose}
    >
      <div className="pointer-events-auto bg-white rounded-lg shadow-2xl border border-neutral-200/60 py-2 min-w-[220px] overflow-hidden animate-in fade-in-0 zoom-in-95 slide-in-from-left-2 duration-200">
        <div className="px-3 py-2.5 border-b border-neutral-200/60 bg-neutral-50">
          <div className="text-xs font-semibold text-neutral-900 uppercase tracking-wider">{item.label}</div>
        </div>
        <ul className="py-1">
          {item.children.map((c) => {
            const isActive = isChildRouteActive(pathname, c.href, item.children)
            return (
              <li key={c.label}>
                <Link 
                  href={c.href || '#'}
                  onClick={onClose}
                  className={`flex items-center gap-2.5 text-sm px-3 py-2.5 font-medium transition-all duration-200 rounded-lg relative ${
                    isActive 
                      ? 'bg-neutral-100 text-neutral-900 shadow-sm border border-neutral-300 rounded-lg' 
                      : 'text-neutral-700 hover:bg-neutral-50 hover:text-neutral-900'
                  }`}
                >
                  {isActive && (
                    <div className="absolute inset-0 rounded-lg bg-gradient-to-r from-white/5 to-transparent pointer-events-none" />
                  )}
                  {c.icon && typeof c.icon === 'function' && (
                    <c.icon size={14} className={`flex-shrink-0 relative z-10 ${isActive ? 'text-blue-700' : 'text-neutral-600'}`} />
                  )}
                  <span className="relative z-10">{c.label}</span>
                  {isActive && (
                    <div className="absolute left-0 top-1/2 -translate-y-1/2 w-1 h-6 bg-white rounded-r-full" />
                  )}
                </Link>
              </li>
            )
          })}
        </ul>
      </div>
    </div>
  )
}

const NAV: NavItem[] = [
  { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
  {
    label: 'Clients',
    icon: Truck,
    children: [
      { label: 'Create Sale', href: '/dashboard/dc/create', icon: PlusCircle },
      { label: 'Create DC / Main DCs', href: '/dashboard/dc/grid', icon: PlusCircle },
      { label: 'All Created DCs', href: '/dashboard/dc/admin/my', icon: FileText },
      { label: 'Closed Sales', href: '/dashboard/dc/closed', icon: CheckCircle2 },
      { label: 'Saved DC', href: '/dashboard/dc/saved', icon: Save },
      { label: 'Pending DC', href: '/dashboard/dc/pending', icon: Clock },
      { label: 'EMP DC', href: '/dashboard/dc/emp', icon: UserCircle2 },
    ],
  },
  {
    label: 'Users / Employees',
    icon: Users,
    children: [
      { label: 'Assign Managers', href: '/dashboard/executive-managers' },
      { label: 'New Employee', href: '/dashboard/employees/new' },
      { label: 'Active Employees', href: '/dashboard/employees/active' },
      { label: 'Inactive Employees', href: '/dashboard/employees/inactive' },
      { label: 'Employee Verification', href: '/dashboard/employees/verification' },
      { label: 'Assign Areas', href: '/dashboard/executives/assign-areas' },
      { label: 'Zones & Clusters', href: '/dashboard/employees/zones', icon: Database },
      { label: 'Move Schools', href: '/dashboard/employees/move-schools', icon: Database },
      { label: 'Cluster Schools', href: '/dashboard/employees/cluster-schools', icon: Database },
      { label: 'Chain', href: '/dashboard/employees/chain' },
      { label: 'Payroll', href: '/dashboard/employees/payroll' },
      { label: 'Salary', href: '/dashboard/employees/salary' },
      { label: 'Pay Slips', href: '/dashboard/employees/payslips' },
      { label: 'Employee History', href: '/dashboard/employees/history' },
    ],
  },
  {
    label: 'Zonal Managers',
    icon: Shield,
    children: [
      { label: 'All Managers', href: '/dashboard/executive-managers' },
      { label: 'Create Manager', href: '/dashboard/executive-managers/new' },
      { label: 'BDEs', href: '/dashboard/executive-managers/executives' },
    ],
  },
  {
    label: 'Hierarchy',
    icon: Building2,
    children: [{ label: 'Assign Hierarchy', href: '/dashboard/hierarchy' }],
  },
  {
    label: 'Zones & Targets',
    icon: MapPin,
    children: [
      { label: 'Move Zone', href: '/dashboard/coordinator-zones' },
      { label: 'Team Targets', href: '/dashboard/targets/team' },
    ],
  },
  {
    label: 'Product Managers',
    icon: Package,
    children: [{ label: 'Assign Products', href: '/dashboard/product-managers' }],
  },
  {
    label: 'Leave Management',
    icon: CalendarCheck2,
    children: [
      { label: 'Pending Leaves', href: '/dashboard/leaves/pending', icon: Clock },
      { label: 'Leaves Report', href: '/dashboard/leaves/report', icon: FileText },
    ],
  },
  {
    label: 'Trainings & Services',
    icon: GraduationCap,
    children: [
      { label: 'Add Trainer', href: '/dashboard/training/trainers/new' },
      { label: 'Active Trainers', href: '/dashboard/training/trainers/active' },
      { label: 'Trainers Dashboard', href: '/dashboard/training/dashboard' },
      { label: 'Training Requests', href: '/dashboard/training/requests' },
      { label: 'Trainings List', href: '/dashboard/training/list' },
      { label: 'Services List', href: '/dashboard/training/services' },
      { label: 'Inactive Trainers', href: '/dashboard/training/trainers/inactive' },
    ],
  },
  {
    label: 'View Tickets',
    icon: AlertCircle,
    children: [
      { label: 'All Tickets', href: '/dashboard/complaints' },
      { label: 'Solved Tickets', href: '/dashboard/complaints/solved' },
      { label: 'Pending Tickets', href: '/dashboard/complaints/pending' },
    ],
  },
  {
    label: 'Warehouse',
    icon: Boxes,
    children: [
      { label: 'Inventory Items', href: '/dashboard/warehouse/inventory-items' },
      { label: 'Stock', href: '/dashboard/warehouse/stock' },
      { label: 'DC @ Warehouse', href: '/dashboard/warehouse/dc-at-warehouse' },
      { label: 'Completed DC', href: '/dashboard/warehouse/completed-dc' },
      { label: 'Hold DC', href: '/dashboard/warehouse/hold-dc' },
      { label: 'DC listed', href: '/dashboard/warehouse/dc-listed' },
      { label: 'Search DC', href: '/dashboard/warehouse/search-dc', adminOnly: true },
    ],
  },
  {
    label: 'Stock Returns',
    icon: RefreshCw,
    children: [
      { label: 'Employee Returns List', href: '/dashboard/returns/employees' },
      { label: 'Warehouse Returns List', href: '/dashboard/returns/warehouse' },
      { label: 'Returns Reconciliation', href: '/dashboard/returns/admin', adminOnly: true },
    ],
  },
  {
    label: 'Payments',
    icon: CreditCard,
    children: [
      { label: 'Pending Payments', href: '/dashboard/payments' },
      { label: 'Add Payment', href: '/dashboard/payments/add-payment' },
      { label: 'Payments Done', href: '/dashboard/payments/done' },
      { label: 'Transaction Report', href: '/dashboard/payments/transaction-report' },
      { label: 'Approval Pending Cash', href: '/dashboard/payments/approval-pending-cash' },
      { label: 'Approval Pending Cheques', href: '/dashboard/payments/approval-pending-cheques' },
      { label: 'Approved Payments', href: '/dashboard/payments/approved-payments' },
      { label: 'HOLD Payments', href: '/dashboard/payments/hold-payments' },
    ],
  },
  {
    label: 'Expenses',
    icon: Calculator,
    children: [
      { label: 'Pending Expenses List', href: '/dashboard/expenses/pending' },
      { label: 'Finance Approved Exp List', href: '/dashboard/expenses/finance-pending' },
    ],
  },
  {
    label: 'Reports',
    icon: BarChart3,
    children: [
      { label: 'Leads Report', href: '/dashboard/reports/leads' },
      { label: 'Sales Visit Report', href: '/dashboard/reports/sales-visit' },
      { label: 'Employee Track Report', href: '/dashboard/reports/employee-track' },
      { label: 'Change Logs Report', href: '/dashboard/reports/change-logs' },
      { label: 'Stock Report', href: '/dashboard/reports/stock' },
      { label: 'DC Report', href: '/dashboard/reports/dc' },
      { label: 'Returns Report', href: '/dashboard/reports/returns' },
      { label: 'All Expenses Report', href: '/dashboard/reports/expenses' },
      { label: 'Training & Service Report', href: '/dashboard/reports/training-service' },
      { label: 'Operational Reports', href: '/dashboard/reports/operational' },
    ],
  },
  {
    label: 'Products',
    icon: Package,
    children: [
      { label: 'All Products', href: '/dashboard/products', icon: Database },
      { label: 'Add New Product', href: '/dashboard/products/new', icon: PlusCircle },
    ],
  },
  {
    label: 'Vendor',
    icon: Building2,
    children: [
      { label: 'Vendors', href: '/dashboard/products/vendors' },
      { label: 'Stocks', href: '/dashboard/stocks' },
      { label: 'My DCs', href: '/dashboard/dcs' },
    ],
  },
  {
    label: 'Settings',
    icon: Settings,
    children: [
      { label: 'Change Password', href: '/dashboard/settings/password' },
      { label: 'App Dashboard Data Upload', href: '/dashboard/settings/upload' },
      { label: 'SMS', href: '/dashboard/settings/sms' },
      { label: 'DB Backup', href: '/dashboard/settings/backup' },
      { label: 'Expense policy', href: '/dashboard/settings/expenses', adminOnly: true },
      { label: 'Office Locations', href: '/dashboard/settings/offices', adminOnly: true },
    ],
  },
  { label: 'Sign out', icon: LogOut, href: '/auth/login' },
]

const RBAC_MODULE_ICONS: Record<string, typeof LayoutDashboard> = {
  advance: CreditCard,
  finance: Landmark,
  dashboard: LayoutDashboard,
  clients: Truck,
  leads: TrendingUp,
  employees: Users,
  leaves: CalendarCheck2,
  training: GraduationCap,
  warehouse: Boxes,
  returns: RefreshCw,
  payments: CreditCard,
  expenses: Calculator,
  reports: BarChart3,
  products: Package,
  settings: Settings,
  executive_managers: Users,
  samples: Package,
  vendor: Building2,
}

function filterNavByPermissions(
  nav: NavItem[],
  user: { permissions?: string[]; role?: string; isSuperAdmin?: boolean; rbacEnabled?: boolean } | null
): NavItem[] {
  return nav
    .map((item) => {
      if (item.href === '/auth/login') return item
      if (item.children?.length) {
        const children = item.children.filter((c) => canAccessHref(user as any, c.href))
        if (children.length === 0) return null
        return { ...item, children }
      }
      if (item.href && !canAccessHref(user as any, item.href)) return null
      return item
    })
    .filter((x): x is NavItem => x !== null)
}

function rbacBuiltToNavItems(built: BuiltRbacNavItem[]): NavItem[] {
  return built.map((item) => {
    const icon = RBAC_MODULE_ICONS[item.module] || LayoutDashboard
    if (item.href) {
      return { label: item.label, href: item.href, icon }
    }
    return {
      label: item.label,
      icon,
      children: item.children?.map((c) => ({ label: c.label, href: c.href })) || [],
    }
  })
}

const ASSIGN_MANAGERS_HREF = '/dashboard/executive-managers'
const ASSIGN_MANAGERS_NAV = { label: 'Assign Managers', href: ASSIGN_MANAGERS_HREF }

const SUPERADMIN_HIDDEN_TRAINING_LABELS = new Set([
  'Add Trainer',
  'Active Trainers',
  'Trainers Dashboard',
  'Inactive Trainers',
])

const SUPERADMIN_HIDDEN_TRAINING_HREFS = new Set([
  '/dashboard/training/trainers/new',
  '/dashboard/training/trainers/active',
  '/dashboard/training/dashboard',
  '/dashboard/training',
  '/dashboard/training/trainers/inactive',
])

/** Super Admin: hide trainer-admin pages from Trainings & Services. */
function applySuperAdminTrainingNav(nav: NavItem[]): NavItem[] {
  return nav
    .map((item) => {
      if (item.label !== 'Trainings & Services' || !item.children) return item
      const children = item.children.filter((child) => {
        const href = (child.href || '').replace(/\/$/, '')
        if (SUPERADMIN_HIDDEN_TRAINING_LABELS.has(child.label)) return false
        if (SUPERADMIN_HIDDEN_TRAINING_HREFS.has(href)) return false
        return true
      })
      return { ...item, children }
    })
    .filter((item) => item.label !== 'Trainings & Services' || (item.children && item.children.length > 0))
}

/** Super Admin: drop Executive Managers section; surface Assign Managers under Users / Employees. */
function applySuperAdminExecutiveManagersNav(nav: NavItem[]): NavItem[] {
  const withoutEmSection = nav.filter((item) => item.label !== 'Zonal Managers')

  return withoutEmSection.map((item) => {
    if (item.label !== 'Users / Employees' || !item.children) return item

    const cleaned = item.children.filter((c) => {
      const href = c.href || ''
      if (href === ASSIGN_MANAGERS_HREF) return false
      if (href === '/dashboard/executive-managers/new') return false
      if (href === '/dashboard/executive-managers/executives') return false
      if (c.label === 'All Managers' || c.label === 'Assign Managers') return false
      if (c.label === 'Create Manager' || c.label === 'BDEs') return false
      return true
    })

    return {
      ...item,
      children: [ASSIGN_MANAGERS_NAV, ...cleaned],
    }
  })
}

/** Super Admin: Settings must be last nav section, immediately before Sign out. */
function applySuperAdminNavOrder(nav: NavItem[]): NavItem[] {
  const isSignOut = (item: NavItem) =>
    item.label === 'Sign out' || item.href === '/auth/login'
  const settings = nav.filter((item) => item.label === 'Settings')
  const signOut = nav.filter(isSignOut)
  const rest = nav.filter((item) => item.label !== 'Settings' && !isSignOut(item))
  return [...rest, ...settings, ...signOut]
}

const VENDOR_MASTER_HREF = '/dashboard/products/vendors'

const VENDOR_SECTION_CHILDREN: { label: string; href: string }[] = [
  { label: 'Vendors', href: VENDOR_MASTER_HREF },
  { label: 'Stocks', href: '/dashboard/stocks' },
  { label: 'My DCs', href: '/dashboard/dcs' },
]

function isVendorMasterNavChild(child: { label?: string; href?: string }) {
  const href = (child.href || '').replace(/\/$/, '')
  if (href === VENDOR_MASTER_HREF) return true
  return child.label === 'Vendor' || child.label === 'Vendors' || child.label === 'Partner'
}

/** Keep vendor master, Stocks, and My DCs in the Vendor section — never nested under Products. */
function applyVendorSectionNav(nav: NavItem[]): NavItem[] {
  const withoutProductsVendor = nav.map((item) => {
    if (item.label !== 'Products' || !item.children) return item
    return {
      ...item,
      children: item.children.filter((child) => !isVendorMasterNavChild(child)),
    }
  })

  const existingVendor = withoutProductsVendor.find((item) => item.label === 'Vendor')
  const seen = new Set<string>()
  const children: { label: string; href: string }[] = []

  const addChild = (label: string, href: string) => {
    const key = href.replace(/\/$/, '')
    if (!key || seen.has(key)) return
    seen.add(key)
    children.push({ label, href })
  }

  for (const child of VENDOR_SECTION_CHILDREN) {
    addChild(child.label, child.href)
  }
  for (const child of existingVendor?.children || []) {
    if (child.href) addChild(child.label, child.href)
  }
  if (existingVendor?.href) {
    addChild(existingVendor.label === 'Vendor' ? 'Vendors' : existingVendor.label, existingVendor.href)
  }

  const vendorItem: NavItem = {
    label: 'Vendor',
    icon: Building2,
    children,
  }

  const withoutVendorSection = withoutProductsVendor.filter((item) => item.label !== 'Vendor')
  const productsIdx = withoutVendorSection.findIndex((item) => item.label === 'Products')
  if (productsIdx >= 0) {
    withoutVendorSection.splice(productsIdx + 1, 0, vendorItem)
  } else {
    withoutVendorSection.push(vendorItem)
  }
  return withoutVendorSection
}

/** BDE: My Schools is its own tab below Leads, one list per school status (same as the app). */
const MY_SCHOOLS_GROUP: NavItem = {
  label: 'My Schools',
  icon: Building2,
  children: [
    { label: 'Leads', href: '/dashboard/leads/my-schools?tag=Lead', icon: TrendingUp },
    { label: 'PO Dropped', href: '/dashboard/leads/my-schools?tag=PO%20Dropped', icon: FileText },
    { label: 'DC Dropped', href: '/dashboard/leads/my-schools?tag=DC%20Dropped', icon: Truck },
    { label: 'Clients for Renewal', href: '/dashboard/leads/my-schools?tag=Client%20for%20Renewal', icon: RefreshCw },
    { label: 'Renewed', href: '/dashboard/leads/my-schools?tag=Renewed', icon: CheckCircle2 },
  ],
}

/** Executive: preferred sidebar order; Settings, then Sign out. */
function applyExecutiveSidebarOrder(nav: NavItem[]): NavItem[] {
  const preferred = [
    'Dashboard',
    'DC',
    'Clients',
    'Leads',
    'My Schools',
    'Leave Management',
    'Stock Returns',
    'Payments',
    'Expenses',
    'Training',
    'View Tickets',
    'Settings',
  ] as const

  const isSignOut = (item: NavItem) =>
    item.label === 'Sign out' || item.href === '/auth/login'

  const byLabel = new Map<string, NavItem>()
  for (const item of nav) {
    if (isSignOut(item)) continue
    byLabel.set(item.label, item)
  }

  // Existing Executive leave menu may be labeled "My Leaves"
  if (!byLabel.has('Leave Management') && byLabel.has('My Leaves')) {
    const leaves = byLabel.get('My Leaves')!
    byLabel.set('Leave Management', { ...leaves, label: 'Leave Management' })
    byLabel.delete('My Leaves')
  }

  // Executive DC: only BDE-owned actions. Closed Sales belongs to Coordinator and
  // Pending DC belongs to Senior Coordinator, so those queues stay hidden here.
  byLabel.set('DC', {
    label: 'DC',
    icon: Truck,
    children: [
      { label: 'Create Sale', href: '/dashboard/dc/create', icon: PlusCircle },
      { label: 'Emp DC', href: '/dashboard/dc/emp', icon: UserCircle2 },
    ],
  })

  // Executive Clients: client work, including renewals.
  byLabel.set('Clients', {
    label: 'Clients',
    icon: Users,
    children: [
      { label: 'My Orders', href: '/dashboard/dc/client-dc?view=orders', icon: FileText },
          { label: 'My Clients', href: '/dashboard/dc/client-dc?view=clients', icon: Users },
      { label: 'Renewal', href: '/dashboard/leads/renewal', icon: RefreshCw },
      { label: 'Term-Wise DC', href: '/dashboard/dc/client-dc/term-wise', icon: FileText },
    ],
  })
  // My Clients must not remain as a separate top-level item
  byLabel.delete('My Clients')

  // Leads: the same options as the app (My Schools, School Visits, Sales Collateral).
  byLabel.set('Leads', {
    label: 'Leads',
    icon: TrendingUp,
    children: [
        { label: 'Add Lead', href: '/dashboard/leads/add', icon: PlusCircle },
        { label: 'Followup Leads', href: '/dashboard/leads/followup', icon: Phone },
        { label: 'School Visits', href: '/dashboard/visits', icon: MapPin },
        { label: 'Demo Videos', href: '/dashboard/collateral', icon: FileText },
    ],
  })
  byLabel.set('My Schools', MY_SCHOOLS_GROUP)
  // Samples are requested inside Emp DC; no separate Request Samples menu.
  byLabel.delete('Samples')

  if (!byLabel.has('Settings')) {
    byLabel.set('Settings', {
      label: 'Settings',
      icon: Settings,
      children: [{ label: 'Change Password', href: '/dashboard/settings/password' }],
    })
  }

  const ordered: NavItem[] = []
  const used = new Set<string>()
  for (const label of preferred) {
    const item = byLabel.get(label)
    if (item) {
      ordered.push(item)
      used.add(label)
    }
  }

  // Keep any other existing Executive items except My Leaves / top-level My Clients
  for (const [label, item] of byLabel) {
    if (!used.has(label) && label !== 'My Leaves' && label !== 'My Clients') {
      ordered.push(item)
    }
  }

  const withoutSettings = ordered.filter((item) => item.label !== 'Settings')
  const settings = byLabel.get('Settings')
  const signOut = nav.filter(isSignOut)

  return [...withoutSettings, ...(settings ? [settings] : []), ...signOut]
}

/** Role-specific links (e.g. executive-manager dashboard) not in the RBAC catalog. */
function extractExtraNavItems(
  nav: NavItem[],
  user: { permissions?: string[]; isSuperAdmin?: boolean } | null,
  catalogHrefs: Set<string>
): NavItem[] {
  const extras: NavItem[] = []
  for (const item of nav) {
    if (item.href === '/auth/login') continue
    if (item.children?.length) {
      const children = item.children.filter(
        (c) =>
          c.href &&
          !catalogHrefs.has(c.href) &&
          canAccessHref(user as any, c.href)
      )
      if (children.length > 0) {
        extras.push({ ...item, children })
      }
      continue
    }
    if (
      item.href &&
      !catalogHrefs.has(item.href) &&
      canAccessHref(user as any, item.href)
    ) {
      extras.push(item)
    }
  }
  return extras
}

/** Merge extras into same-label sections so React keys stay unique and toggles work. */
function mergeNavExtras(base: NavItem[], extras: NavItem[]): NavItem[] {
  const result: NavItem[] = base.map((item) => ({
    ...item,
    children: item.children ? [...item.children] : undefined,
  }))

  for (const extra of extras) {
    const idx = result.findIndex((item) => item.label === extra.label)
    if (idx >= 0) {
      const existing = result[idx]
      if (extra.children?.length) {
        const seen = new Set((existing.children || []).map((c) => c.href).filter(Boolean))
        const mergedChildren = [
          ...(existing.children || []),
          ...extra.children.filter((c) => c.href && !seen.has(c.href)),
        ]
        result[idx] = { ...existing, children: mergedChildren, icon: existing.icon || extra.icon }
      } else if (extra.href && !existing.href && !existing.children?.length) {
        result[idx] = { ...existing, href: extra.href, icon: existing.icon || extra.icon }
      }
      continue
    }
    result.push(extra)
  }

  return result
}

export function Sidebar() {
  const router = useRouter()
  const pathname = usePathname()
  const [open, setOpen] = useState<Record<string, boolean>>({})
  const [user, setUser] = useState<{ _id?: string; name?: string; email?: string; role?: string } | null>(null)
  const { sidebarOpen, setSidebarOpen, toggleSidebar: toggleSidebarContext } = useSidebar()
  const [hoveredItem, setHoveredItem] = useState<string | null>(null)
  const { user: permUser, rbacActive, permissionsReady } = usePermissions()
  const [mounted, setMounted] = useState(false)

  // Load sidebar state from localStorage
  useEffect(() => {
    if (typeof window !== 'undefined') {
      try {
        const raw = localStorage.getItem('authUser')
        if (raw) setUser(JSON.parse(raw))
        // Do not restore every previously expanded section — that left many sections
        // stuck open and made others hard to reach. Route auto-expand handles the active one.
      } catch {}
      setMounted(true)
    }
  }, [])

  const isEmployee = ['Executive', 'Sales BDE', 'Employee', 'BDE'].includes(String(user?.role || ''))
  const isManager = user?.role === 'Manager'
  const isCoordinator = user?.role === 'Coordinator'
  const isSeniorCoordinator = user?.role === 'Senior Coordinator'
  const isExecutiveManager = user?.role === 'Executive Manager'
  const isRegionalManager = user?.role === 'Regional Manager'
  const isRegionalHead = user?.role === 'Regional Head'
  const isNationalHead = user?.role === 'National Head'
  const isHierarchyRole = isRegionalManager || isRegionalHead || isNationalHead
  const isExecutive = ['Executive', 'Sales BDE', 'Employee', 'BDE'].includes(String(user?.role || ''))
  const isTrainer = user?.role === 'Trainer'
  const isWarehouseExecutive = user?.role === 'Warehouse Executive'
  const isWarehouseManager = user?.role === 'Warehouse Manager'
  const isPartner = user?.role === 'Partner'
  const isHrManager = user?.role === 'HR Manager'
  const isHrExecutive = user?.role === 'HR Executive'
  const isOfficeTeam = user?.role === 'Office Team'

  // Executive leave items are included in the Executive sidebar as Leave Management
  let finalNav: NavItem[] = []
  if (isHrManager || isHrExecutive) {
    finalNav = [
      { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
      {
        label: 'Users / Employees',
        icon: Users,
        children: [
          { label: 'New Employee', href: '/dashboard/employees/new' },
          { label: 'Employee Approval Status', href: '/dashboard/employees/verification' },
          { label: 'Active Employees', href: '/dashboard/employees/active' },
          { label: 'Inactive Employees', href: '/dashboard/employees/inactive' },
          { label: 'Attendance', href: '/dashboard/employees/attendance' },
          ...(!isHrExecutive
            ? [
                { label: 'Payroll', href: '/dashboard/employees/payroll' },
                { label: 'Salary', href: '/dashboard/employees/salary' },
                { label: 'Pay Slips', href: '/dashboard/employees/payslips' },
              ]
            : []),
          { label: 'Employee History', href: '/dashboard/employees/history' },
        ],
      },
      {
        label: 'Leave Management',
        icon: CalendarCheck2,
        children: [
          { label: 'Pending Leaves', href: '/dashboard/leaves/pending', icon: Clock },
          { label: 'Leaves Report', href: '/dashboard/leaves/report', icon: FileText },
          { label: 'Leave Request', href: '/dashboard/leaves/request', icon: PlusCircle },
          { label: 'My Leaves', href: '/dashboard/leaves/approved', icon: CheckCircle2 },
          { label: 'Holiday Calendar', href: '/dashboard/leaves/holidays', icon: CalendarDays },
        ],
      },
      {
        label: 'Expenses',
        icon: Calculator,
        children: [
          { label: 'Create Expenses', href: '/dashboard/expenses/create', icon: PlusCircle },
          { label: 'Pending Expenses', href: '/dashboard/expenses/my?view=pending', icon: Clock },
          { label: 'Completed Expenses', href: '/dashboard/expenses/my?view=completed', icon: CheckCircle2 },
          { label: 'Rejected Expenses', href: '/dashboard/expenses/my?view=rejected', icon: XCircle },
          { label: 'All My Expenses', href: '/dashboard/expenses/my?view=all', icon: History },
        ],
      },
      {
        label: 'Raise Ticket',
        icon: AlertCircle,
        href: '/dashboard/complaints/raise',
      },
      {
        label: 'Settings',
        icon: Settings,
        children: [{ label: 'Change Password', href: '/dashboard/settings/password' }],
      },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isEmployee) {
    finalNav = [
      { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
      {
        label: 'Clients',
        icon: Users,
        children: [
          { label: 'My Orders', href: '/dashboard/dc/client-dc?view=orders', icon: FileText },
          { label: 'My Clients', href: '/dashboard/dc/client-dc?view=clients', icon: Users },
          { label: 'Renewal', href: '/dashboard/leads/renewal', icon: RefreshCw },
          { label: 'Term-Wise DC', href: '/dashboard/dc/client-dc/term-wise', icon: FileText },
        ],
      },
      {
        label: 'Leads',
        icon: TrendingUp,
        children: [
            { label: 'Add Lead', href: '/dashboard/leads/add', icon: PlusCircle },
            { label: 'Followup Leads', href: '/dashboard/leads/followup', icon: Phone },
            { label: 'School Visits', href: '/dashboard/visits', icon: MapPin },
            { label: 'Demo Videos', href: '/dashboard/collateral', icon: FileText },
        ],
      },
      MY_SCHOOLS_GROUP,
      {
        label: 'Leave Management',
        icon: CalendarCheck2,
        children: [
          { label: 'Leave Request', href: '/dashboard/leaves/request', icon: PlusCircle },
          { label: 'Leaves', href: '/dashboard/leaves/approved', icon: CheckCircle2 },
          { label: 'Holiday Calendar', href: '/dashboard/leaves/holidays', icon: CalendarDays },
          { label: 'My Pay Slips', href: '/dashboard/payslips', icon: FileText },
        ],
      },
      {
        label: 'Stock Returns',
        icon: RefreshCw,
        href: '/dashboard/returns/executive',
      },
      {
        label: 'Payments',
        icon: CreditCard,
        children: [
          { label: 'Pending Payments', href: '/dashboard/payments', icon: Clock },
          { label: 'Add Payment', href: '/dashboard/payments/add-payment', icon: PlusCircle },
          { label: 'Payments Done', href: '/dashboard/payments/done', icon: CheckCircle2 },
        ],
      },
      {
        label: 'Expenses',
        icon: Calculator,
        children: [
          { label: 'Create Expenses', href: '/dashboard/expenses/create', icon: PlusCircle },
          { label: 'Pending Expenses', href: '/dashboard/expenses/my?view=pending', icon: Clock },
          { label: 'Completed Expenses', href: '/dashboard/expenses/my?view=completed', icon: CheckCircle2 },
          { label: 'Rejected Expenses', href: '/dashboard/expenses/my?view=rejected', icon: XCircle },
          { label: 'All My Expenses', href: '/dashboard/expenses/my?view=all', icon: History },
        ],
      },
      {
        label: 'Training',
        icon: GraduationCap,
        children: [
          { label: 'Training Request', href: '/dashboard/training/request', icon: PlusCircle },
          { label: 'School Trainings', href: '/dashboard/training/school-trainings', icon: CheckCircle2 },
        ],
      },
      { label: 'My Targets', icon: TrendingUp, href: '/dashboard/targets/my' },
      {
        label: 'View Tickets',
        icon: AlertCircle,
        children: [
          { label: 'Raise Ticket', href: '/dashboard/complaints/raise', icon: PlusCircle },
        ],
      },
      {
        label: 'Settings',
        icon: Settings,
        children: [
          { label: 'Change Password', href: '/dashboard/settings/password' },
        ],
      },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isManager) {
    finalNav = [
      { label: 'My Products', icon: LayoutDashboard, href: '/dashboard/product-manager' },
      { label: 'Employee Verification', icon: UserCircle2, href: '/dashboard/employees/verification' },
      {
        label: 'Settings',
        icon: Settings,
        children: [{ label: 'Change Password', href: '/dashboard/settings/password' }],
      },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isCoordinator) {
    // For Coordinator role, only show: Dashboard, Clients, Trainings & Services, Warehouse, Payments, Reports, Settings, Sign out
    // (no Users / Employees: the Coordinator does not manage the employee list)
    const allowedMenuItems = ['Dashboard', 'Clients', 'Trainings & Services', 'View Tickets', 'Warehouse', 'Payments', 'Reports', 'Settings', 'Sign out']
    finalNav = NAV.filter(item => allowedMenuItems.includes(item.label))
      .map(item => {
        if (item.label === 'Clients' && item.children) {
          return {
            ...item,
            children: item.children.filter(child => !child.adminOnly),
          }
        }
        // Filter Trainings & Services menu items to exclude "Add Trainer" for Coordinator
        if (item.label === 'Trainings & Services' && item.children) {
          return {
            ...item,
            children: item.children.filter(child => 
              child.label !== 'Add Trainer'
            )
          }
        }
        // Filter Warehouse menu items to show "DC @ Warehouse", "Completed DC", "DC listed", and "Hold DC" for Coordinator
        if (item.label === 'Warehouse' && item.children) {
          const allowedWarehouseItems = ['DC @ Warehouse', 'Completed DC', 'DC listed', 'Hold DC']
          return {
            ...item,
            children: item.children.filter(child => 
              allowedWarehouseItems.includes(child.label)
            )
          }
        }
        // Filter Payments menu items to exclude "Add Payment" and "HOLD Payments" for Coordinator
        if (item.label === 'Payments' && item.children) {
          return {
            ...item,
            children: item.children.filter(child => 
              child.label !== 'Add Payment' && child.label !== 'HOLD Payments'
            )
          }
        }
        // Filter Reports menu items to only show: Leads, DC, Returns, All Expenses for Coordinator
        if (item.label === 'Reports' && item.children) {
          const allowedReportItems = ['Operational Reports', 'Leads Report', 'DC Report', 'Returns Report', 'All Expenses Report']
          return {
            ...item,
            children: item.children.filter(child => 
              allowedReportItems.includes(child.label)
            )
          }
        }
        return item
      })
    finalNav.splice(1, 0, { label: 'My Zones', icon: MapPin, href: '/dashboard/coordinator-zones/my' })
  } else if (isSeniorCoordinator) {
    // Senior Coordinator: only Dashboard, Clients (non-admin pages), Warehouse (all pages), Settings, Sign out.
    // Reports, Payments, Training & Services, Users/Employees are removed.
    const allowedMenuItems = ['Dashboard', 'Clients', 'Warehouse', 'Settings', 'Sign out']
    finalNav = NAV.filter(item => allowedMenuItems.includes(item.label)).map(item => {
      if (item.label === 'Clients' && item.children) {
        return {
          ...item,
          children: item.children.filter(child => !child.adminOnly),
        }
      }
      return item
    })
    finalNav.splice(1, 0, { label: 'My Zones', icon: MapPin, href: '/dashboard/coordinator-zones/my' })
  } else if (isExecutiveManager) {
    // Zonal Managers need the same day-to-day DC, client, and lead workspaces
    // as the BDEs they supervise, in addition to their approval queues.
    // Get the manager's own ID from user data (we'll need to store it in auth)
    finalNav = [
      {
        label: 'My Dashboard',
        icon: LayoutDashboard,
        href: `/dashboard/executive-managers/${user?._id || ''}/dashboard`,
      },
      {
        label: 'BDEs',
        icon: Users,
        href: '/dashboard/executive-managers/executives',
      },
      {
        label: 'Employee Verification',
        icon: UserCircle2,
        href: '/dashboard/employees/verification',
      },
      {
        label: 'DC',
        icon: Truck,
        children: [
          { label: 'Create Sale', href: '/dashboard/dc/create', icon: PlusCircle },
          { label: 'Emp DC', href: '/dashboard/dc/emp', icon: UserCircle2 },
        ],
      },
      {
        label: 'Clients',
        icon: Users,
        children: [
          { label: 'My Orders', href: '/dashboard/dc/client-dc?view=orders', icon: FileText },
          { label: 'My Clients', href: '/dashboard/dc/client-dc?view=clients', icon: Users },
          { label: 'Renewal', href: '/dashboard/leads/renewal', icon: RefreshCw },
          { label: 'Term-Wise DC', href: '/dashboard/dc/client-dc/term-wise', icon: FileText },
          { label: 'Closed Sales', href: '/dashboard/dc/closed', icon: CheckCircle2 },
          { label: 'PO Edit Request', href: '/dashboard/clients/closed-sales', icon: CheckCircle2 },
        ],
      },
      {
        label: 'Leads',
        icon: TrendingUp,
        children: [
          { label: 'Add Lead', href: '/dashboard/leads/add', icon: PlusCircle },
          { label: 'Followup Leads', href: '/dashboard/leads/followup', icon: Phone },
        ],
      },
      {
        label: 'Expenses',
        icon: Calculator,
        children: [
          { label: 'Create Expenses', href: '/dashboard/expenses/create', icon: PlusCircle },
          { label: 'My Pending Expenses', href: '/dashboard/expenses/my?view=pending', icon: Clock },
          { label: 'My Completed Expenses', href: '/dashboard/expenses/my?view=completed', icon: CheckCircle2 },
          { label: 'My Rejected Expenses', href: '/dashboard/expenses/my?view=rejected', icon: XCircle },
          { label: 'All My Expenses', href: '/dashboard/expenses/my?view=all', icon: History },
          { label: 'Team Expenses to Approve', href: '/dashboard/expenses/executive-manager-pending', icon: Clock },
          { label: 'Team Approved / Rejected', href: '/dashboard/expenses/executive-manager-pending?tab=decided', icon: CheckCircle2 },
        ],
      },
      {
        label: 'Leave Management',
        icon: CalendarCheck2,
        href: `/dashboard/executive-managers/${user?._id || ''}/leaves`,
      },
      { label: 'Attendance', icon: Clock, href: '/dashboard/employees/attendance' },
      { label: 'Team Targets', icon: TrendingUp, href: '/dashboard/targets/team' },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isHierarchyRole) {
    const home =
      (isRegionalManager && `/dashboard/hierarchy/regional-manager/${user?._id || ''}`) ||
      (isRegionalHead && `/dashboard/hierarchy/regional-head/${user?._id || ''}`) ||
      `/dashboard/hierarchy/national-head/${user?._id || ''}`
    finalNav = [
      { label: 'My Dashboard', icon: LayoutDashboard, href: home },
      { label: 'Attendance', icon: Clock, href: '/dashboard/employees/attendance' },
      { label: 'Team Targets', icon: TrendingUp, href: '/dashboard/targets/team' },
      {
        label: 'Settings',
        icon: Settings,
        children: [{ label: 'Change Password', href: '/dashboard/settings/password' }],
      },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isTrainer) {
    // For Trainer role, show only specified menu items
    finalNav = [
      { label: 'My Dashboard', icon: LayoutDashboard, href: '/dashboard' },
      // Same as the app: one Training & Services group.
      {
        label: 'Training & Services',
        icon: GraduationCap,
        children: [
          { label: 'My Schools', href: '/dashboard/training/trainer/my', icon: Building2 },
          { label: 'Completed Training & Services', href: '/dashboard/training/trainer/completed', icon: CheckCircle2 },
          { label: 'Training Request', href: '/dashboard/training/request', icon: PlusCircle },
        ],
      },
      {
        label: 'Expenses',
        icon: Calculator,
        children: [
          { label: 'Create Expenses', href: '/dashboard/expenses/create', icon: PlusCircle },
          { label: 'All My Expenses', href: '/dashboard/expenses/my?view=all', icon: History },
        ],
      },
      {
        label: 'Leave Management',
        icon: CalendarCheck2,
        children: [
          { label: 'Apply for Leave', href: '/dashboard/leaves/request', icon: PlusCircle },
          { label: 'My Leaves', href: '/dashboard/leaves/approved', icon: CheckCircle2 },
          { label: 'Holiday Calendar', href: '/dashboard/leaves/holidays', icon: CalendarDays },
        ],
      },
      // No Reports for Trainers (Leads / All Expenses reports are not theirs).
      {
        label: 'Settings',
        icon: Settings,
        children: [
          { label: 'Change Password', href: '/dashboard/settings/password', icon: UserCircle2 },
        ],
      },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isExecutive) {
    // For Executive role, show Dashboard and Assign Areas
    finalNav = [
      { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
      {
        label: 'Assign Areas',
        icon: Building2,
        href: '/dashboard/executives/assign-areas',
      },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isWarehouseExecutive) {
    // For Warehouse Executive role, show only Dashboard and Stock Returns
    finalNav = [
      { label: 'My Dashboard', icon: LayoutDashboard, href: '/dashboard' },
      {
        label: 'Stock Returns',
        icon: RefreshCw,
        href: '/dashboard/returns/warehouse-executive',
      },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isWarehouseManager) {
    // For Warehouse Manager role, show only Dashboard and Stock Returns
    finalNav = [
      { label: 'My Dashboard', icon: LayoutDashboard, href: '/dashboard' },
      {
        label: 'Stock Returns',
        icon: RefreshCw,
        href: '/dashboard/returns/warehouse-manager',
      },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isOfficeTeam) {
    finalNav = [
      { label: 'Dashboard', icon: LayoutDashboard, href: '/dashboard' },
      { label: 'Attendance', icon: Clock, href: '/dashboard/attendance' },
      {
        label: 'Leave Management',
        icon: CalendarCheck2,
        children: [
          { label: 'Leave Request', href: '/dashboard/leaves/request', icon: PlusCircle },
          { label: 'My Leaves', href: '/dashboard/leaves/approved', icon: CheckCircle2 },
          { label: 'Holiday Calendar', href: '/dashboard/leaves/holidays', icon: CalendarDays },
        ],
      },
      {
        label: 'Expenses',
        icon: Calculator,
        children: [
          { label: 'Create Expenses', href: '/dashboard/expenses/create', icon: PlusCircle },
          { label: 'Pending Expenses', href: '/dashboard/expenses/my?view=pending', icon: Clock },
          { label: 'Completed Expenses', href: '/dashboard/expenses/my?view=completed', icon: CheckCircle2 },
          { label: 'Rejected Expenses', href: '/dashboard/expenses/my?view=rejected', icon: XCircle },
          { label: 'All My Expenses', href: '/dashboard/expenses/my?view=all', icon: History },
        ],
      },
      { label: 'Payslips', icon: FileText, href: '/dashboard/payslips' },
      {
        label: 'Settings',
        icon: Settings,
        children: [{ label: 'Change Password', href: '/dashboard/settings/password' }],
      },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else if (isPartner) {
    // Vendor / Partner: Dashboard + Stocks of their assigned products. DCs are internal.
    finalNav = [
      { label: 'My Dashboard', icon: LayoutDashboard, href: '/dashboard' },
      { label: 'Stocks', icon: Boxes, href: '/dashboard/stocks' },
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  } else {
    // For all other roles (Admin, Super Admin, etc.), show all menu items except "DC listed" (only for Manager and Coordinator) and "Term-Wise DC"
    finalNav = NAV.map(item => {
      // Filter Clients menu items to exclude "Term-Wise DC" for Admin
      if (item.label === 'Clients' && item.children) {
        return {
          ...item,
          children: item.children.filter(child => 
            child.label !== 'Term-Wise DC'
          )
        }
      }
      // Filter Warehouse menu items to exclude "DC listed" for roles other than Manager and Coordinator
      // and only show adminOnly items for Admin/Super Admin
      if (item.label === 'Warehouse' && item.children) {
        const isAdmin = user?.role === 'Admin' || user?.role === 'Super Admin'
        return {
          ...item,
          children: item.children.filter(child => {
            // Exclude "DC listed" for non-Manager/Coordinator
            if (child.label === 'DC listed') return false
            // Only show adminOnly items for Admin
            if (child.adminOnly && !isAdmin) return false
            return true
          })
        }
      }
      // Filter Products menu items: only show adminOnly (Deliverables) for Admin/Super Admin
      if (item.label === 'Products' && item.children) {
        const isAdmin = user?.role === 'Admin' || user?.role === 'Super Admin'
        return {
          ...item,
          children: item.children.filter(child => {
            if (child.adminOnly && !isAdmin) return false
            return true
          })
        }
      }
      return item
    })
  }

  // Keep role-specific Executive Manager / Executive / HR Manager nav intact (do not replace with RBAC catalog).
  if (rbacActive && permissionsReady && !isExecutiveManager && !isEmployee && !isHrManager && !isHrExecutive && !isHierarchyRole && !isManager && !isTrainer && !isOfficeTeam) {
    const baseNav = finalNav.length > 0 ? finalNav : NAV
    const catalogHrefs = rbacCatalogHrefs()
    const fromPermissions = rbacBuiltToNavItems(buildRbacSidebarNav(permUser))
    const extras = extractExtraNavItems(baseNav, permUser, catalogHrefs)
    finalNav = [
      ...mergeNavExtras(fromPermissions, extras),
      { label: 'Sign out', icon: LogOut, href: '/auth/login' },
    ]
  }

  // Executive: enforce DC, Clients, and Leads naming/grouping.
  if (isEmployee || isExecutive) {
    finalNav = applyExecutiveSidebarOrder(finalNav)
  }

  // Super Admin keeps BDE lead work: Add Lead and Followup Leads.
  // Also remove Executive Managers section and place Assign Managers under Users / Employees.
  // Remove Samples. Bottom order: Reports → Products → Vendor → Settings → Sign out.
  // Keep Clients → All Created DCs (Create Sale lands there after Deal + DC).
  const isSuperAdminNav = user?.role === 'Super Admin' || permUser?.role === 'Super Admin'
  if (!isSuperAdminNav) {
    finalNav = finalNav
      .filter((item) => item.label !== 'Hierarchy' && item.label !== 'Product Managers')
      .map((item) => {
      if (!item.children) return item
      const children = item.children.filter((child) => child.href !== '/dashboard/employees/cluster-schools')
      return children.length === item.children.length ? item : { ...item, children }
    })
  }
  if (isSuperAdminNav) {
    finalNav = finalNav.filter((item) => item.label !== 'Samples' && item.label !== 'Employee Sample')
    const hasFollowup = finalNav.some((item) =>
      item.children?.some((child) => child.href === '/dashboard/leads/followup')
    )
    if (!hasFollowup) {
      const leadsItem: NavItem = {
        label: 'Leads',
        icon: TrendingUp,
        children: [
          { label: 'Add Lead', href: '/dashboard/leads/add', icon: PlusCircle },
          { label: 'Followup Leads', href: '/dashboard/leads/followup', icon: Phone },
        ],
      }
      const dashboardIndex = finalNav.findIndex((item) => item.label === 'Dashboard' || item.href === '/dashboard')
      finalNav = [
        ...finalNav.slice(0, dashboardIndex + 1),
        leadsItem,
        ...finalNav.slice(dashboardIndex + 1),
      ]
    }
    finalNav = applySuperAdminTrainingNav(finalNav)
    finalNav = applySuperAdminExecutiveManagersNav(finalNav)
    finalNav = applyVendorSectionNav(finalNav)
    finalNav = applySuperAdminNavOrder(finalNav)
    finalNav = finalNav.map((item) => {
      if (item.label !== 'Settings' || !item.children) return item
      return {
        ...item,
        children: item.children.filter((c) => (c.href || '') !== '/dashboard/settings/roles'),
      }
    })
  } else if (user?.role === 'Admin' || permUser?.role === 'Admin') {
    finalNav = applyVendorSectionNav(finalNav)
  }

  // Pending DC is an operational queue owned by the Senior Coordinator.
  // Super Admin retains the normal system-wide override.
  if (!isSuperAdminNav && !isSeniorCoordinator) {
    finalNav = finalNav.map((item) => {
      if (!item.children) return item
      const children = item.children.filter(
        (child) => child.href !== '/dashboard/dc/pending'
      )
      return children.length === item.children.length ? item : { ...item, children }
    })
  }

  // Leave Management is on every employee dashboard.
  finalNav = ensureLeaveManagementNav(finalNav, user?.role || permUser?.role)
  if (!finalNav.some((item) => item.label === 'Advance')) {
    const children = [
      { label: 'Request Advance', href: '/dashboard/advance/request', icon: PlusCircle },
      { label: 'Advance History', href: '/dashboard/advance/history', icon: History },
      { label: 'Advance Approvals', href: '/dashboard/advance/approvals', icon: CheckCircle2 },
    ].filter((item) => canAccessHref(permUser, item.href))
    if (children.length) {
      const index = finalNav.findIndex((item) => item.label === 'Expenses')
      finalNav.splice(index >= 0 ? index + 1 : Math.max(0, finalNav.length - 1), 0, { label: 'Advance', icon: CreditCard, children })
    }
  }
  finalNav = ensureEmployeeVerificationNav(finalNav, user?.role || permUser?.role)
  finalNav = groupMyDataNav(mergeAdvanceIntoExpenses(finalNav), user?.role || permUser?.role)
  finalNav = ensureAssignedTicketsNav(finalNav, user?.role || permUser?.role)

  finalNav = ensureExpenseApprovalNav(
    finalNav,
    user?.role || permUser?.role,
    permUser?.permissions
  )

  // Ticket raising is available to every authenticated role under one consistent name.
  finalNav = ensureRaiseTicketNav(finalNav)
  finalNav = ensureAttendanceNav(finalNav, user?.role || permUser?.role)
  finalNav = ensureTrackingNav(
    finalNav,
    user?.role || permUser?.role,
    permUser?.permissions,
    Boolean((permUser as { isSuperAdmin?: boolean } | null | undefined)?.isSuperAdmin)
  )

  finalNav = ensurePjpNav(
    finalNav,
    user?.role || permUser?.role,
    Boolean((permUser as { isSuperAdmin?: boolean } | null | undefined)?.isSuperAdmin)
  )
  finalNav = normalizeExpensesNav(finalNav)
  finalNav = hideCoordinatorPages(finalNav, user?.role || permUser?.role)

  const navReady = mounted && (!rbacActive || permissionsReady)

  // Auto-expand the section for the current route (do not close manually opened sections here)
  useEffect(() => {
    if (!pathname || !navReady) return

    setOpen((currentOpen) => {
      const newOpenState = { ...currentOpen }
      let shouldUpdate = false

      finalNav.forEach((item) => {
        if (item.children?.length && hasActiveChild(pathname, item.children)) {
          if (!newOpenState[item.label]) {
            newOpenState[item.label] = true
            shouldUpdate = true
          }
        }
      })

      if (!shouldUpdate) return currentOpen

      if (typeof window !== 'undefined') {
        localStorage.setItem('sidebarOpenState', JSON.stringify(newOpenState))
      }
      return newOpenState
    })
  }, [pathname, navReady, isEmployee, isManager, isCoordinator, isSeniorCoordinator])

  const signOut = () => {
    try {
      if (typeof window !== 'undefined') {
        localStorage.removeItem('authToken')
        localStorage.removeItem('authUser')
      }
      router.push('/auth/login')
    } catch (error) {
      console.error('Error during sign out:', error)
      // Fallback: redirect using window.location
      if (typeof window !== 'undefined') {
        window.location.href = '/auth/login'
      }
    }
  }

  const toggle = (label: string) => {
    setOpen((o) => {
      const willOpen = !o[label]
      // Accordion: opening one section closes the others so sections stay reachable
      const newState = willOpen
        ? { [label]: true }
        : { ...o, [label]: false }
      // Persist to localStorage
      if (typeof window !== 'undefined') {
        localStorage.setItem('sidebarOpenState', JSON.stringify(newState))
      }
      return newState
    })
  }

  const toggleSidebar = () => {
    toggleSidebarContext()
  }

  return (
    <>
      {/* Sidebar — AmenityForge green accent */}
      <aside
        className={`${sidebarOpen ? 'w-64' : 'w-16'} shrink-0 flex h-[100dvh] md:h-full flex-col overflow-hidden bg-[#0b1210] text-white fixed inset-y-0 left-0 z-50 md:static md:z-auto border-r border-[#16A34A]/25 shadow-[4px_0_24px_rgba(0,0,0,0.12)] transition-[width] duration-300 ease-out`}
      >
        {/* User profile */}
        <div className={`shrink-0 py-4 border-b border-white/15 ${sidebarOpen ? 'px-4' : 'px-0'} hidden md:block`}>
          {sidebarOpen ? (
            <div className="flex items-center gap-3">
              <div className="relative w-10 h-10 rounded-xl bg-white/25 flex items-center justify-center text-sm font-semibold text-white flex-shrink-0 ring-2 ring-white/35">
                {user?.name?.charAt(0).toUpperCase() || 'U'}
              </div>
              <div className="flex-1 min-w-0">
                <div className="font-semibold text-sm truncate text-white">{user?.name || 'User'}</div>
                <div className="text-[11px] text-white/80 flex items-center gap-1.5 mt-0.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#16A34A] shadow-[0_0_6px_rgba(22,163,74,0.8)]" />
                  <span>Active</span>
                </div>
              </div>
            </div>
          ) : (
            <div className="flex justify-center">
              <div className="w-10 h-10 rounded-xl bg-white/25 flex items-center justify-center text-sm font-semibold text-white ring-2 ring-white/35">
                {user?.name?.charAt(0).toUpperCase() || 'U'}
              </div>
            </div>
          )}
        </div>

        {/* Nav header + collapse */}
        <div
          className={`shrink-0 py-3 border-b border-white/15 hidden md:flex items-center ${sidebarOpen ? 'px-4 justify-between' : 'px-0 justify-center'} relative`}
        >
          {sidebarOpen && (
            <div className="text-[10px] tracking-[0.2em] text-white/60 font-semibold uppercase">
              Navigation
            </div>
          )}
          <button
            onClick={toggleSidebar}
            className={`text-white/50 p-2 rounded-lg hover:bg-white/15 hover:text-white transition-all duration-200 flex-shrink-0 ${sidebarOpen ? '' : ''}`}
            aria-label="Toggle sidebar"
          >
            {sidebarOpen ? <X size={16} /> : <Menu size={16} />}
          </button>
        </div>

        <nav className="flex-1 min-h-0 overflow-y-auto overflow-x-hidden dashboard-sidebar-scroll bg-[#0b1210] py-2">
        <ul className="block gap-0 px-2">
          {!navReady
            ? Array.from({ length: 6 }).map((_, i) => (
                <li key={`nav-skeleton-${i}`} className="w-full px-2 py-1">
                  <div
                    className={`h-9 rounded-lg bg-white/10 animate-pulse ${
                      sidebarOpen ? 'w-full' : 'w-9 mx-auto'
                    }`}
                  />
                </li>
              ))
            : null}
          {navReady &&
            finalNav.map((item, index) => (
            <li
              key={`${item.label}-${item.href || 'group'}-${index}`}
              className={`w-full ${item.label === 'Sign out' ? 'mt-3 pt-3 border-t border-white/15' : ''}`}
              data-item={item.label}
            >
              {item.children && item.children.length > 0 ? (
                <div 
                  className="relative"
                  onMouseEnter={() => !sidebarOpen && setHoveredItem(item.label)}
                  onMouseLeave={(e) => {
                    // Only close if not moving to tooltip
                    const relatedTarget = e.relatedTarget as HTMLElement | null
                    // Check if relatedTarget exists and has the closest method (is an HTMLElement)
                    if (!relatedTarget || typeof relatedTarget.closest !== 'function' || !relatedTarget.closest('.hover-tooltip-container')) {
                      setHoveredItem(null)
                    }
                  }}
                >
                  <button
                    onClick={() => {
                      if (!sidebarOpen) {
                        setSidebarOpen(true)
                        setTimeout(() => toggle(item.label), 100)
                      } else {
                        toggle(item.label)
                      }
                    }}
                    className={`w-full flex items-center text-white/75 py-2.5 rounded-lg font-medium transition-all duration-200 group ${
                      sidebarOpen ? 'px-3 gap-2.5 justify-start' : 'px-0 justify-center'
                    } ${
                      hasActiveChild(pathname, item.children)
                        ? `bg-[#16A34A]/20 text-white ${sidebarOpen ? 'border-l-[3px] border-[#16A34A] pl-[10px]' : ''}`
                        : `hover:bg-white/10 hover:text-white ${sidebarOpen ? 'border-l-[3px] border-transparent' : ''}`
                    }`}
                    title={!sidebarOpen ? item.label : ''}
                  >
                    {item.icon && typeof item.icon === 'function' && (
                      <item.icon
                        size={18}
                        className={`flex-shrink-0 transition-colors ${
                          hasActiveChild(pathname, item.children)
                            ? 'text-[#4ade80]'
                            : 'text-white/55 group-hover:text-[#4ade80]'
                        }`}
                      />
                    )}
                    {sidebarOpen && (
                      <>
                        <span className="text-[13px] flex-1 text-left">{item.label}</span>
                        <ChevronDown
                          size={14}
                          className={`text-white/40 shrink-0 transition-transform duration-200 ${
                            open[item.label] ? 'rotate-0' : '-rotate-90'
                          }`}
                        />
                      </>
                    )}
                  </button>
                  
                  {/* Hover Tooltip for collapsed sidebar */}
                  {!sidebarOpen && hoveredItem === item.label && (
                    <HoverTooltip 
                      item={item}
                      pathname={pathname}
                      onClose={() => setHoveredItem(null)}
                    />
                  )}
                  
                  {/* Expanded submenu */}
                  {sidebarOpen && (
                    <div
                      className={`overflow-hidden transition-all duration-300 ease-out ${
                        open[item.label] ? 'max-h-[min(24rem,70vh)] opacity-100' : 'max-h-0 opacity-0'
                      }`}
                    >
                      <ul className="ml-3 mt-1 mb-2 space-y-0.5 border-l-2 border-white/25 pl-2">
                        {item.children.map((c) => {
                          const isActive = isChildRouteActive(pathname, c.href, item.children)

                          return (
                            <li key={c.label}>
                              <Link
                                href={c.href || '#'}
                                className={`flex items-center gap-2 text-[12.5px] px-2.5 py-2 rounded-md font-medium transition-all duration-150 ${
                                  isActive
                                    ? 'bg-[#16A34A]/25 text-white border-l-2 border-[#16A34A]'
                                    : 'text-white/70 hover:bg-white/10 hover:text-white'
                                }`}
                              >
                                {c.icon && typeof c.icon === 'function' && (
                                  <c.icon
                                    size={14}
                                    className={`flex-shrink-0 ${isActive ? 'text-[#4ade80]' : 'text-white/50'}`}
                                  />
                                )}
                                <span>{c.label}</span>
                              </Link>
                            </li>
                          )
                        })}
                      </ul>
                    </div>
                  )}
                </div>
              ) : (
                item.label === 'Sign out' ? (
                  <div 
                    className="relative mt-2"
                    onMouseEnter={() => !sidebarOpen && setHoveredItem(item.label)}
                    onMouseLeave={() => setHoveredItem(null)}
                  >
                    <button 
                      onClick={signOut} 
                      className={`w-full flex items-center justify-center text-red-400/70 py-2.5 rounded-lg hover:bg-red-500/10 hover:text-red-400 font-medium transition-all duration-200 group ${
                        sidebarOpen ? 'px-3 gap-2.5 justify-start' : 'px-0'
                      }`}
                      title={!sidebarOpen ? item.label : ''}
                    >
                      {item.icon && typeof item.icon === 'function' && <item.icon size={18} className="text-red-400/60 group-hover:text-red-400 flex-shrink-0 transition-colors" />}
                      {sidebarOpen && (
                        <span className="text-[13px] text-red-400/70 group-hover:text-red-400 transition-colors">{item.label}</span>
                      )}
                    </button>
                    
                    {/* Tooltip for sign out when collapsed */}
                    {!sidebarOpen && hoveredItem === item.label && (
                      <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 z-50 animate-in fade-in-0 zoom-in-95 slide-in-from-left-2 duration-200 whitespace-nowrap">
                        <div className="bg-red-600 text-white text-xs font-medium px-3 py-1.5 rounded-md shadow-lg border border-red-700">
                          {item.label}
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div 
                    className="relative"
                    onMouseEnter={() => !sidebarOpen && setHoveredItem(item.label)}
                    onMouseLeave={() => setHoveredItem(null)}
                  >
                    <Link 
                      href={item.href || '#'} 
                      className={`w-full flex items-center text-white/75 py-2.5 rounded-lg font-medium transition-all duration-200 group ${
                        sidebarOpen ? 'px-3 gap-2.5 justify-start' : 'px-0 justify-center'
                      } ${
                        pathname === item.href
                          ? `bg-[#16A34A]/25 text-white ${sidebarOpen ? 'border-l-[3px] border-[#16A34A] pl-[10px]' : ''}`
                          : `hover:bg-white/10 hover:text-white ${sidebarOpen ? 'border-l-[3px] border-transparent' : ''}`
                      }`}
                      title={!sidebarOpen ? item.label : ''}
                    >
                      {item.icon && typeof item.icon === 'function' && (
                        <item.icon
                          size={18}
                          className={`flex-shrink-0 transition-colors ${
                            pathname === item.href ? 'text-[#4ade80]' : 'text-white/55 group-hover:text-[#4ade80]'
                          }`}
                        />
                      )}
                      {sidebarOpen && (
                        <span className={`text-[13px] transition-colors ${
                          pathname === item.href ? 'text-white' : 'text-white/70 group-hover:text-white'
                        }`}>{item.label}</span>
                      )}
                    </Link>
                    
                    {/* Simple tooltip for single items when collapsed */}
                    {!sidebarOpen && hoveredItem === item.label && (
                      <div className="absolute left-full ml-2 top-1/2 -translate-y-1/2 z-50 animate-in fade-in-0 zoom-in-95 slide-in-from-left-2 duration-200 whitespace-nowrap">
                        <div className="bg-neutral-900 text-white text-xs font-medium px-3 py-1.5 rounded-md shadow-lg border border-neutral-800">
                          {item.label}
                        </div>
                      </div>
                    )}
                  </div>
                )
              )}
            </li>
          ))}
        </ul>
        </nav>
      </aside>
    </>
  )
}


