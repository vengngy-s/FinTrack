import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Turns a Supabase/Postgres error into a sentence a user can act on. */
export function errorMessage(err: unknown): string {
  if (!err) return 'Something went wrong.'
  const e = err as { message?: string; code?: string; details?: string }
  const msg = e.message ?? String(err)
  if (e.code === '23505') return 'That name already exists.'
  if (e.code === '23503') {
    if (/expense_categories|income_categories/.test(msg + (e.details ?? '')))
      return 'This category is used by existing records, so it can’t be deleted. Deactivate it instead.'
    return 'This record is linked to other records.'
  }
  if (e.code === '23514') return 'One of the values is not allowed (amounts must be greater than $0.00).'
  if (/Failed to fetch|NetworkError/i.test(msg)) return 'Can’t reach the server. Check your internet connection.'
  if (/JWT expired|invalid JWT/i.test(msg)) return 'Your session expired. Please log in again.'
  return msg
}
