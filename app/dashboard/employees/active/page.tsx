'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Card } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { apiRequest } from '@/lib/api'
import { getCurrentUser } from '@/lib/auth'
import { Can } from '@/components/permissions/Can'
import { usePermissions } from '@/components/permissions/PermissionsProvider'
import { toast } from 'sonner'
import { Eye, Pencil } from 'lucide-react'
import { EmployeeDetailsView } from '@/components/employees/EmployeeDetailsView'
import { useProducts } from '@/hooks/useProducts'
import { displayRoleName } from '@/lib/roleLabels'
import { formatEmployeeCode } from '@/lib/employeeCode'

type Employee = {
  _id: string
  empCode?: string
  name: string
  email: string
  phone?: string
  mobile?: string
  role: string
  department?: string
  cluster?: string
  zone?: string
  zones?: string[]
  inactiveReason?: string
  [key: string]: unknown
}

const availableRoles = [
  'Executive',
  'Trainer',
  'Finance Manager',
  'Finance Executive',
  'HR Manager',
  'HR Executive',
  'Coordinator',
  'Senior Coordinator',
  'Manager',
  'Admin',
  'Super Admin',
  'Executive Manager',
  'Regional Manager',
  'Regional Head',
  'National Head',
  'Warehouse Executive',
  'Warehouse Manager',
  'Office Team',
]

