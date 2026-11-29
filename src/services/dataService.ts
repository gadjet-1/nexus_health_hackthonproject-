import { supabase } from '../lib/supabase'

export type DatabaseStatus = {
  connected: boolean
  source: 'Supabase' | 'Demo'
  countries: number
  healthSystems: number
  performanceRows: number
  workforceRows: number
  performanceAccessible: boolean
  workforceAccessible: boolean
  checkedAt: string
  error?: string
}

export type DatasetName =
  | 'country'
  | 'health_system'
  | 'date_dim'
  | 'health_performance'
  | 'workforce'
  | 'performance_enriched'
  | 'workforce_enriched'
  | 'analysis_notes'

export type DatasetPreview = {
  rows: Record<string, unknown>[]
  count: number | null
  error?: string
}

export type CountryRow = {
  country_id: number
  country_name: string
  iso3: string
  who_region: string
  population_millions: number
}

export type HealthSystemRow = {
  system_id: number
  country_id: number
  system_code: string
  system_name: string
  area_type: string
  population_thousands: number
  hospitals_count: number
}

export async function loadDatabaseStatus(): Promise<DatabaseStatus> {
  const fallback: DatabaseStatus = {
    connected: false,
    source: 'Demo',
    countries: 32,
    healthSystems: 212,
    performanceRows: 0,
    workforceRows: 0,
    performanceAccessible: false,
    workforceAccessible: false,
    checkedAt: new Date().toISOString(),
  }

  if (!supabase) return fallback

  try {
    const [country, system, performance, workforce] = await Promise.all([
      supabase.from('country').select('*', { count: 'exact', head: true }),
      supabase.from('health_system').select('*', { count: 'exact', head: true }),
      supabase.from('health_performance').select('*', { count: 'exact', head: true }),
      supabase.from('workforce').select('*', { count: 'exact', head: true }),
    ])

    const error = country.error ?? system.error
    if (error) return { ...fallback, error: error.message, checkedAt: new Date().toISOString() }

    return {
      connected: true,
      source: 'Supabase',
      countries: country.count ?? 0,
      healthSystems: system.count ?? 0,
      performanceRows: performance.error ? 0 : (performance.count ?? 0),
      workforceRows: workforce.error ? 0 : (workforce.count ?? 0),
      performanceAccessible: !performance.error,
      workforceAccessible: !workforce.error,
      checkedAt: new Date().toISOString(),
    }
  } catch (error) {
    return {
      ...fallback,
      error: error instanceof Error ? error.message : 'Unable to reach Supabase',
      checkedAt: new Date().toISOString(),
    }
  }
}

export async function loadDatasetPreview(table: DatasetName): Promise<DatasetPreview> {
  if (!supabase) return { rows: [], count: null, error: 'Supabase is not configured.' }
  const { data, error, count } = await supabase
    .from(table)
    .select('*', { count: 'exact' })
    .limit(100)

  if (error) return { rows: [], count: null, error: error.message }
  return { rows: data ?? [], count }
}

export async function loadCountries(): Promise<CountryRow[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('country')
    .select('country_id,country_name,iso3,who_region,population_millions')
    .order('country_name')
  if (error) throw error
  return data ?? []
}

export async function loadHealthSystems(countryId?: number): Promise<HealthSystemRow[]> {
  if (!supabase) return []
  let query = supabase
    .from('health_system')
    .select('system_id,country_id,system_code,system_name,area_type,population_thousands,hospitals_count')
    .order('system_name')
    .limit(1000)
  if (countryId) query = query.eq('country_id', countryId)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}
