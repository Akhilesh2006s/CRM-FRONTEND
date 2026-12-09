'use client'

import { todayDateString } from '@/lib/todayDate'
import { useCallback, useEffect, useState } from 'react'
import { Card } from '@/components/ui/card'
import { apiRequest } from '@/lib/api'
import { Input } from '@/components/ui/input'
import { Button } from '@/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { getCurrentUser } from '@/lib/auth'
import {
  followUpLineError,
  followUpLineFromLead,
  followUpLinePayload,
  followUpStatusOptions,
  isDroppedStatus,
  isPricedStatus,
  newCrossSaleFollowUpLine,
  withFollowUpStatus,
  type RenewalFollowUpLine,
} from '@/lib/renewalFollowUp'
import { useProducts } from '@/hooks/useProducts'
import { toast } from 'sonner'
import { captureSubmitGps } from '@/lib/submitGps'
import { sanitizePhoneInput, validatePhoneDigits } from '@/lib/phone'
import { ArrowLeft, MapPin, Edit, History, X, AlertCircle } from 'lucide-react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { DueRenewalsCard, type DueRenewalRow } from '@/components/clients/DueRenewalsCard'
import { RenewalSchoolsCard } from '@/components/clients/RenewalSchoolsCard'
import { ContractEditor } from '@/components/clients/ContractEditor'

type DcOrderSearchRow = {
  _id: string
  school_name?: string
  school_code?: string
  dc_code?: string
  contact_person?: string
  contact_mobile?: string
  zone?: string
  location?: string
  city?: string
  state?: string
  region?: string
  area?: string
  pincode?: string
  strength?: number
  address?: string
  school_type?: string
  products?: Array<{ product_name?: string; quantity?: number; term?: string }>
  status?: string
  contract_years?: number
  contract_start?: string
  contract_end?: string
}

type Lead = {
  _id: string
  lead_type?: string
  school_name?: string
  school_code?: string
  contact_person?: string
  contact_mobile?: string
  zone?: string
  status?: string
  priority?: string
  follow_up_date?: string
  location?: string
  strength?: number
  createdAt?: string
  remarks?: string
  recommendations?: string
  school_id?: string | DcOrderSearchRow
  products?: Array<{
    product_name?: string
    product?: string
    term?: string
    status?: string
    strength?: number
    chance?: number
    renewal_pct?: number
    is_from_previous_dc?: boolean
    quantity?: number
  }> | string
}


/** What the BDE expects for each product this year. */
type RenewalOption = 'renewed' | 'not_renewed' | 'cross_sale'

const RENEWAL_OPTION_LABELS: Record<RenewalOption, string> = {
  renewed: 'Renewed',
  not_renewed: 'Not Renewed',
  cross_sale: 'Cross-Sale',
}

type RenewalProductLine = {
  product_name: string
  term: string
  strength: number | ''
  unit_price: number | ''
  renewal_pct: number | ''
  isFromPreviousDc: boolean
  option: RenewalOption
  reason: string
}

const newCrossSaleLine = (): RenewalProductLine => ({
  product_name: '',
  term: 'Term 1',
  strength: '',
  unit_price: '',
  renewal_pct: 100,
  isFromPreviousDc: false,
  option: 'cross_sale',
  reason: '',
})

function dedupeSchoolProducts(products?: DcOrderSearchRow['products']) {
  const seen = new Set<string>()
  const out: Array<{ product_name: string; term: string }> = []
  for (const p of products || []) {
    const name = (p.product_name || '').trim()
    if (!name) continue
    const term = p.term || 'Term 1'
    const key = `${name}::${term}`
    if (seen.has(key)) continue
    seen.add(key)
    out.push({ product_name: name, term })
  }
  return out
}

function buildRenewProductsFromSchool(school: DcOrderSearchRow | null): RenewalProductLine[] {
  const deduped = dedupeSchoolProducts(school?.products)
  if (deduped.length > 0) {
    return deduped.map((p): RenewalProductLine => ({
      product_name: p.product_name,
      term: p.term,
      strength: '',
      unit_price: '',
      renewal_pct: '',
      isFromPreviousDc: true,
      option: 'renewed',
      reason: '',
    }))
  }
  return [newCrossSaleLine()]
}

function productRenewalPctDisplay(p: {
  renewal_pct?: number
  chance?: number
}): string | null {
  const raw = p.renewal_pct ?? p.chance
  if (raw == null || raw === '') return null
  const n = Number(raw)
  if (!Number.isFinite(n)) return null
  return `${n}%`
}

function productStrengthDisplay(p: { strength?: number; quantity?: number }): number | null {
  const n = Number(p.strength ?? p.quantity)
  if (!Number.isFinite(n) || n <= 0) return null
  return n
}

function formatRenewalProductMeta(p: {
  strength?: number
  quantity?: number
  renewal_pct?: number
  chance?: number
}): string {
  const parts: string[] = []
  const strength = productStrengthDisplay(p)
  const pct = productRenewalPctDisplay(p)
  if (strength != null) parts.push(`Strength: ${strength}`)
  if (pct) parts.push(`Chance: ${pct}`)
  return parts.join(' · ')
}

