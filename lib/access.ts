import { permissionForPath } from './nav-permissions'
import { PJP_ROLES, PJP_TEAM_ROLES } from './pjp'
import {
  type AuthUserWithPermissions,
  hasPermission,
  isRbacActive,
  isSuperAdmin,
} from './permissions'

/** Personal EM routes — must not inherit All Managers (`executive_managers.list`) permission. */
const EXECUTIVE_MANAGER_OWN_ROUTE =
  /^\/dashboard\/executive-managers\/([^/]+)\/(dashboard|leaves)(?:\/|$)/

/**
 * Executive Manager workspace routes (sidebar role menu).
 * These are intentionally granted by role, not via the admin All Managers permission.
 */
const EXECUTIVE_MANAGER_WORKSPACE_ROUTES = [
  '/dashboard/executive-managers/executives',
  '/dashboard/expenses/executive-manager-pending',
  '/dashboard/clients/closed-sales',
  // Closed Sales is the DC-request queue. Zonal Managers may review the
  // requests for their BDEs, but approval actions remain role-controlled by
  // the page/API.
  '/dashboard/dc/closed',
  '/dashboard/employees/verification',
  '/dashboard/dc/create',
  '/dashboard/dc/emp',
  '/dashboard/dc/client-dc',
  '/dashboard/leads/add',
  '/dashboard/leads/followup',
  '/dashboard/leads/renewal',
]

const BDE_ROLES = new Set(['executive', 'sales bde', 'sales executive', 'employee', 'bde', 'business development executive'])

/**
 * Expense approval pages. Who may approve what is enforced per expense by the API;
 * these pages show only what is routed to the viewer. Admins tag approvers on
 * /dashboard/expenses/approvers, and tagged users receive the pending-list permission.
 */
function expenseApprovalAccess(user: AuthUserWithPermissions, pathname: string): boolean | undefined {
  const under = (p: string) => pathname === p || pathname.startsWith(p + '/')
  if (under('/dashboard/expenses/approvers')) {
    // Super Admin passes earlier; Admin and the Finance Manager manage approver tags.
    return ['Admin', 'Finance Manager'].includes(String(user.role || ''))
  }
  // Every employee can raise and follow their own expenses.
  if (under('/dashboard/expenses/create') || under('/dashboard/expenses/my')) {
    return !['Vendor', 'Partner', 'Franchise'].includes(String(user.role || ''))
  }
  if (under('/dashboard/expenses/pending') || under('/dashboard/expenses/manager-update')) {
    return (
      ['Admin', 'Finance Manager', 'Executive Manager'].includes(String(user.role || '')) ||
      hasPermission(user, 'expenses.pending.page.view')
    )
  }
  return undefined
}

function normalizedRole(user: AuthUserWithPermissions): string {
  return String(user.role || user.roleName || '').trim().toLowerCase()
}
const BDE_OPERATIONAL_ROUTES = [
  '/dashboard/leads/my-schools',
  '/dashboard/visits',
  '/dashboard/collateral',
  '/dashboard/leads/add',
  '/dashboard/leads/followup',
  '/dashboard/leads/renewal',
  '/dashboard/dc/create',
  '/dashboard/dc/emp',
  '/dashboard/dc/client-dc',
]

function canAccessExecutiveManagerOwnRoute(
  user: AuthUserWithPermissions,
  pathname: string
): boolean {
  const match = pathname.match(EXECUTIVE_MANAGER_OWN_ROUTE)
  if (!match) return false

  const managerId = match[1]

  // Admins who can list managers may open any manager's dashboard/leaves
  if (user.role === 'Admin' || hasPermission(user, 'executive_managers.list.page.view')) {
    return true
  }

  // Executive Manager may only open their own dashboard/leaves
  if (user.role === 'Executive Manager') {
    return String(user._id) === String(managerId)
  }

  // Higher hierarchy roles open assigned Zonal Manager dashboards. The API rejects anyone outside their chain.
  if (
    user.role === 'Regional Manager' ||
    user.role === 'Regional Head' ||
    user.role === 'National Head'
  ) {
    return true
  }

  return false
}

