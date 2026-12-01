import { apiRequest } from '@/lib/api'

/**
 * Trainer feedback PDFs (V1.2 §8.4) are private: fetched through an authenticated API that checks
 * who may see them, then opened in a new tab.
 */
export type FeedbackKind = 'visit' | 'training' | 'service'
export type FeedbackRef = { kind: FeedbackKind; id: string }

export async function openFeedbackFile(ref: FeedbackRef, opts: { productManager?: boolean } = {}) {
  // Open the tab first (pop-up blockers allow it only inside the click).
  const tab = typeof window !== 'undefined' ? window.open('', '_blank') : null
  try {
    const base = opts.productManager ? '/product-manager/feedback' : '/training-feedback'
    const data = await apiRequest<{ dataUrl?: string; name?: string }>(`${base}/${ref.kind}/${ref.id}/file`)
    const dataUrl = String(data?.dataUrl || '')
    const comma = dataUrl.indexOf(',')
    if (comma < 0) throw new Error('No feedback form is on file.')
    const bytes = Uint8Array.from(atob(dataUrl.slice(comma + 1)), (c) => c.charCodeAt(0))
    const url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }))
    if (tab) tab.location.href = url
    else window.open(url, '_blank')
    setTimeout(() => URL.revokeObjectURL(url), 60_000)
  } catch (e) {
    tab?.close()
    throw e
  }
}

/** Legacy Training / Service rows: open the file through the API instead of the public /uploads link. */
export function openLegacyFeedback(kind: 'training' | 'service', id: string) {
  return openFeedbackFile({ kind, id })
}

/** Reads a picked file as a data URI after checking it is really a PDF (%PDF). */
export async function readPdfAsDataUrl(file: File): Promise<string> {
  const head = new Uint8Array(await file.slice(0, 5).arrayBuffer())
  const magic = String.fromCharCode(...head)
  if (magic !== '%PDF-') throw new Error('Only PDF files are accepted.')
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result).replace(/^data:[^;,]*;base64,/, 'data:application/pdf;base64,'))
    reader.onerror = () => reject(new Error('The file could not be read.'))
    reader.readAsDataURL(file)
  })
}