export default function RenewalLeadsPage() {
  const router = useRouter()
  const currentUser = getCurrentUser()
  const { productNames: availableProductNames } = useProducts()
  const [leads, setLeads] = useState<Lead[]>([])
  const [allLeads, setAllLeads] = useState<Lead[]>([])
  const [loading, setLoading] = useState(true)
  const [zones, setZones] = useState<string[]>([])
  const [timeoutError, setTimeoutError] = useState(false)

  const [zone, setZone] = useState('')
  const [schoolName, setSchoolName] = useState('')
  const [contactMobile, setContactMobile] = useState('')

  const [updateModalOpen, setUpdateModalOpen] = useState(false)
  const [selectedLead, setSelectedLead] = useState<Lead | null>(null)
  const [updateForm, setUpdateForm] = useState({
    follow_up_date: '',
    status: '',
    remarks: '',
    recommendations: '',
    productsInterested: [] as RenewalFollowUpLine[],
  })
  const [updating, setUpdating] = useState(false)

  const [historyModalOpen, setHistoryModalOpen] = useState(false)
  const [historyLead, setHistoryLead] = useState<Lead | null>(null)
  const [history, setHistory] = useState<any[]>([])

  // Create renewal — school search
  const [schoolQuery, setSchoolQuery] = useState('')
  const [searchLoading, setSearchLoading] = useState(false)
  const [searchResults, setSearchResults] = useState<DcOrderSearchRow[]>([])
  const [selectedSchool, setSelectedSchool] = useState<DcOrderSearchRow | null>(null)
  const [schoolDetailLoading, setSchoolDetailLoading] = useState(false)
  const [renewContactPerson, setRenewContactPerson] = useState('')
  const [renewContactMobile, setRenewContactMobile] = useState('')
  const [renewRemarks, setRenewRemarks] = useState('')
  const [renewRecommendations, setRenewRecommendations] = useState('')
  const [renewProducts, setRenewProducts] = useState<RenewalProductLine[]>([newCrossSaleLine()])
  const [creatingRenewal, setCreatingRenewal] = useState(false)
  const [dueRefreshKey, setDueRefreshKey] = useState(0)
  const isAdmin = currentUser?.role === 'Admin' || currentUser?.role === 'Super Admin'

  useEffect(() => {
    loadLeads()
  }, [])

  useEffect(() => {
    applyFilters()
  }, [allLeads, zone, schoolName, contactMobile])

  const loadLeads = async () => {
    setLoading(true)
    setTimeoutError(false)
    const timeoutId = setTimeout(() => {
      setTimeoutError(true)
      setLoading(false)
      toast.error('Loading is taking longer than expected.')
    }, 12000)

    try {
      if (!currentUser?._id) {
        toast.error('User not found')
        clearTimeout(timeoutId)
        return
      }

      const leadsResponse = await apiRequest<any>(
        `/leads?employee=${currentUser._id}&lead_type=renewal&limit=500`
      ).catch(() => ({ data: [] }))

      const allData = Array.isArray(leadsResponse) ? leadsResponse : leadsResponse?.data || []
      const active = (allData as Lead[]).filter((lead) => {
        const s = lead.status
        return s !== 'Closed' && s !== 'Saved'
      })

      setAllLeads(active)
      const uniqueZones = Array.from(new Set(active.map((l) => l.zone).filter(Boolean))) as string[]
      setZones(uniqueZones.sort())
      clearTimeout(timeoutId)
    } catch (err: any) {
      clearTimeout(timeoutId)
      toast.error('Failed to load renewal leads')
      console.error(err)
    } finally {
      setLoading(false)
    }
  }

  const applyFilters = () => {
    let filtered = [...allLeads]
    if (zone && zone !== 'all') filtered = filtered.filter((l) => l.zone?.toLowerCase().includes(zone.toLowerCase()))
    if (contactMobile) filtered = filtered.filter((l) => l.contact_mobile?.includes(contactMobile))
    if (schoolName) filtered = filtered.filter((l) => l.school_name?.toLowerCase().includes(schoolName.toLowerCase()))
    filtered.sort((a, b) => {
      const aTime = a.createdAt ? new Date(a.createdAt).getTime() : 0
      const bTime = b.createdAt ? new Date(b.createdAt).getTime() : 0
      return bTime - aTime
    })
    setLeads(filtered)
  }

  const runSchoolSearch = useCallback(async (q: string) => {
    const t = q.trim()
    if (t.length < 2) {
      setSearchResults([])
      return
    }
    setSearchLoading(true)
    try {
      const res = await apiRequest<{ data: DcOrderSearchRow[] }>(
        `/dc-orders/renewal-search?q=${encodeURIComponent(t)}&limit=25`
      )
      setSearchResults(Array.isArray(res?.data) ? res.data : [])
    } catch {
      toast.error('School search failed')
      setSearchResults([])
    } finally {
      setSearchLoading(false)
    }
  }, [])

  useEffect(() => {
    const t = setTimeout(() => runSchoolSearch(schoolQuery), 350)
    return () => clearTimeout(t)
  }, [schoolQuery, runSchoolSearch])

  const displayField = (v?: string | number | null) => {
    if (v === undefined || v === null) return '—'
    const s = String(v).trim()
    return s || '—'
  }

  const mergeDcOrderIntoRow = (row: DcOrderSearchRow, full: Record<string, unknown>): DcOrderSearchRow => ({
    _id: row._id,
    school_name: (full.school_name as string) ?? row.school_name,
    school_code: (full.school_code as string) ?? row.school_code,
    dc_code: (full.dc_code as string) ?? row.dc_code,
    contact_person: (full.contact_person as string) ?? row.contact_person,
    contact_mobile: (full.contact_mobile as string) ?? row.contact_mobile,
    zone: (full.zone as string) ?? row.zone,
    location: (full.location as string) ?? row.location,
    city: (full.city as string) ?? row.city,
    state: (full.state as string) ?? row.state,
    region: (full.region as string) ?? row.region,
    area: (full.area as string) ?? row.area,
    pincode: (full.pincode as string) ?? row.pincode,
    strength: (full.strength as number) ?? row.strength,
    address: (full.address as string) ?? row.address,
    school_type: (full.school_type as string) ?? row.school_type,
    contract_years: (full.contract_years as number) ?? row.contract_years,
    contract_start: (full.contract_start as string) ?? row.contract_start,
    contract_end: (full.contract_end as string) ?? row.contract_end,
    products: Array.isArray(full.products) ? (full.products as DcOrderSearchRow['products']) : row.products,
    status: (full.status as string) ?? row.status,
  })

  const selectSchool = async (row: DcOrderSearchRow) => {
    setSearchResults([])
    setSchoolQuery(row.school_name || '')
    setSelectedSchool(row)
    setRenewProducts(buildRenewProductsFromSchool(row))
    setRenewContactPerson(row.contact_person || '')
    setRenewContactMobile(row.contact_mobile || '')
    setSchoolDetailLoading(true)
    try {
      const full = await apiRequest<Record<string, unknown>>(`/dc-orders/${row._id}`)
      if (full && typeof full === 'object' && (full as { _id?: string })._id) {
        const merged = mergeDcOrderIntoRow(row, full)
        setSelectedSchool(merged)
        setRenewProducts(buildRenewProductsFromSchool(merged))
        setRenewContactPerson(
          String((full as { contact_person?: string }).contact_person || '').trim() ||
            row.contact_person ||
            ''
        )
        setRenewContactMobile(
          String((full as { contact_mobile?: string }).contact_mobile || '').trim() ||
            row.contact_mobile ||
            ''
        )
      } else {
        setRenewProducts(buildRenewProductsFromSchool(row))
      }
    } catch {
      toast.error('Could not load full school record; showing search summary.')
    } finally {
      setSchoolDetailLoading(false)
    }
  }

  const schoolDisplayCode = (row: DcOrderSearchRow | null) => {
    if (!row) return '-'
    return (row.school_code || row.dc_code || '').trim() || '-'
  }

  const addRenewProduct = () => {
    setRenewProducts((p) => [...p, newCrossSaleLine()])
  }

  const removeRenewProduct = (i: number) => {
    setRenewProducts((p) => p.filter((_, idx) => idx !== i))
  }

  const updateRenewProduct = (
    i: number,
    field: keyof RenewalProductLine,
    value: string | number | boolean
  ) => {
    setRenewProducts((p) =>
      p.map((row, idx) => (idx === i ? { ...row, [field]: value } : row))
    )
  }

  const priorDcProducts = renewProducts.filter((r) => r.isFromPreviousDc)
  const additionalProducts = renewProducts.filter((r) => !r.isFromPreviousDc)

  /** Strength / Price / Chance for Renewed and Cross-Sale; the reason for Not Renewed. */
  const renderLineFields = (row: RenewalProductLine, i: number) => {
    const numberValue = (v: number | '') => (v === '' ? '' : v)
    const setNumber = (field: 'strength' | 'unit_price' | 'renewal_pct', value: string) =>
      updateRenewProduct(i, field, value === '' ? '' : Number(value) || '')
    if (row.option === 'not_renewed') {
      return (
        <div className="space-y-1">
          <Label className="text-xs text-neutral-600">Reason for not renewing *</Label>
          <Input
            placeholder="e.g. Budget cut, moved to another vendor"
            value={row.reason}
            onChange={(e) => updateRenewProduct(i, 'reason', e.target.value)}
            disabled={!selectedSchool}
          />
        </div>
      )
    }
    return (
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <div className="space-y-1">
          <Label className="text-xs text-neutral-600">Strength (students) *</Label>
          <Input
            type="number"
            min={1}
            placeholder="e.g. 120"
            value={numberValue(row.strength)}
            onChange={(e) => setNumber('strength', e.target.value)}
            disabled={!selectedSchool}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-neutral-600">Price per student (₹) *</Label>
          <Input
            type="number"
            min={1}
            placeholder="e.g. 1500"
            value={numberValue(row.unit_price)}
            onChange={(e) => setNumber('unit_price', e.target.value)}
            disabled={!selectedSchool}
          />
        </div>
        <div className="space-y-1">
          <Label className="text-xs text-neutral-600">Chance (%) *</Label>
          <Input
            type="number"
            min={1}
            max={100}
            placeholder="1 to 100"
            value={numberValue(row.renewal_pct)}
            onChange={(e) => setNumber('renewal_pct', e.target.value)}
            disabled={!selectedSchool}
          />
        </div>
      </div>
    )
  }

  const submitRenewalLead = async () => {
    if (!selectedSchool?._id) {
      toast.error('Select an existing school from search')
      return
    }
    if (!renewContactPerson.trim() || !renewContactMobile.trim()) {
      toast.error('Contact person and mobile are required')
      return
    }
    const mobileCheck = validatePhoneDigits(renewContactMobile, { required: true })
    if (!mobileCheck.ok) {
      toast.error(mobileCheck.message)
      return
    }
    const rows = renewProducts.filter((r) => r.product_name.trim())
    if (rows.length === 0) {
      toast.error('Add at least one product')
      return
    }
    for (const r of rows) {
      if (r.option === 'not_renewed') {
        if (!r.reason.trim()) {
          toast.error(`Enter why ${r.product_name} was not renewed`)
          return
        }
        continue
      }
      const strength = Number(r.strength)
      const price = Number(r.unit_price)
      const pct = Number(r.renewal_pct)
      if (!(strength > 0) || !(price > 0) || !(pct >= 1 && pct <= 100)) {
        toast.error(`${r.product_name}: enter Strength, Price and Chance % (1 to 100)`)
        return
      }
    }
    const products = rows.map((r) =>
      r.option === 'not_renewed'
        ? {
            product_name: r.product_name.trim(),
            term: r.term,
            renewal_option: r.option,
            not_interested_reason: r.reason.trim(),
            is_from_previous_dc: r.isFromPreviousDc,
          }
        : {
            product_name: r.product_name.trim(),
            quantity: Number(r.strength),
            strength: Number(r.strength),
            term: r.term,
            unit_price: Number(r.unit_price),
            renewal_pct: Number(r.renewal_pct),
            renewal_option: r.option,
            is_from_previous_dc: r.isFromPreviousDc,
          }
    )
    setCreatingRenewal(true)
    try {
      // GPS hit for the lead submit (spec 3.3): always sent; a failed capture is sent as such and shown.
      const { gps, warning } = await captureSubmitGps()
      if (warning) toast.warning(`${warning} The lead is still saved; the missing location is recorded.`)
      await apiRequest('/leads/create', {
        method: 'POST',
        body: JSON.stringify({
          gps,
          lead_type: 'renewal',
          school_id: selectedSchool._id,
          contact_person: renewContactPerson.trim(),
          contact_mobile: renewContactMobile.trim(),
          remarks: renewRemarks,
          recommendations: renewRecommendations,
          products,
        }),
      })
      toast.success('Renewal lead created')
      setDueRefreshKey((key) => key + 1)
      setSelectedSchool(null)
      setSchoolQuery('')
      setRenewRemarks('')
      setRenewRecommendations('')
      setRenewProducts([newCrossSaleLine()])
      await loadLeads()
    } catch (e: any) {
      toast.error(e?.message || 'Failed to create renewal lead')
    } finally {
      setCreatingRenewal(false)
    }
  }

  const formatDate = (dateString?: string) => {
    if (!dateString) return '-'
    try {
      return new Date(dateString).toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' })
    } catch {
      return '-'
    }
  }

  const formatDateTime = (dateString?: string) => {
    if (!dateString) return '-'
    try {
      return new Date(dateString).toLocaleString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: true })
    } catch {
      return '-'
    }
  }

  const getPriorityColor = (priority?: string) => {
    switch (priority?.toLowerCase()) {
      case 'hot':
        return 'bg-red-100 text-red-800'
      case 'warm':
        return 'bg-orange-100 text-orange-800'
      case 'cold':
        return 'bg-blue-100 text-blue-800'
      default:
        return 'bg-gray-100 text-gray-800'
    }
  }

  const leadSchoolCode = (lead: Lead) => {
    if (lead.school_code) return lead.school_code
    const sid = lead.school_id
    if (sid && typeof sid === 'object') {
      return (sid.school_code || sid.dc_code || '').trim() || '-'
    }
    return '-'
  }

  const openUpdateModal = (lead: Lead) => {
    setSelectedLead(lead)
    setUpdateForm({
      follow_up_date: '',
      status: lead.priority || 'Hot',
      remarks: '',
      recommendations: lead.recommendations || '',
      productsInterested: Array.isArray(lead.products) ? lead.products.map(followUpLineFromLead) : [],
    })
    setUpdateModalOpen(true)
  }

  const closeUpdateModal = () => {
    setUpdateModalOpen(false)
    setSelectedLead(null)
    setUpdateForm({
      follow_up_date: '',
      status: '',
      remarks: '',
      recommendations: '',
      productsInterested: [],
    })
  }

  const handleUpdateLead = async () => {
    if (!selectedLead) return
    if (!updateForm.follow_up_date?.trim()) {
      toast.error('Next Follow-up Date is required')
      return
    }
    if (!updateForm.status?.trim()) {
      toast.error('Lead Priority is required')
      return
    }
    if (!updateForm.remarks?.trim()) {
      toast.error('Remarks is required')
      return
    }
    const productRows = updateForm.productsInterested.filter((p) => p.product_name?.trim())
    if (productRows.length === 0) {
      toast.error('Add at least one product')
      return
    }
    const lineError = productRows.map(followUpLineError).find(Boolean)
    if (lineError) {
      toast.error(lineError)
      return
    }
    setUpdating(true)
    try {
      const payload: any = {
        follow_up_date: new Date(updateForm.follow_up_date).toISOString(),
        priority: updateForm.status,
        remarks: updateForm.remarks,
        recommendations: updateForm.recommendations,
      }
      payload.productsInterested = productRows.map(followUpLinePayload)

      await apiRequest(`/leads/${selectedLead._id}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      })
      toast.success('Follow-up saved')
      closeUpdateModal()
      await loadLeads()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to update')
    } finally {
      setUpdating(false)
    }
  }

  const openHistoryModal = async (lead: Lead) => {
    setHistoryLead(lead)
    setHistoryModalOpen(true)
    setHistory([])
    try {
      const full = await apiRequest<any>(`/leads/${lead._id}`)
      let historyData: any[] = Array.isArray(full?.updateHistory) ? [...full.updateHistory] : []
      if (historyData.length === 0 && lead.createdAt) {
        historyData = [
          {
            follow_up_date: lead.follow_up_date || null,
            remarks: lead.remarks || 'Renewal lead created',
            priority: lead.priority || 'Warm',
            updatedAt: lead.createdAt,
            updatedBy: { name: 'System' },
          },
        ]
      }
      historyData.sort(
        (a, b) => new Date(b.updatedAt || 0).getTime() - new Date(a.updatedAt || 0).getTime()
      )
      setHistory(historyData)
    } catch {
      toast.error('Could not load history')
    }
  }

  const closeHistoryModal = () => {
    setHistoryModalOpen(false)
    setHistoryLead(null)
    setHistory([])
  }

  const addInterestedProduct = () => {
    setUpdateForm((prev) => ({
      ...prev,
      productsInterested: [
        ...prev.productsInterested,
        newCrossSaleFollowUpLine(),
      ],
    }))
  }

  const removeInterestedProduct = (index: number) => {
    setUpdateForm((prev) => ({
      ...prev,
      productsInterested: prev.productsInterested.filter((_, i) => i !== index),
    }))
  }

  const updateInterestedProduct = (index: number, patch: Partial<RenewalFollowUpLine>) => {
    setUpdateForm((prev) => ({
      ...prev,
      productsInterested: prev.productsInterested.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }))
  }

  const setInterestedProductStatus = (index: number, status: string) => {
    setUpdateForm((prev) => ({
      ...prev,
      productsInterested: prev.productsInterested.map((item, i) =>
        i === index ? withFollowUpStatus(item, status) : item
      ),
    }))
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between">
        <div className="flex items-center gap-4">
          <Link href="/dashboard/leads/add">
            <Button variant="ghost" size="sm">
              <ArrowLeft className="w-4 h-4 mr-2" />
              Back
            </Button>
          </Link>
          <div>
            <h1 className="text-2xl md:text-3xl font-semibold text-neutral-900">Renewal Leads</h1>
            <p className="text-sm text-neutral-600 mt-1">
              Existing schools only — search, minimal input, same pipeline as follow-ups
            </p>
          </div>
        </div>
        <Link href="/dashboard/leads/add">
          <Button variant="outline" size="sm">
            New school? Use Add Lead
          </Button>
        </Link>
      </div>

      <DueRenewalsCard
        refreshKey={dueRefreshKey}
        onStartRenewal={(row: DueRenewalRow) => {
          selectSchool({ ...row, products: [] })
          document.getElementById('create-renewal-lead')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}
      />

      <RenewalSchoolsCard
        refreshKey={dueRefreshKey}
        onRenew={(row) => {
          // Opens the renewal lead page for this school, from the deal its products were bought on.
          selectSchool({
            _id: row.renewalOrderId || row._id,
            school_name: row.school_name,
            school_code: row.school_code,
            contact_person: row.contact_person,
            contact_mobile: row.contact_mobile,
            zone: row.zone,
            area: row.area,
            city: row.city,
            products: [],
          } as DcOrderSearchRow)
          document.getElementById('create-renewal-lead')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
        }}
      />

      <Card id="create-renewal-lead" className="p-4 border-emerald-200 bg-emerald-50/40">
        <h2 className="text-lg font-semibold text-emerald-900 mb-3">Create renewal lead</h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="space-y-3">
            <div>
              <Label>Search school (name or code)</Label>
              <Input
                placeholder="Type at least 2 characters…"
                value={schoolQuery}
                onChange={(e) => {
                  setSchoolQuery(e.target.value)
                  if (!e.target.value) setSelectedSchool(null)
                }}
              />
              {searchLoading && <p className="text-xs text-neutral-500 mt-1">Searching…</p>}
              {!selectedSchool && searchResults.length > 0 && (
                <div className="mt-2 max-h-48 overflow-y-auto border rounded-md bg-white shadow-sm">
                  {searchResults.map((r) => (
                    <button
                      key={r._id}
                      type="button"
                      className="w-full text-left px-3 py-2 text-sm hover:bg-emerald-50 border-b last:border-0"
                      onClick={() => selectSchool(r)}
                    >
                      <div className="font-medium text-neutral-900">{r.school_name}</div>
                      <div className="text-xs text-neutral-600">
                        Code: {schoolDisplayCode(r)} · {r.zone || '—'} · {r.contact_mobile || '—'}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </div>

            {selectedSchool && (
              <div className="rounded-md border bg-white p-3 text-sm space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="font-semibold text-emerald-800">Selected school</div>
                  {schoolDetailLoading && (
                    <span className="text-xs text-neutral-500">Loading full record…</span>
                  )}
                </div>
                <div>
                  <span className="text-neutral-500">Name:</span>{' '}
                  <span className="font-medium">{selectedSchool.school_name}</span>
                </div>
                <div>
                  <span className="text-neutral-500">Code:</span>{' '}
                  <span className="font-mono text-blue-700">{schoolDisplayCode(selectedSchool)}</span>
                </div>
                <div>
                  <span className="text-neutral-500">Zone:</span> {displayField(selectedSchool.zone)}
                </div>
                <div>
                  <span className="text-neutral-500">Address:</span>{' '}
                  <span className="whitespace-pre-wrap">{displayField(selectedSchool.address)}</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-1">
                  <div>
                    <span className="text-neutral-500">Pincode:</span>{' '}
                    {displayField(selectedSchool.pincode)}
                  </div>
                  <div>
                    <span className="text-neutral-500">City:</span> {displayField(selectedSchool.city)}
                  </div>
                  <div>
                    <span className="text-neutral-500">State:</span> {displayField(selectedSchool.state)}
                  </div>
                  <div>
                    <span className="text-neutral-500">Region:</span> {displayField(selectedSchool.region)}
                  </div>
                  <div className="sm:col-span-2">
                    <span className="text-neutral-500">Area:</span> {displayField(selectedSchool.area)}
                  </div>
                </div>
                <div>
                  <span className="text-neutral-500">Location:</span> {displayField(selectedSchool.location)}
                </div>
                <div className="pt-1">
                  <div className="text-neutral-500 mb-1">Contract:</div>
                  <ContractEditor
                    key={`${selectedSchool._id}-${selectedSchool.contract_end || ''}`}
                    schoolId={selectedSchool._id}
                    contract={selectedSchool}
                    canEdit={isAdmin}
                    onSaved={(saved) => {
                      setSelectedSchool((prev) => (prev ? { ...prev, ...saved } as DcOrderSearchRow : prev))
                      setDueRefreshKey((key) => key + 1)
                    }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label>Contact person (editable)</Label>
                <Input
                  value={renewContactPerson}
                  onChange={(e) => setRenewContactPerson(e.target.value)}
                  disabled={!selectedSchool}
                />
              </div>
              <div>
                <Label>Mobile (editable)</Label>
                <Input
                  value={renewContactMobile}
                  onChange={(e) => setRenewContactMobile(sanitizePhoneInput(e.target.value))}
                  disabled={!selectedSchool}
                  inputMode="numeric"
                  maxLength={15}
                  placeholder="10 to 15 digits"
                />
              </div>
            </div>

            <div className="rounded-md border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
              For each product choose Renewed, Not Renewed or Cross-Sale. Renewed and Cross-Sale need
              Strength, Price (per student) and Chance %; Not Renewed needs the reason.
            </div>

            {selectedSchool && priorDcProducts.length > 0 && (
              <div className="space-y-2">
                <Label className="text-neutral-800">Previous DC products</Label>
                <p className="text-xs text-neutral-500">
                  Products the school took last year. Choose what is expected this year.
                </p>
                <div className="space-y-3">
                  {renewProducts.map((row, i) =>
                    !row.isFromPreviousDc ? null : (
                      <div key={`prior-${i}`} className="rounded-md border border-neutral-200 bg-white p-3 space-y-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <span className="flex-1 min-w-[160px] text-sm font-medium text-neutral-800">
                            {row.product_name}
                            <span className="text-xs font-normal text-neutral-500 ml-1">({row.term})</span>
                          </span>
                          <Select
                            value={row.option}
                            onValueChange={(v) => updateRenewProduct(i, 'option', v as RenewalOption)}
                            disabled={!selectedSchool}
                          >
                            <SelectTrigger className="w-[160px]">
                              <SelectValue />
                            </SelectTrigger>
                            <SelectContent>
                              {(Object.keys(RENEWAL_OPTION_LABELS) as RenewalOption[]).map((key) => (
                                <SelectItem key={key} value={key}>
                                  {RENEWAL_OPTION_LABELS[key]}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            onClick={() => removeRenewProduct(i)}
                            disabled={!selectedSchool}
                            aria-label={`Remove ${row.product_name}`}
                          >
                            <X className="h-4 w-4" />
                          </Button>
                        </div>
                        {renderLineFields(row, i)}
                      </div>
                    )
                  )}
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-neutral-800">Additional products (Cross-Sale)</Label>
                <Button type="button" size="sm" variant="outline" onClick={addRenewProduct} disabled={!selectedSchool}>
                  Add product
                </Button>
              </div>
              <div className="space-y-3">
                {renewProducts.map((row, i) =>
                  row.isFromPreviousDc ? null : (
                    <div key={`new-${i}`} className="rounded-md border border-neutral-200 bg-white p-3 space-y-3">
                      <div className="flex flex-wrap items-center gap-3">
                        <div className="flex-1 min-w-[160px]">
                          <Select
                            value={row.product_name || undefined}
                            onValueChange={(v) => updateRenewProduct(i, 'product_name', v)}
                            disabled={!selectedSchool}
                          >
                            <SelectTrigger>
                              <SelectValue placeholder="Product" />
                            </SelectTrigger>
                            <SelectContent>
                              {availableProductNames.map((name) => (
                                <SelectItem key={name} value={name}>
                                  {name}
                                </SelectItem>
                              ))}
                            </SelectContent>
                          </Select>
                        </div>
                        <Select
                          value={row.term}
                          onValueChange={(v) => updateRenewProduct(i, 'term', v)}
                          disabled={!selectedSchool}
                        >
                          <SelectTrigger className="w-[120px]">
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="Term 1">Term 1</SelectItem>
                            <SelectItem value="Term 2">Term 2</SelectItem>
                            <SelectItem value="Both">Both</SelectItem>
                          </SelectContent>
                        </Select>
                        <span className="rounded bg-blue-100 px-2 py-1 text-xs font-medium text-blue-800">Cross-Sale</span>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          onClick={() => removeRenewProduct(i)}
                          disabled={!selectedSchool || (additionalProducts.length <= 1 && priorDcProducts.length === 0)}
                          aria-label="Remove product"
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                      {renderLineFields(row, i)}
                    </div>
                  )
                )}
                {selectedSchool && additionalProducts.length === 0 && priorDcProducts.length > 0 && (
                  <p className="text-xs text-neutral-500">Use Add product for a product the school did not take last year.</p>
                )}
              </div>
            </div>

            <div>
              <Label>Notes</Label>
              <Textarea
                className="bg-white text-neutral-900 border-neutral-300"
                value={renewRemarks}
                onChange={(e) => setRenewRemarks(e.target.value)}
                rows={3}
                disabled={!selectedSchool}
                placeholder="Optional context for this renewal…"
              />
            </div>

            <div>
              <Label>Recommendations</Label>
              <Textarea
                className="bg-white text-neutral-900 border-neutral-300"
                value={renewRecommendations}
                onChange={(e) => setRenewRecommendations(e.target.value)}
                rows={3}
                disabled={!selectedSchool}
                placeholder="Renewal recommendations for this school…"
              />
            </div>

            <Button
              className="w-full sm:w-auto bg-emerald-600 hover:bg-emerald-700"
              disabled={!selectedSchool || creatingRenewal}
              onClick={submitRenewalLead}
            >
              {creatingRenewal ? 'Saving…' : 'Submit renewal lead'}
            </Button>
          </div>
        </div>
      </Card>

      <Card className="p-4">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-4 mb-6">
          <div>
            <label className="text-sm font-medium text-neutral-700 mb-1 block">Zone</label>
            <Select value={zone || undefined} onValueChange={(v) => setZone(v === 'all' ? '' : v)}>
              <SelectTrigger>
                <SelectValue placeholder="All Zones" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Zones</SelectItem>
                {zones
                  .filter((z) => z && z.trim() !== '')
                  .map((z) => (
                    <SelectItem key={z} value={z}>
                      {z}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <label className="text-sm font-medium text-neutral-700 mb-1 block">School Name</label>
            <Input placeholder="Filter…" value={schoolName} onChange={(e) => setSchoolName(e.target.value)} />
          </div>
          <div>
            <label className="text-sm font-medium text-neutral-700 mb-1 block">Contact Mobile</label>
            <Input placeholder="Filter…" value={contactMobile} onChange={(e) => setContactMobile(e.target.value)} />
          </div>
          <div className="flex items-end">
            <Button variant="outline" onClick={loadLeads} className="w-full">
              Refresh
            </Button>
          </div>
        </div>

        {loading ? (
          <div className="p-8 text-center text-neutral-500">Loading renewal leads…</div>
        ) : leads.length === 0 ? (
          <div className="p-8 text-center text-neutral-500">
            {allLeads.length === 0
              ? 'No active renewal leads. Create one above or check Closed in reports.'
              : 'No leads match filters.'}
          </div>
        ) : (
          <div className="space-y-4">
            {timeoutError && (
              <Card className="p-6 bg-yellow-50 border-yellow-200">
                <div className="flex items-center gap-3">
                  <AlertCircle className="w-5 h-5 text-yellow-600" />
                  <div>
                    <p className="text-sm text-yellow-800">Request timed out. Try Refresh.</p>
                    <Button size="sm" variant="outline" className="mt-2" onClick={() => loadLeads()}>
                      Retry
                    </Button>
                  </div>
                </div>
              </Card>
            )}

            {leads.map((lead) => (
              <Card key={lead._id} className="p-5 border border-neutral-200 hover:shadow-md transition-shadow">
                <div className="space-y-4">
                  <div className="flex items-start justify-between gap-2 flex-wrap">
                    <div className="flex-1">
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <h3 className="text-lg font-bold text-emerald-700">{lead.school_name || 'School'}</h3>
                        <span className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 font-medium">
                          Renewal
                        </span>
                        <span className="text-xs text-neutral-500 font-mono">Code: {leadSchoolCode(lead)}</span>
                      </div>
                      {lead.location && (
                        <div className="flex items-center gap-1 text-sm text-neutral-600">
                          <MapPin className="w-4 h-4 text-emerald-600" />
                          <span>{lead.location}</span>
                        </div>
                      )}
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      className="text-purple-600"
                      onClick={() => router.push(`/dashboard/leads/close/${lead._id}`)}
                    >
                      Close Lead
                    </Button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
                    <div>
                      <span className="text-neutral-600">Contact:</span>
                      <span className="ml-2 font-medium">{lead.contact_person || '—'}</span>
                    </div>
                    <div>
                      <span className="text-neutral-600">Mobile:</span>
                      <span className="ml-2 font-medium">{lead.contact_mobile || '—'}</span>
                    </div>
                  </div>

                  <div className="space-y-2 text-sm">
                    {lead.remarks && (
                      <div>
                        <span className="text-neutral-600">Remarks:</span>
                        <span className="ml-2">{lead.remarks}</span>
                      </div>
                    )}
                    {lead.recommendations && (
                      <div>
                        <span className="text-neutral-600">Recommendations:</span>
                        <span className="ml-2 whitespace-pre-wrap">{lead.recommendations}</span>
                      </div>
                    )}
                    {lead.follow_up_date && (
                      <div>
                        <span className="text-neutral-600">Follow up:</span>
                        <span
                          className={`ml-2 font-medium ${
                            new Date(lead.follow_up_date) < new Date() ? 'text-red-600' : ''
                          }`}
                        >
                          {formatDateTime(lead.follow_up_date)}
                        </span>
                      </div>
                    )}
                    <div>
                      <span className="text-neutral-600">Priority:</span>
                      <span className={`ml-2 px-2 py-1 rounded text-xs font-medium ${getPriorityColor(lead.priority)}`}>
                        {lead.priority || 'Warm'}
                      </span>
                    </div>
                    <div>
                      <span className="text-neutral-600">Status:</span>
                      <span className="ml-2 font-medium">{lead.status || '—'}</span>
                    </div>
                    {Array.isArray(lead.products) && lead.products.length > 0 && (
                      <div>
                        <span className="text-neutral-600">Products:</span>
                        <div className="flex flex-wrap gap-1.5 mt-1">
                          {lead.products.map((p, idx) => {
                            const name = p.product_name || (p as { product?: string }).product || 'Product'
                            const meta = formatRenewalProductMeta(p)
                            return (
                              <span
                                key={idx}
                                className="inline-flex items-center rounded-full bg-emerald-50 border border-emerald-200 px-2 py-0.5 text-xs text-emerald-900"
                              >
                                {name}
                                {meta ? ` · ${meta}` : ''}
                              </span>
                            )
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2 pt-2 border-t">
                    <Button
                      variant="outline"
                      size="sm"
                      className="bg-amber-50 text-amber-800 border-amber-200"
                      onClick={() => router.push(`/dashboard/leads/edit/${lead._id}`)}
                    >
                      <Edit className="w-4 h-4 mr-2" />
                      Edit Details
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="bg-purple-50 text-purple-700 border-purple-200"
                      onClick={() => openUpdateModal(lead)}
                    >
                      Create Follow-up
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="bg-blue-50 text-blue-700 border-blue-200"
                      onClick={() => openHistoryModal(lead)}
                    >
                      <History className="w-4 h-4 mr-2" />
                      View History
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </Card>

      <Dialog open={updateModalOpen} onOpenChange={setUpdateModalOpen}>
        <DialogContent className="sm:max-w-[820px] max-h-[90vh] p-0 gap-0 overflow-hidden flex flex-col">
          <DialogHeader className="shrink-0 px-6 pt-6 pb-2">
            <DialogTitle>Create Follow-up</DialogTitle>
            <DialogDescription>Log the renewal follow-up for this school</DialogDescription>
          </DialogHeader>
          <div className="flex-1 min-h-0 overflow-y-auto px-6 py-2 space-y-4">
            <div>
              <Label>Follow-up date *</Label>
              <Input
                type="date"
                className="bg-white text-neutral-900"
                min={todayDateString()}
                value={updateForm.follow_up_date}
                onChange={(e) => setUpdateForm({ ...updateForm, follow_up_date: e.target.value })}
              />
            </div>
            <div>
              <Label>Priority *</Label>
              <Select value={updateForm.status} onValueChange={(v) => setUpdateForm({ ...updateForm, status: v })}>
                <SelectTrigger className="bg-white text-neutral-900">
                  <SelectValue placeholder="Select" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="Hot">Hot</SelectItem>
                  <SelectItem value="Warm">Warm</SelectItem>
                  <SelectItem value="Cold">Cold</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div>
              <div className="flex justify-between items-center mb-1">
                <Label>Products interested *</Label>
                <Button type="button" size="sm" variant="outline" onClick={addInterestedProduct}>
                  Add
                </Button>
              </div>
              <p className="text-xs text-neutral-500 mb-2">
                Mark each of last year&apos;s products Renewed or Not Renewed (or Hot / Warm / Visit Again while
                still discussing). Renewed needs Strength and Price; Hot and Warm also need Chance %; Not Renewed
                needs the reason. Products added here are Cross-Sale.
              </p>
              <div className="border rounded-md bg-white overflow-hidden">
                {updateForm.productsInterested.length === 0 ? (
                  <p className="text-xs text-neutral-500 p-3">No products on this lead yet.</p>
                ) : (
                  <>
                    <div className="sticky top-0 z-10 hidden md:grid grid-cols-[minmax(110px,1fr)_130px_88px_72px_80px_72px_36px] gap-2 text-xs font-semibold text-neutral-600 px-3 py-2 border-b border-neutral-200 bg-white">
                      <span>Product</span>
                      <span>Status</span>
                      <span>Term</span>
                      <span className="text-center">Strength</span>
                      <span className="text-center">Price (₹)</span>
                      <span className="text-center">Chance %</span>
                      <span />
                    </div>
                    <div
                      className="max-h-[min(50vh,24rem)] overflow-y-auto overscroll-contain p-3 space-y-3"
                      role="region"
                      aria-label="Products list"
                    >
                      {updateForm.productsInterested.map((product, index) => {
                        const priced = isPricedStatus(product.status)
                        return (
                          <div key={index} className="space-y-1">
                            <div className="grid grid-cols-2 md:grid-cols-[minmax(110px,1fr)_130px_88px_72px_80px_72px_36px] gap-2 items-center">
                              {product.isFromPreviousDc ? (
                                <span className="text-sm font-medium min-w-0 truncate col-span-2 md:col-span-1">
                                  {product.product_name}
                                  <span className="ml-1 text-xs font-normal text-emerald-700">(Renewal)</span>
                                </span>
                              ) : (
                                <Select
                                  value={product.product_name || undefined}
                                  onValueChange={(v) => updateInterestedProduct(index, { product_name: v })}
                                >
                                  <SelectTrigger className="h-9 min-w-0 col-span-2 md:col-span-1">
                                    <SelectValue placeholder="Product (Cross-Sale)" />
                                  </SelectTrigger>
                                  <SelectContent>
                                    {availableProductNames.map((name) => (
                                      <SelectItem key={name} value={name}>
                                        {name}
                                      </SelectItem>
                                    ))}
                                  </SelectContent>
                                </Select>
                              )}
                              <Select
                                value={product.status || undefined}
                                onValueChange={(v) => setInterestedProductStatus(index, v)}
                              >
                                <SelectTrigger
                                  className={`h-9 ${
                                    product.status === 'Renewed'
                                      ? 'border-emerald-500 text-emerald-800'
                                      : product.status === 'Not Renewed'
                                        ? 'border-red-400 text-red-700'
                                        : ''
                                  }`}
                                  aria-label="Status"
                                >
                                  <SelectValue placeholder="Status" />
                                </SelectTrigger>
                                <SelectContent>
                                  {followUpStatusOptions(product).map((status) => (
                                    <SelectItem key={status} value={status}>
                                      {status}
                                    </SelectItem>
                                  ))}
                                </SelectContent>
                              </Select>
                              <Select
                                value={product.term}
                                onValueChange={(v) => updateInterestedProduct(index, { term: v })}
                              >
                                <SelectTrigger className="h-9" aria-label="Term">
                                  <SelectValue />
                                </SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="Term 1">Term 1</SelectItem>
                                  <SelectItem value="Term 2">Term 2</SelectItem>
                                  <SelectItem value="Both">Both</SelectItem>
                                </SelectContent>
                              </Select>
                              <Input
                                type="number"
                                min={1}
                                className="h-9 text-center"
                                placeholder="Strength"
                                aria-label="Strength"
                                disabled={!priced}
                                value={product.strength}
                                onChange={(e) =>
                                  updateInterestedProduct(index, { strength: Number(e.target.value) || '' })
                                }
                              />
                              <Input
                                type="number"
                                min={1}
                                className="h-9 text-center"
                                placeholder="Price"
                                aria-label="Price"
                                disabled={!priced}
                                value={product.unit_price}
                                onChange={(e) =>
                                  updateInterestedProduct(index, { unit_price: Number(e.target.value) || '' })
                                }
                              />
                              <Input
                                type="number"
                                min={1}
                                max={100}
                                className="h-9 text-center"
                                placeholder="Chance %"
                                aria-label="Chance %"
                                disabled={!priced || product.status === 'Renewed'}
                                value={product.chance}
                                onChange={(e) =>
                                  updateInterestedProduct(index, {
                                    chance: Math.min(100, Number(e.target.value) || 0) || '',
                                  })
                                }
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="h-9 w-9"
                                aria-label="Remove product"
                                onClick={() => removeInterestedProduct(index)}
                              >
                                <X className="h-4 w-4" />
                              </Button>
                            </div>
                            {isDroppedStatus(product.status) && (
                              <Input
                                className="h-9"
                                placeholder={
                                  product.status === 'Not Renewed' ? 'Reason not renewed *' : 'Reason not interested *'
                                }
                                value={product.reason}
                                onChange={(e) => updateInterestedProduct(index, { reason: e.target.value })}
                              />
                            )}
                          </div>
                        )
                      })}
                    </div>
                  </>
                )}
              </div>
              {updateForm.productsInterested.length > 8 && (
                <p className="text-xs text-neutral-500 mt-1">
                  Scroll the products list to view all {updateForm.productsInterested.length} products.
                </p>
              )}
            </div>
            <div>
              <Label>Recommendations</Label>
              <Textarea
                className="bg-white text-neutral-900 border-neutral-300 min-h-[88px]"
                value={updateForm.recommendations}
                onChange={(e) => setUpdateForm({ ...updateForm, recommendations: e.target.value })}
                rows={3}
                placeholder="Renewal recommendations for this school…"
              />
            </div>
            <div>
              <Label>Remarks *</Label>
              <Textarea
                className="bg-white text-neutral-900 border-neutral-300 min-h-[88px]"
                value={updateForm.remarks}
                onChange={(e) => setUpdateForm({ ...updateForm, remarks: e.target.value })}
                rows={3}
                placeholder="Interaction notes for this renewal…"
              />
            </div>
          </div>
          <DialogFooter className="shrink-0 px-6 py-4 border-t border-neutral-200">
            <Button variant="outline" onClick={closeUpdateModal}>
              Cancel
            </Button>
            <Button onClick={handleUpdateLead} disabled={updating}>
              {updating ? 'Saving…' : 'Create Follow-up'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={historyModalOpen} onOpenChange={setHistoryModalOpen}>
        <DialogContent className="sm:max-w-[560px] max-h-[85vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Update history</DialogTitle>
            <DialogDescription>{historyLead?.school_name}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 py-2">
            {history.length === 0 ? (
              <p className="text-sm text-neutral-500">No history entries.</p>
            ) : (
              history.map((h, i) => (
                <Card key={i} className="p-3 text-sm">
                  <div className="text-xs text-neutral-500">{formatDateTime(h.updatedAt)}</div>
                  {h.priority && <div>Priority: {h.priority}</div>}
                  {h.recommendations && (
                    <div className="mt-1 text-neutral-700">
                      <span className="font-medium text-neutral-600">Recommendations: </span>
                      <span className="whitespace-pre-wrap">{h.recommendations}</span>
                    </div>
                  )}
                  {h.remarks && <div className="mt-1">{h.remarks}</div>}
                  {h.follow_up_date && <div className="mt-1">Next: {formatDate(h.follow_up_date)}</div>}
                  {Array.isArray(h.productsInterested) && h.productsInterested.length > 0 && (
                    <ul className="mt-2 space-y-1 text-xs text-neutral-700">
                      {h.productsInterested.map((p: any, j: number) => {
                        const name = p.product_name || p.product || 'Product'
                        const term = p.term ? ` (${p.term})` : ''
                        const meta = formatRenewalProductMeta(p)
                        return (
                          <li key={j}>
                            {name}
                            {term}
                            {meta ? ` — ${meta}` : ''}
                          </li>
                        )
                      })}
                    </ul>
                  )}
                </Card>
              ))
            )}
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={closeHistoryModal}>
              Close
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