function canAccessHierarchyPath(user: AuthUserWithPermissions, pathname: string): boolean {
  if (user.role === 'Super Admin' || user.isSuperAdmin) return true
  if (pathname === '/dashboard/hierarchy') return false

  const regionalManager = pathname.match(/^\/dashboard\/hierarchy\/regional-manager\/([^/]+)(?:\/|$)/)
  if (regionalManager) {
    if (user.role === 'Regional Manager') return String(user._id) === regionalManager[1]
    return user.role === 'Regional Head' || user.role === 'National Head'
  }

  const regionalHead = pathname.match(/^\/dashboard\/hierarchy\/regional-head\/([^/]+)(?:\/|$)/)
  if (regionalHead) {
    if (user.role === 'Regional Head') return String(user._id) === regionalHead[1]
    return user.role === 'National Head'
  }

  const nationalHead = pathname.match(/^\/dashboard\/hierarchy\/national-head\/([^/]+)(?:\/|$)/)
  if (nationalHead) {
    return user.role === 'National Head' && String(user._id) === nationalHead[1]
  }

  return false
}

function canAccessExecutiveManagerWorkspace(
  user: AuthUserWithPermissions,
  pathname: string
): boolean {
  if (user.role !== 'Executive Manager') return false
  return EXECUTIVE_MANAGER_WORKSPACE_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + '/')
  )
}

/** Partner accounts are not employees and take no leave. */
const NON_EMPLOYEE_ROLES = new Set(['Vendor', 'Partner', 'Franchise'])
/** Roles holding one of the two leave approvals (HR Executive views the queue only). */
const LEAVE_APPROVER_ROLES = new Set([
  'HR Manager',
  'HR Executive',
  'Admin',
  'Super Admin',
  'Executive Manager',
  'Manager',
])
/** Coordinators view all leaves and attendance, read-only. */
const LEAVE_VIEWER_ROLES = new Set(['Coordinator', 'Senior Coordinator'])
/** Roles with a Team Attendance view (mobile-view navConfig TEAM_ATTENDANCE_ROLES matches). */
/**
 * Pages a Coordinator never opens, whatever the role's permissions say: employee management,
 * payment approvals, other employees' expenses, the Leads / Sales Visit / Employee Track /
 * All Expenses reports and Field Approvals. (Own expenses, attendance and leaves stay.)
 */
export const COORDINATOR_HIDDEN_PATHS = [
  '/dashboard/employees/active',
  '/dashboard/employees/inactive',
  '/dashboard/employees/new',
  '/dashboard/payments/approval-pending-cash',
  '/dashboard/payments/approval-pending-cheques',
  '/dashboard/expenses/pending',
  '/dashboard/expenses/finance-pending',
  '/dashboard/expenses/executive-manager-pending',
  '/dashboard/reports/expenses',
  '/dashboard/reports/leads',
  '/dashboard/reports/sales-visit',
  '/dashboard/reports/employee-track',
  '/dashboard/tracking/approvals',
]

export const isCoordinatorHiddenPath = (role: string | undefined, href: string) => {
  if (role !== 'Coordinator') return false
  const path = href.split('?')[0]
  return COORDINATOR_HIDDEN_PATHS.some((p) => path === p || path.startsWith(`${p}/`))
}

export const TEAM_ATTENDANCE_ROLES = new Set([
  'Admin', 'Super Admin', 'HR Manager', 'HR Executive', 'Manager', 'Executive Manager',
  'Coordinator', 'Senior Coordinator', 'Regional Manager', 'Regional Head', 'National Head',
])

const matchesRoute = (pathname: string, route: string) =>
  pathname === route || pathname.startsWith(`${route}/`)

/** true/false when a leave rule decides; undefined to fall through to the usual checks. */
function leaveManagementAccess(role: string | undefined, pathname: string): boolean | undefined {
  const r = String(role || '')
  if (
    matchesRoute(pathname, '/dashboard/leaves/request') ||
    matchesRoute(pathname, '/dashboard/leaves/approved')
  ) {
    return !NON_EMPLOYEE_ROLES.has(r)
  }
  if (matchesRoute(pathname, '/dashboard/leaves/pending') && LEAVE_APPROVER_ROLES.has(r)) {
    return true
  }
  if (
    matchesRoute(pathname, '/dashboard/leaves/report') &&
    (LEAVE_VIEWER_ROLES.has(r) || r === 'HR Manager' || r === 'HR Executive' || r === 'Admin')
  ) {
    return true
  }
  if (matchesRoute(pathname, '/dashboard/employees/attendance') && LEAVE_VIEWER_ROLES.has(r)) {
    return true
  }
  return undefined
}

