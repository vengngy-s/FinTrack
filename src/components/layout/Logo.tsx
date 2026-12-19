import { Wallet } from 'lucide-react'

export function Logo() {
  return (
    <div className="flex items-center gap-2">
      <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-primary text-white shadow-sm">
        <Wallet className="h-[18px] w-[18px]" />
      </span>
      <span className="text-lg font-bold tracking-tight">My<span className="text-primary">Finance</span></span>
    </div>
  )
}
