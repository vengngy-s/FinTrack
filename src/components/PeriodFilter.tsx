import { Input, Select } from '@/components/ui/input'
import { PRESETS, type PresetId, type Range } from '@/lib/periods'

export interface PeriodValue { preset: PresetId; custom: Range }

/** Period presets plus a custom from–to range, in one row above the charts. */
export function PeriodFilter({ value, onChange }: { value: PeriodValue; onChange: (v: PeriodValue) => void }) {
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
      <Select aria-label="Period" className="sm:w-[170px]" value={value.preset} onChange={(e) => onChange({ ...value, preset: e.target.value as PresetId })}>
        {PRESETS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}
      </Select>
      {value.preset === 'custom' && (
        <div className="flex items-center gap-2">
          <Input type="date" aria-label="From" className="sm:w-[150px]" value={value.custom.from} max={value.custom.to}
            onChange={(e) => e.target.value && onChange({ ...value, custom: { ...value.custom, from: e.target.value } })} />
          <span className="text-sm text-muted-foreground">to</span>
          <Input type="date" aria-label="To" className="sm:w-[150px]" value={value.custom.to} min={value.custom.from}
            onChange={(e) => e.target.value && onChange({ ...value, custom: { ...value.custom, to: e.target.value } })} />
        </div>
      )}
    </div>
  )
}
