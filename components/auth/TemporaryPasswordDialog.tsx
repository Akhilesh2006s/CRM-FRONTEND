'use client'

import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { toast } from 'sonner'

export type TemporaryPasswordInfo = { name: string; password: string }

/**
 * Shows a server-generated temporary password once (no default passwords, V1.2). The server never
 * returns it again; the person must share it with the user, who changes it after logging in.
 * Same wording as the app (mobile-view/src/components/TemporaryPasswordModal.tsx).
 */
export function TemporaryPasswordDialog({ info, onClose }: { info: TemporaryPasswordInfo | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false)
  const copy = async () => {
    if (!info) return
    try {
      await navigator.clipboard.writeText(info.password)
      setCopied(true)
      toast.success('Password copied')
    } catch {
      toast.error('Could not copy. Select the password and copy it by hand.')
    }
  }
  return (
    <Dialog
      open={!!info}
      onOpenChange={(open) => {
        if (!open) {
          setCopied(false)
          onClose()
        }
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Temporary password</DialogTitle>
          <DialogDescription>
            For {info?.name || 'this user'}. It is shown only once: copy it now and share it with them. They should change it after
            logging in.
          </DialogDescription>
        </DialogHeader>
        <div className="flex items-center gap-2">
          <code className="flex-1 rounded border bg-neutral-50 px-3 py-2 text-lg font-mono tracking-wider select-all">{info?.password}</code>
          <Button variant="outline" onClick={() => void copy()}>
            {copied ? 'Copied' : 'Copy'}
          </Button>
        </div>
        <DialogFooter>
          <Button
            onClick={() => {
              setCopied(false)
              onClose()
            }}
          >
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
