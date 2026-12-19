import { useTheme } from '@/contexts/ThemeContext'

// Validated categorical palette (fixed order — never cycled), stepped separately for each theme.
const LIGHT = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2']
const DARK = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef']

export const STATUS_COLORS = { good: '#0aac23', warning: '#fbb315', serious: '#f18a59', critical: '#dc3c3d' }

export function useChartTheme() {
  const { resolved } = useTheme()
  const dark = resolved === 'dark'
  const series = dark ? DARK : LIGHT
  return {
    dark,
    series,
    income: series[0],
    expense: series[1],
    savings: series[2],
    other: dark ? '#6b7280' : '#a3a3a3',
    grid: dark ? '#273041' : '#e7e7e7',
    axis: dark ? '#475063' : '#c2c2c2',
    text: dark ? '#9ca3af' : '#666666',
    surface: dark ? '#111622' : '#ffffff',
  }
}
