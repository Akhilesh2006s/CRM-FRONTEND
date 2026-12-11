'use client'

import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

export function TemporaryPasswordDialog({
  password,
  title,
  onClose,
}: {
  password: string
  title: string
  onClose: () => void
}) {
  return (
    <Dialog open={Boolean(password)} onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>
            Copy it now. It is not stored or shown again, and it expires in 24 hours. The person must choose a new password at the next sign-in.
          </DialogDescription>
        </DialogHeader>
        <Input readOnly value={password} onFocus={(event) => event.currentTarget.select()} />
        <DialogFooter>
          <Button onClick={onClose}>Close</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
