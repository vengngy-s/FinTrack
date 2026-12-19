import { clsx, type ClassValue } from 'clsx'
import { twMerge } from 'tailwind-merge'

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** Friendly text for Supabase Auth errors (sign-up, login, password reset). */
export function authErrorMessage(msg: string): string {
  if (/email rate limit/i.test(msg)) return 'Too many emails were sent in the last hour, so Supabase paused sending. Wait about an hour and try again. (The app owner can lift this limit by adding an email provider in Supabase.)'
  if (/rate limit|too many requests/i.test(msg)) return 'Too many attempts. Please wait a few minutes and try again.'
  if (/user already registered/i.test(msg)) return 'An account with this email already exists. Log in instead, or use “Forgot password?”.'
  return msg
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
