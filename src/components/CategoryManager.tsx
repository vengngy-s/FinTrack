import * as React from 'react'
import { toast } from 'sonner'
import { ArrowDown, ArrowUp, Check, Pencil, Plus, Trash2, X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input, Switch } from '@/components/ui/input'
import { Badge, Spinner } from '@/components/ui/misc'
import { useConfirm } from '@/components/common'
import { useCategories } from '@/contexts/CategoriesContext'
import * as api from '@/lib/api'
import type { Category, CategoryKind } from '@/lib/types'
import { cn, errorMessage } from '@/lib/utils'

export function CategoryManager({ kind }: { kind: CategoryKind }) {
  const cats = useCategories()
  const list = kind === 'expense' ? cats.expense : cats.income
  const confirm = useConfirm()
  const [newName, setNewName] = React.useState('')
  const [editId, setEditId] = React.useState<string | null>(null)
  const [editName, setEditName] = React.useState('')
  const [busy, setBusy] = React.useState(false)

  async function run(fn: () => Promise<unknown>, success?: string) {
    setBusy(true)
    try { await fn(); if (success) toast.success(success); await cats.refresh() } catch (e) { toast.error(errorMessage(e)) } finally { setBusy(false) }
  }

  const nameTaken = (name: string, exceptId?: string) =>
    list.some((c) => c.id !== exceptId && c.name.trim().toLowerCase() === name.trim().toLowerCase())

  async function add(e: React.FormEvent) {
    e.preventDefault()
    const name = newName.trim()
    if (!name) return
    if (name.length > 50) { toast.error('Use 50 characters or fewer.'); return }
    if (nameTaken(name)) { toast.error(`“${name}” already exists.`); return }
    await run(() => api.createCategory(kind, name), `Added “${name}”`)
    setNewName('')
  }

  async function rename(c: Category) {
    const name = editName.trim()
    if (!name || name === c.name) { setEditId(null); return }
    if (nameTaken(name, c.id)) { toast.error(`“${name}” already exists.`); return }
    await run(() => api.updateCategory(kind, c.id, { name }), 'Category renamed')
    setEditId(null)
  }

  async function remove(c: Category) {
    const used = await api.categoryUsageCount(kind, c.id).catch(() => -1)
    if (used !== 0) {
      const ok = await confirm({
        title: `“${c.name}” is used by ${used > 0 ? used : 'existing'} record(s)`,
        description: 'Categories used in your history can’t be deleted, so your past records stay correct. Deactivate it to hide it from new entries instead.',
        confirmText: c.is_active ? 'Deactivate' : 'OK',
      })
      if (ok && c.is_active) await run(() => api.updateCategory(kind, c.id, { is_active: false }), `“${c.name}” deactivated`)
      return
    }
    const ok = await confirm({ title: `Delete “${c.name}”?`, description: 'It isn’t used by any record. This can’t be undone.', confirmText: 'Delete', destructive: true })
    if (ok) await run(() => api.deleteCategory(kind, c.id), 'Category deleted')
  }

  async function move(index: number, dir: -1 | 1) {
    const other = list[index + dir]
    const cur = list[index]
    if (!other) return
    await run(async () => {
      // Re-number everything so ties never happen.
      const order = [...list]
      order[index] = other; order[index + dir] = cur
      await Promise.all(order.map((c, i) => (c.sort_order !== i + 1 ? api.updateCategory(kind, c.id, { sort_order: i + 1 }) : null)))
    })
  }

  return (
    <div className="space-y-3">
      <form onSubmit={add} className="flex gap-2">
        <Input placeholder={`New ${kind} category`} value={newName} maxLength={50} onChange={(e) => setNewName(e.target.value)} />
        <Button type="submit" disabled={busy || !newName.trim()}><Plus /> Add</Button>
      </form>
      <ul className="divide-y rounded-lg border">
        {list.map((c, i) => (
          <li key={c.id} className={cn('flex items-center gap-2 px-3 py-2', !c.is_active && 'bg-slate-50')}>
            <div className="flex flex-col">
              <button type="button" aria-label="Move up" disabled={busy || i === 0} onClick={() => void move(i, -1)} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowUp className="h-3.5 w-3.5" /></button>
              <button type="button" aria-label="Move down" disabled={busy || i === list.length - 1} onClick={() => void move(i, 1)} className="text-muted-foreground hover:text-foreground disabled:opacity-30"><ArrowDown className="h-3.5 w-3.5" /></button>
            </div>
            {editId === c.id ? (
              <form className="flex flex-1 gap-1" onSubmit={(e) => { e.preventDefault(); void rename(c) }}>
                <Input autoFocus className="h-8" value={editName} maxLength={50} onChange={(e) => setEditName(e.target.value)} />
                <Button type="submit" size="icon" variant="ghost" aria-label="Save name"><Check /></Button>
                <Button size="icon" variant="ghost" aria-label="Cancel" onClick={() => setEditId(null)}><X /></Button>
              </form>
            ) : (
              <span className={cn('flex-1 text-sm', !c.is_active && 'text-muted-foreground line-through')}>{c.name}</span>
            )}
            {!c.is_active && <Badge>Inactive</Badge>}
            <Switch checked={c.is_active} disabled={busy} label={`${c.name} active`} onCheckedChange={(v) => void run(() => api.updateCategory(kind, c.id, { is_active: v }))} />
            {editId !== c.id && (
              <>
                <Button size="icon" variant="ghost" aria-label={`Rename ${c.name}`} onClick={() => { setEditId(c.id); setEditName(c.name) }}><Pencil /></Button>
                <Button size="icon" variant="ghost" aria-label={`Delete ${c.name}`} onClick={() => void remove(c)}><Trash2 className="text-red-600" /></Button>
              </>
            )}
          </li>
        ))}
        {busy && <li className="flex justify-center py-2"><Spinner /></li>}
      </ul>
      <p className="text-xs text-muted-foreground">Inactive categories are hidden from new entries but stay in your history and reports.</p>
    </div>
  )
}
