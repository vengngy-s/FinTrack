import * as React from 'react'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'

export const MoneyInput = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  ({ className, ...props }, ref) => (
    <div className="relative">
      <span className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
      <Input ref={ref} inputMode="decimal" autoComplete="off" placeholder="0.00" className={cn('pl-6 text-right tabular', className)} {...props} />
    </div>
  ),
)
MoneyInput.displayName = 'MoneyInput'