export default function ActiveEmployeesPage() {
  const [items, setItems] = useState<Employee[]>([])
  const [loading, setLoading] = useState(true)
  const [q, setQ] = useState('')
  const [roleFilter, setRoleFilter] = useState('')
  const router = useRouter()
  const { products: productOptions } = useProducts()
  const [selectedEmployee, setSelectedEmployee] = useState<Employee | null>(null)
  const [loadingDetails, setLoadingDetails] = useState<string | null>(null)
  const OFFBOARDING_ITEMS = [
    'Sim card',
    'ID card',
    'Marketing kit',
    'F&F (Full Financial Settlements)',
    'Document (Certificate if taken) Return',
    'Laptop if we given',
  ]
  const [offboarding, setOffboarding] = useState<{ id: string; name: string; status: string; checklist: string[] } | null>(null)
  const [recovery, setRecovery] = useState<{ id: string; name: string } | null>(null)
  const [recoveryTarget, setRecoveryTarget] = useState('')
  const [recoveryResult, setRecoveryResult] = useState('')
  const [passwordReset, setPasswordReset] = useState<{ id: string; name: string } | null>(null)
  const [newPassword, setNewPassword] = useState('')
  const [confirmPassword, setConfirmPassword] = useState('')
  const [passwordBusy, setPasswordBusy] = useState(false)
  const [recoveryBusy, setRecoveryBusy] = useState(false)
  
  // Get current user to check role
  const currentUser = getCurrentUser()
  const { rbacActive, hasPermission } = usePermissions()
  const isCoordinator = currentUser?.role === 'Coordinator'
  const isSeniorCoordinator = currentUser?.role === 'Senior Coordinator'
  const isHrManager = currentUser?.role === 'HR Manager'
  const isHrExecutive = currentUser?.role === 'HR Executive'
  // Only Admin / Super Admin may clear a mobile device binding (backend route rule).
  const canResetDevice = ['Admin', 'Super Admin'].includes(currentUser?.role || '')
  const canViewCompleteDetails =
    ['Admin', 'Super Admin', 'HR Manager', 'HR Executive'].includes(currentUser?.role || '') ||
    (!rbacActive ? false : hasPermission('employees.active.edit'))
  const canDeactivate = !isHrExecutive && (isHrManager || !rbacActive || hasPermission('employees.active.delete'))
  const shouldHideAction = rbacActive
    ? isHrExecutive || (!hasPermission('employees.active.edit') && !hasPermission('employees.active.delete') && !isHrManager)
    : isCoordinator || isSeniorCoordinator || isHrExecutive
  
  const load = async () => {
    setLoading(true)
    try {
      const data = await apiRequest<Employee[]>('/employees?isActive=true')
      setItems(data)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    load()
  }, [])

  const openPasswordReset = (id: string, name: string) => {
    setPasswordReset({ id, name })
    setNewPassword('')
    setConfirmPassword('')
  }

  const resetPassword = async () => {
    if (!passwordReset) return
    const password = newPassword.trim()
    if (password.length < 6) {
      toast.error('New password must be at least 6 characters')
      return
    }
    if (password !== confirmPassword.trim()) {
      toast.error('Passwords do not match')
      return
    }
    setPasswordBusy(true)
    try {
      await apiRequest(`/employees/${passwordReset.id}/reset-password`, {
        method: 'PUT',
        body: JSON.stringify({ newPassword: password }),
      })
      toast.success(`Password updated for ${passwordReset.name}. They can sign in with the new password.`)
      setPasswordReset(null)
      setNewPassword('')
      setConfirmPassword('')
    } catch (e: any) {
      toast.error(e?.message || 'Failed to reset password')
    } finally {
      setPasswordBusy(false)
    }
  }

  const openRecovery = (id: string, name: string) => {
    setRecovery({ id, name })
    setRecoveryTarget('')
    setRecoveryResult('')
  }

  const issueRecovery = async () => {
    if (!recovery) return
    setRecoveryBusy(true)
    try {
      const result = await apiRequest<{ code: string; expiresAt: string; message: string }>(
        `/employees/${recovery.id}/recovery-grant`,
        { method: 'POST', body: JSON.stringify({ target: recoveryTarget.trim() }) },
      )
      setRecoveryResult(`${result.code} — works once, until ${new Date(result.expiresAt).toLocaleString()}. It is not shown again.`)
      toast.success('Recovery code created')
    } catch (e: any) {
      toast.error(e?.message || 'Failed to create recovery code')
    } finally {
      setRecoveryBusy(false)
    }
  }

  const resetDevice = async (id: string, name: string) => {
    if (!confirm(`Reset the app device for ${name}? Their next app login binds the phone they use.`)) return
    try {
      await apiRequest(`/employees/${id}/reset-device`, { method: 'PUT', body: JSON.stringify({}) })
      toast.success(`Device reset for ${name}. They can log in on their new phone now.`)
    } catch (e: any) {
      toast.error(e?.message || 'Failed to reset device')
    }
  }

  /** Edit opens the full form with every detail entered at creation. */
  const openEdit = (employee: Employee) => {
    router.push(`/dashboard/employees/edit/${employee._id}`)
  }

  const showCompleteDetails = async (employee: Employee) => {
    setLoadingDetails(employee._id)
    try {
      setSelectedEmployee(await apiRequest<Employee>(`/employees/${employee._id}`))
    } catch (e: any) {
      toast.error(e?.message || 'Failed to load complete employee details')
    } finally {
      setLoadingDetails(null)
    }
  }

  const displayCompanyNumber = (e: Employee) =>
    (e.phone && e.phone !== '0' ? e.phone : '') || '-'

  const deactivate = async () => {
    if (!offboarding?.status) {
      toast.error('Select an offboarding status')
      return
    }
    try {
      await apiRequest(`/employees/${offboarding.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          isActive: false,
          inactiveReason: 'manual',
          offboardingStatus: offboarding.status,
          offboardingChecklist: offboarding.checklist,
        }),
      })
      toast.success(`${offboarding.name} marked ${offboarding.status}`)
      setOffboarding(null)
      load()
    } catch (e: any) {
      toast.error(e?.message || 'Failed to deactivate')
    }
  }

  const roleOptions = Array.from(
    new Map(availableRoles.map((role) => [displayRoleName(role), role])).keys()
  )
  const isBdeView = roleFilter === 'BDE'
  const filtered = items
        .filter((e) => !roleFilter || displayRoleName(e.role) === roleFilter)
        .filter((e) =>
          e.name.toLowerCase().includes(q.toLowerCase()) ||
          e.email.toLowerCase().includes(q.toLowerCase()) ||
          (e.phone || '').includes(q) ||
          (e.cluster || '').toLowerCase().includes(q.toLowerCase()) ||
          (e.zone || '').toLowerCase().includes(q.toLowerCase()) ||
          (e.zones || []).some((z) => z.toLowerCase().includes(q.toLowerCase()))
        )
        .sort((a, b) => a.name.localeCompare(b.name))

  const zoneLabel = (e: Employee) => {
    const list = Array.isArray(e.zones) && e.zones.length ? e.zones : e.zone ? [e.zone] : []
    return list.filter(Boolean).join(', ') || '-'
  }

  return (
    <div className="space-y-6">
      <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">Employees List</h1>
      <div className="flex gap-2">
        <Select
          value={roleFilter || '__all__'}
          onValueChange={(value) => setRoleFilter(value === '__all__' ? '' : value)}
        >
          <SelectTrigger className="w-56 bg-white text-neutral-900">
            <SelectValue placeholder="All roles" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="__all__">All roles</SelectItem>
            {roleOptions.map((role) => (
              <SelectItem key={role} value={role}>{role}</SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Input placeholder="Search name/email/company number/cluster" value={q} onChange={(e) => setQ(e.target.value)} />
        <Button onClick={load}>Refresh</Button>
      </div>
      <Card className="p-0 overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-neutral-600 border-b bg-neutral-50">
              <th className="py-2 px-3 text-left">Employee code</th>
              <th className="py-2 px-3 text-left">Name</th>
              <th className="py-2 px-3 text-left">Email</th>
              <th className="py-2 px-3">Company Contact No</th>
              <th className="py-2 px-3">Role</th>
              <th className="py-2 px-3">Department</th>
              <th className="py-2 px-3">Zone</th>
              {isBdeView && <th className="py-2 px-3">Cluster</th>}
              {canViewCompleteDetails && <th className="py-2 px-3">Details</th>}
              {!shouldHideAction && <th className="py-2 px-3">Action</th>}
            </tr>
          </thead>
          <tbody>
            {!loading && filtered.map((e) => (
              <tr key={e._id} className="border-b last:border-0">
                <td className="py-2 px-3">{formatEmployeeCode(e.empCode, '-')}</td>
                <td className="py-2 px-3">{e.name}</td>
                <td className="py-2 px-3">{e.email}</td>
                <td className="py-2 px-3 text-center">{displayCompanyNumber(e)}</td>
                <td className="py-2 px-3 text-center">{displayRoleName(e.role)}</td>
                <td className="py-2 px-3 text-center">{e.department || '-'}</td>
                <td className="py-2 px-3 text-center">{zoneLabel(e)}</td>
                {isBdeView && <td className="py-2 px-3 text-center">{e.cluster || '-'}</td>}
                {canViewCompleteDetails && (
                  <td className="py-2 px-3 text-center">
                    <Button
                      size="sm"
                      variant="outline"
                      disabled={loadingDetails !== null}
                      onClick={() => void showCompleteDetails(e)}
                    >
                      <Eye className="mr-1 h-3 w-3" />
                      {loadingDetails === e._id ? 'Loading…' : 'View details'}
                    </Button>
                  </td>
                )}
                {!shouldHideAction && (
                  <td className="py-2 px-3 text-right">
                    <div className="flex gap-2 justify-end">
                      {!isHrExecutive && (
                        <Can permission="employees.active.edit">
                          <Button size="sm" variant="outline" onClick={() => openEdit(e)}>
                            <Pencil className="w-3 h-3 mr-1" />
                            Edit
                          </Button>
                          <Button size="sm" variant="secondary" onClick={() => openPasswordReset(e._id, e.name)}>
                            Reset Password
                          </Button>
                        </Can>
                      )}
                      {canResetDevice && (
                        <>
                          <Button size="sm" variant="secondary" onClick={() => resetDevice(e._id, e.name)}>
                            Reset Device
                          </Button>
                          <Button size="sm" variant="outline" onClick={() => openRecovery(e._id, e.name)}>
                            Recovery code
                          </Button>
                        </>
                      )}
                      {canDeactivate && (
                        <Button size="sm" variant="outline" className="text-amber-700 border-amber-300" onClick={() => setOffboarding({ id: e._id, name: e.name, status: '', checklist: [] })}>
                          Deactivate
                        </Button>
                      )}
                    </div>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
        {!loading && filtered.length === 0 && (
          <div className="p-4 text-neutral-500">
            {roleFilter ? 'No employees for this role' : 'No active employees'}
          </div>
        )}
      </Card>

      {selectedEmployee && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="Complete employee details"
        >
          <Card className="max-h-[90vh] w-full max-w-5xl overflow-y-auto bg-neutral-50 p-5">
            <div className="mb-4 flex items-start justify-between gap-4">
              <div>
                <h2 className="text-xl font-semibold">
                  {selectedEmployee.name || 'Employee'} — Complete details
                </h2>
                <p className="text-sm text-neutral-500">
                  {formatEmployeeCode(selectedEmployee.empCode, 'No employee code')} · Active employee
                </p>
              </div>
              <div className="flex gap-2">
                {!shouldHideAction && !isHrExecutive && (
                  <Can permission="employees.active.edit">
                    <Button variant="outline" onClick={() => openEdit(selectedEmployee)}>
                      <Pencil className="mr-1 h-3 w-3" />
                      Edit
                    </Button>
                  </Can>
                )}
                <Button variant="outline" onClick={() => setSelectedEmployee(null)}>Close</Button>
              </div>
            </div>
            <EmployeeDetailsView employee={selectedEmployee} employees={items} products={productOptions} />
          </Card>
        </div>
      )}

      <Dialog open={Boolean(passwordReset)} onOpenChange={(open) => !open && !passwordBusy && setPasswordReset(null)}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Reset password for {passwordReset?.name}</DialogTitle>
            <DialogDescription>
              Enter the new password. The employee signs in with their company number and this password. Their data and phone stay unchanged.
            </DialogDescription>
          </DialogHeader>
          <Input
            type="password"
            autoComplete="new-password"
            value={newPassword}
            onChange={(e) => setNewPassword(e.target.value)}
            placeholder="New password (min 6 characters)"
          />
          <Input
            type="password"
            autoComplete="new-password"
            value={confirmPassword}
            onChange={(e) => setConfirmPassword(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') void resetPassword() }}
            placeholder="Confirm new password"
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setPasswordReset(null)} disabled={passwordBusy}>Cancel</Button>
            <Button onClick={() => void resetPassword()} disabled={passwordBusy || !newPassword.trim() || !confirmPassword.trim()}>
              {passwordBusy ? 'Resetting…' : 'Reset'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={Boolean(recovery)} onOpenChange={(open) => !open && setRecovery(null)}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Recovery code for {recovery?.name}</DialogTitle>
            <DialogDescription>
              Enter the phone ID (android- or ios-) or the installation code shown on that phone.
              The code works once, for 15 minutes, and only for that phone.
            </DialogDescription>
          </DialogHeader>
          <Input
            value={recoveryTarget}
            onChange={(e) => setRecoveryTarget(e.target.value)}
            placeholder="Phone ID or installation code"
          />
          {recoveryResult ? <p className="text-sm font-medium text-neutral-900">{recoveryResult}</p> : null}
          <DialogFooter>
            <Button variant="outline" onClick={() => setRecovery(null)}>Close</Button>
            <Button onClick={() => void issueRecovery()} disabled={recoveryBusy || !recoveryTarget.trim()}>
              {recoveryBusy ? 'Creating…' : 'Create code'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
      <Dialog open={Boolean(offboarding)} onOpenChange={(open) => !open && setOffboarding(null)}>
        <DialogContent className="sm:max-w-[520px]">
          <DialogHeader>
            <DialogTitle>Offboarding status</DialogTitle>
            <DialogDescription>
              {offboarding?.name} leaves the active list. Choose how they are leaving.
            </DialogDescription>
          </DialogHeader>
          <Select value={offboarding?.status || undefined} onValueChange={(status) => setOffboarding((current) => current ? { ...current, status } : current)}>
            <SelectTrigger>
              <SelectValue placeholder="Select status" />
            </SelectTrigger>
            <SelectContent>
              {['Termination', 'Notice Period', 'Resignation', 'Abscond'].map((status) => (
                <SelectItem key={status} value={status}>{status}</SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div className="space-y-2">
            <p className="text-sm font-medium text-neutral-800">Offboarding checklist</p>
            {OFFBOARDING_ITEMS.map((item) => (
              <label key={item} className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  checked={Boolean(offboarding?.checklist.includes(item))}
                  onChange={() => {
                    setOffboarding((current) => {
                      if (!current) return current
                      const checklist = current.checklist.includes(item)
                        ? current.checklist.filter((value) => value !== item)
                        : [...current.checklist, item]
                      return { ...current, checklist }
                    })
                  }}
                />
                {item}
              </label>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setOffboarding(null)}>Cancel</Button>
            <Button onClick={() => void deactivate()}>Save</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}





