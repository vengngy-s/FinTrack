import * as React from 'react'
import { toast } from 'sonner'
import { Bell, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Spinner } from '@/components/ui/misc'
import { useAuth } from '@/contexts/AuthContext'
import * as rem from '@/lib/reminders'
import { errorMessage } from '@/lib/utils'

/**
 * Keeps this device registered for reminders whenever the app opens, and the first time
 * offers a one-tap bar to allow notifications (browsers require that one tap).
 */
export function ReminderPrompt() {
  const { user } = useAuth()
  const [show, setShow] = React.useState(false)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (!user) return
    setShow(rem.shouldOfferReminders())
    void rem.keepDeviceRegistered(user.id)
  }, [user])

  if (!show || !user) return null
  return (
    <div className="mb-4 flex flex-col gap-3 rounded-xl border border-green-200 bg-green-50 p-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-start gap-3">
        <Bell className="mt-0.5 h-5 w-5 shrink-0 text-primary" />
        <div className="text-sm">
          <p className="font-medium">Turn on daily reminders?</p>
          <p className="text-muted-foreground">A short notification in the morning, afternoon and evening to record your expenses. You can change the times in Settings.</p>
        </div>
      </div>
      <div className="flex shrink-0 gap-2">
        <Button variant="ghost" size="sm" onClick={() => { rem.dismissPrompt(); setShow(false) }}><X /> Not now</Button>
        <Button size="sm" disabled={busy} onClick={async () => {
          setBusy(true)
          try { await rem.enableOnThisDevice(user.id); toast.success('Reminders are on for this device'); setShow(false) }
          catch (e) { toast.error(errorMessage(e)); if (Notification.permission !== 'default') setShow(false) }
          finally { setBusy(false) }
        }}>{busy ? <Spinner /> : <Bell />} Turn on</Button>
      </div>
    </div>
  )
}