/** Same rule for sidebar links and RouteGuard page access */
export function canAccessPath(
  user: AuthUserWithPermissions | null,
  pathname: string,
  options?: { loading?: boolean }
): boolean {
  if (options?.loading) return true
  if (!user) return false
  if (isSuperAdmin(user)) return true
  if (isCoordinatorHiddenPath(user.role, pathname)) return false
  if (pathname === '/dashboard/advance' || pathname.startsWith('/dashboard/advance/')) {
    const key = permissionForPath(pathname) || 'advance.status.page.view'
    return !['Vendor', 'Partner', 'Franchise'].includes(user.role) && hasPermission(user, key)
  }
  // Every login can change its own password.
  if (pathname === '/dashboard/settings/password') return true
  // HR accounts are granted the employee approval-status screen by role. Keep
  // this working even when an older auth payload uses roleName or has not yet
  // received the refreshed RBAC permission catalog.
  const role = normalizedRole(user)
  if (
    (role === 'hr manager' || role === 'hr executive' || role === 'admin') &&
    (pathname === '/dashboard/employees/verification' ||
      pathname.startsWith('/dashboard/employees/verification/'))
  ) {
    return true
  }
  // Vendors / Partners never see DCs (Admin keeps Vendor → My DCs).
  if (['vendor', 'partner'].includes(role) && (pathname === '/dashboard/dcs' || pathname.startsWith('/dashboard/dcs/'))) {
    return false
  }
  // Monthly payroll is run by the HR Manager and Admin (Super Admin passes above); only Admin / Super Admin edit days.
  if (pathname === '/dashboard/employees/payroll' || pathname.startsWith('/dashboard/employees/payroll/')) {
    return role === 'hr manager' || role === 'admin'
  }
  // Field tracking: Admin / Super Admin (or the Field Tracking permission) see everyone. Reporting
  // managers approve their team's field visits and check-out reviews; the API scopes the rows.
  if (matchesRoute(pathname, '/dashboard/tracking/approvals')) {
    return role === 'admin' || TEAM_ATTENDANCE_ROLES.has(user.role) || hasPermission(user, 'tracking.field_days.page.view')
  }
  // Daily distance exceptions (spec 3.4): Admin, Finance Manager and team heads (API scopes the rows).
  if (matchesRoute(pathname, '/dashboard/tracking/distance-exceptions')) {
    return role === 'admin' || user.role === 'Finance Manager' || TEAM_ATTENDANCE_ROLES.has(user.role) || hasPermission(user, 'tracking.field_days.page.view')
  }
  if (matchesRoute(pathname, '/dashboard/tracking/approvers')) {
    return role === 'admin' || hasPermission(user, 'tracking.approvers.page.view')
  }
  if (matchesRoute(pathname, '/dashboard/tracking')) {
    return role === 'admin' || hasPermission(user, 'tracking.field_days.page.view')
  }
  // Employee locations and tracking details are for Admin only.
  if (matchesRoute(pathname, '/dashboard/reports/employee-track')) {
    return role === 'admin' || hasPermission(user, 'tracking.field_days.page.view')
  }
  if (matchesRoute(pathname, '/dashboard/settings/offices')) {
    return role === 'admin' || hasPermission(user, 'settings.offices.page.view')
  }
  // PJP: Sales, Trainers, managers and Admin plan visits; Team PJP is for team heads (the API scopes rows).
  if (matchesRoute(pathname, '/dashboard/pjp/team')) return PJP_TEAM_ROLES.has(user.role) || role === 'admin'
  if (matchesRoute(pathname, '/dashboard/pjp')) return PJP_ROLES.has(user.role) || role === 'admin'
  // V1.2 §8, §12: BDE targets, school trainings, coordinator zones and the trainer's schools (the API scopes rows).
  if (matchesRoute(pathname, '/dashboard/targets/my')) return BDE_ROLES.has(role)
  if (matchesRoute(pathname, '/dashboard/targets/team')) {
    return role === 'admin' || ['Executive Manager', 'Regional Manager', 'Regional Head', 'National Head'].includes(String(user.role || ''))
  }
  if (matchesRoute(pathname, '/dashboard/training/school-trainings')) return BDE_ROLES.has(role) || role === 'admin'
  if (matchesRoute(pathname, '/dashboard/coordinator-zones/my')) return role === 'coordinator' || role === 'senior coordinator'
  if (matchesRoute(pathname, '/dashboard/coordinator-zones')) return role === 'admin'
  if (matchesRoute(pathname, '/dashboard/training/trainer/my')) return role === 'trainer' || role === 'admin'
  // V1.2 §8, §12: BDE targets, school trainings, coordinator zones and the trainer's schools (the API scopes rows).
  if (matchesRoute(pathname, '/dashboard/targets/my')) return BDE_ROLES.has(role)
  if (matchesRoute(pathname, '/dashboard/targets/team')) {
    return role === 'admin' || ['Executive Manager', 'Regional Manager', 'Regional Head', 'National Head'].includes(user.role)
  }
  if (matchesRoute(pathname, '/dashboard/training/school-trainings')) return BDE_ROLES.has(role) || role === 'admin'
  if (matchesRoute(pathname, '/dashboard/coordinator-zones/my')) return role === 'coordinator' || role === 'senior coordinator'
  if (matchesRoute(pathname, '/dashboard/coordinator-zones')) return role === 'admin'
  if (matchesRoute(pathname, '/dashboard/training/trainer/my')) return role === 'trainer' || role === 'admin'
  // Every employee sees and records their own attendance.
  if (pathname === '/dashboard/attendance' || pathname.startsWith('/dashboard/attendance/')) {
    return !['vendor', 'partner', 'franchise'].includes(role)
  }
  // Team Attendance: HR / Admin (everyone), Product Manager (their trainers), Zonal Manager
  // (their BDEs), Coordinators (their zones) and senior heads. The API scopes the rows.
  if (matchesRoute(pathname, '/dashboard/employees/attendance') && TEAM_ATTENDANCE_ROLES.has(user.role)) {
    return true
  }
  // BDE operational pages are core role capabilities. Keep them available even
  // when a legacy BDE account has stale/missing RBAC permission keys.
  if (
    BDE_ROLES.has(normalizedRole(user)) &&
    BDE_OPERATIONAL_ROUTES.some(
      (route) => pathname === route || pathname.startsWith(`${route}/`)
    )
  ) {
    return true
  }
  // Every authenticated employee may raise and view their own complaints.
  if (pathname === '/dashboard/complaints/raise' || pathname.startsWith('/dashboard/complaints/raise/')) {
    return true
  }
  // Every authenticated employee may raise and view their own complaints.
  if (pathname === '/dashboard/complaints/raise' || pathname.startsWith('/dashboard/complaints/raise/')) {
    return true
  }
  // Leave Management is on every employee dashboard (apply + My Leaves).
  // Approval queues and the read-only views follow the dual-approval roles.
  const leaveAccess = leaveManagementAccess(user.role, pathname)
  if (leaveAccess !== undefined) return leaveAccess
  const expenseAccess = expenseApprovalAccess(user, pathname)
  if (expenseAccess !== undefined) return expenseAccess
  if (pathname === '/dashboard/dc/pending' || pathname.startsWith('/dashboard/dc/pending/')) {
    return user.role === 'Senior Coordinator'
  }
  // A requested DC must be visible to both queues. Coordinators can act on
  // it; Zonal Managers only receive read access to the same queue.
  if (
    pathname === '/dashboard/dc/closed' ||
    pathname.startsWith('/dashboard/dc/closed/')
  ) {
    return user.role === 'Coordinator' || user.role === 'Executive Manager'
  }
  if (
    (user.role === 'Executive' || user.role === 'Sales BDE') &&
    (pathname === '/dashboard/dc/create' ||
      pathname.startsWith('/dashboard/dc/create/') ||
      pathname === '/dashboard/dc/emp' ||
      pathname.startsWith('/dashboard/dc/emp/'))
  ) {
    return true
  }
  if (user.role === 'Manager') {
    return (
      pathname === '/dashboard' ||
      pathname === '/dashboard/product-manager' ||
      pathname === '/dashboard/employees/verification' ||
      pathname.startsWith('/dashboard/settings/password')
    )
  }
  if (
    user.role === 'HR Executive' &&
    (pathname.startsWith('/dashboard/employees/edit') ||
      pathname.startsWith('/dashboard/employees/salary') ||
      pathname.startsWith('/dashboard/employees/payslips'))
  ) {
    return false
  }
  if (!isRbacActive(user)) return true

  if (pathname === '/dashboard/dc/grid' || pathname.startsWith('/dashboard/dc/grid/')) {
    return ['clients.create_sale.page.view', 'clients.my_clients.page.view', 'clients.closed_sales.approve_dc']
      .some((key) => hasPermission(user, key))
  }

  // All Created DCs — Admin + Coordinators + Super Admin (via Create Sale redirect / Clients nav).
  if (
    (user.role === 'Admin' ||
      user.role === 'Coordinator' ||
      user.role === 'Senior Coordinator') &&
    (pathname === '/dashboard/dc/admin/my' || pathname.startsWith('/dashboard/dc/admin/my/'))
  ) {
    return true
  }

  if (EXECUTIVE_MANAGER_OWN_ROUTE.test(pathname)) {
    return canAccessExecutiveManagerOwnRoute(user, pathname)
  }

  if (pathname === '/dashboard/hierarchy' || pathname.startsWith('/dashboard/hierarchy/')) {
    return canAccessHierarchyPath(user, pathname)
  }

  // Zonal Managers also raise their own expenses; these pages stay open to the other roles that already use them.
  if (
    user.role === 'Executive Manager' &&
    ['/dashboard/expenses/create', '/dashboard/expenses/my'].some(
      (route) => pathname === route || pathname.startsWith(route + '/')
    )
  ) {
    return true
  }

  const isEmWorkspace = EXECUTIVE_MANAGER_WORKSPACE_ROUTES.some(
    (route) => pathname === route || pathname.startsWith(route + '/')
  )
  if (isEmWorkspace) {
    return canAccessExecutiveManagerWorkspace(user, pathname)
  }

  // Trainer raises a training request the same way a BDE does.
  if (
    user.role === 'Trainer' &&
    (pathname === '/dashboard/training/request' || pathname.startsWith('/dashboard/training/request/'))
  ) {
    return true
  }

  // BDE logs OPERATIONS visits from Clients → Visits
  if (
    user.role === 'Executive' &&
    (pathname === '/dashboard/visits' || pathname.startsWith('/dashboard/visits/'))
  ) {
    return true
  }

  if (
    user.role === 'Office Team' &&
    (pathname === '/dashboard' ||
      pathname === '/dashboard/attendance' ||
      pathname.startsWith('/dashboard/attendance/') ||
      pathname === '/dashboard/leaves/request' ||
      pathname === '/dashboard/leaves/approved' ||
      pathname.startsWith('/dashboard/leaves/request/') ||
      pathname.startsWith('/dashboard/leaves/approved/') ||
      pathname === '/dashboard/expenses/create' ||
      pathname === '/dashboard/expenses/my' ||
      pathname.startsWith('/dashboard/expenses/create/') ||
      pathname.startsWith('/dashboard/expenses/my/') ||
      pathname === '/dashboard/payslips' ||
      pathname.startsWith('/dashboard/settings/password'))
  ) {
    return true
  }

  // HR Manager has the full HR workspace.
  if (
    user.role === 'HR Manager' &&
    (pathname.startsWith('/dashboard/employees') ||
      pathname.startsWith('/dashboard/leaves') ||
      pathname === '/dashboard/expenses/create' ||
      pathname === '/dashboard/expenses/my' ||
      pathname.startsWith('/dashboard/expenses/create/') ||
      pathname.startsWith('/dashboard/expenses/my/') ||
      pathname === '/dashboard/complaints/raise' ||
      pathname === '/dashboard' ||
      pathname.startsWith('/dashboard/settings/password'))
  ) {
    return true
  }

  // HR Executive can create and view employees and use attendance/leaves, but
  // cannot open employee edit, salary, or pay-slip management screens.
  if (user.role === 'HR Executive') {
    const allowedEmployeePaths = [
      '/dashboard/employees/new',
      '/dashboard/employees/active',
      '/dashboard/employees/inactive',
      '/dashboard/employees/verification',
      '/dashboard/employees/requests',
      '/dashboard/employees/history',
      '/dashboard/employees/attendance',
    ]
    if (
      allowedEmployeePaths.some(
        (allowedPath) => pathname === allowedPath || pathname.startsWith(`${allowedPath}/`)
      ) ||
      pathname.startsWith('/dashboard/leaves') ||
      pathname === '/dashboard/expenses/create' ||
      pathname === '/dashboard/expenses/my' ||
      pathname.startsWith('/dashboard/expenses/create/') ||
      pathname.startsWith('/dashboard/expenses/my/') ||
      pathname === '/dashboard/complaints/raise' ||
      pathname === '/dashboard' ||
      pathname.startsWith('/dashboard/settings/password')
    ) {
      return true
    }
    if (pathname.startsWith('/dashboard/employees')) return false
  }

  const key = permissionForPath(pathname)
  if (!key) return true
  return hasPermission(user, key)
}

export function canAccessHref(
  user: AuthUserWithPermissions | null,
  href: string | undefined
): boolean {
  if (!href || href === '/auth/login') return true
  // Menu links may carry a query (?view=, ?tag=): access is decided by the path.
  return canAccessPath(user, href.split('?')[0])
}
