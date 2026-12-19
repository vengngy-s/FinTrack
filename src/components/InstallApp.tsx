import * as React from 'react'
import { Download, Share, Smartphone } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useInstallPrompt } from '@/hooks/useInstallPrompt'

function Steps() {
  return (
    <div className="space-y-4 text-sm">
      <div>
        <p className="font-medium">iPhone / iPad (Safari)</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted-foreground">
          <li>Open this site in <strong className="text-foreground">Safari</strong>.</li>
          <li>Tap the <Share className="inline h-4 w-4" /> <strong className="text-foreground">Share</strong> button.</li>
          <li>Choose <strong className="text-foreground">Add to Home Screen</strong>, then <strong className="text-foreground">Add</strong>.</li>
        </ol>
      </div>
      <div>
        <p className="font-medium">Android (Chrome)</p>
        <ol className="mt-1 list-decimal space-y-0.5 pl-5 text-muted-foreground">
          <li>Tap the <strong className="text-foreground">⋮</strong> menu at the top right.</li>
          <li>Choose <strong className="text-foreground">Install app</strong> (or <strong className="text-foreground">Add to Home screen</strong>).</li>
        </ol>
      </div>
      <div>
        <p className="font-medium">Computer (Chrome or Edge)</p>
        <p className="mt-1 text-muted-foreground">Click the install icon at the right end of the address bar.</p>
      </div>
      <p className="text-xs text-muted-foreground">The app opens full-screen from your home screen and updates itself automatically. Your data stays in your account, so you see the same records on every device.</p>
    </div>
  )
}

/** "Install app" button: one tap where the browser supports it, otherwise step-by-step help. */
export function InstallAppButton({ variant = 'outline', className, label = 'Install app' }: { variant?: 'outline' | 'ghost' | 'default'; className?: string; label?: string }) {
  const { installed, canPrompt, install } = useInstallPrompt()
  const [open, setOpen] = React.useState(false)
  if (installed) return null
  return (
    <>
      <Button variant={variant} className={className} onClick={async () => { if (canPrompt) await install(); else setOpen(true) }}>
        <Download /> {label}
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2"><Smartphone className="h-5 w-5" /> Install MyFinance</DialogTitle>
            <DialogDescription>Add MyFinance to your home screen and open it like a normal app.</DialogDescription>
          </DialogHeader>
          <Steps />
        </DialogContent>
      </Dialog>
    </>
  )
}

export function InstallSteps() { return <Steps /> }
