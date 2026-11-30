import { supabase } from '../lib/supabase'

export type DatasetSource = 'Supabase' | 'Provided CSV'

export type DatabaseStatus = {
  connected: boolean
  source: 'Supabase' | 'Unavailable'
  countries: number
  healthSystems: number
  performanceRows: number
  workforceRows: number
  performanceAccessible: boolean
  workforceAccessible: boolean
  datasets: Partial<Record<DatasetName, {
    accessible: boolean
    rows: number | null
    source?: DatasetSource
    supabaseRows?: number | null
  }>>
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
  source?: DatasetSource
  error?: string
}

export type CountryRow = {
  country_id: number
  country_name: string
  iso3: string
  who_region: string
  income_group: string
  is_eu_member: boolean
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

export type HealthPerformanceRow = {
  perf_id: number
  system_id: number
  country_id: number
  date_id: number
  beds_per_1000: number
  icu_occupancy_pct: number
  ed_4hr_pct: number
  elective_wait_weeks: number
  excess_mortality_per_100k: number
  mortality_per_1000: number
  readmission_30d_pct: number
  avg_length_of_stay_days: number
  cardiovascular_prevalence_pct: number
  diabetes_prevalence_pct: number
  cancer_incidence_per_100k: number
  respiratory_illness_pct: number
  health_spend_per_capita_usd: number
}

export type WorkforceRow = {
  workforce_id: number
  system_id: number
  country_id: number
  date_id: number
  survey_year: number
  doctors_per_1000: number
  nurses_per_1000: number
  vacancy_rate_pct: number
  burnout_index: number
  international_recruit_pct: number
}

export type DateDimensionRow = {
  date_id: number
  year: number
  quarter: number
  year_quarter: string
  pandemic_phase: string
}

const performanceHeaders = [
  'perf_id', 'system_id', 'country_id', 'date_id', 'beds_per_1000',
  'icu_occupancy_pct', 'ed_4hr_pct', 'elective_wait_weeks',
  'excess_mortality_per_100k', 'mortality_per_1000', 'readmission_30d_pct',
  'avg_length_of_stay_days', 'cardiovascular_prevalence_pct',
  'diabetes_prevalence_pct', 'cancer_incidence_per_100k',
  'respiratory_illness_pct', 'health_spend_per_capita_usd',
]
const workforceHeaders = [
  'workforce_id', 'system_id', 'country_id', 'date_id', 'survey_year',
  'doctors_per_1000', 'nurses_per_1000', 'vacancy_rate_pct', 'burnout_index',
  'international_recruit_pct',
]

let performancePromise: Promise<HealthPerformanceRow[]> | undefined
let workforcePromise: Promise<WorkforceRow[]> | undefined

function parseNumericCsv(text: string, resource: string, expectedHeaders: string[]): Record<string, number>[] {
  const lines = text.replace(/^\uFEFF/, '').trim().split(/\r?\n/)
  const headers = lines.shift()?.split(',')
  if (!headers || expectedHeaders.some(header => !headers.includes(header))) {
    throw new Error(`${resource} is missing one or more required columns.`)
  }

  return lines.map((line, index) => {
    const values = line.split(',')
    if (values.length !== headers.length) {
      throw new Error(`${resource} row ${index + 2} has ${values.length} values; expected ${headers.length}.`)
    }
    const row: Record<string, number> = {}
    headers.forEach((header, columnIndex) => {
      const value = Number(values[columnIndex])
      if (!values[columnIndex]?.trim() || !Number.isFinite(value)) {
        throw new Error(`${resource} row ${index + 2} contains an invalid numeric value in ${header}.`)
      }
      row[header] = value
    })
    return row
  })
}

async function fetchCsvRows(path: string, headers: string[]): Promise<Record<string, number>[]> {
  const response = await fetch(path)
  if (!response.ok) throw new Error(`Could not load ${path} (${response.status}).`)
  return parseNumericCsv(await response.text(), path, headers)
}

function requireUniqueRows<T>(rows: T[], source: string, keyOf: (row: T) => string): T[] {
  const keys = new Set<string>()
  rows.forEach(row => {
    const key = keyOf(row)
    if (keys.has(key)) throw new Error(`${source} contains a duplicate record key: ${key}.`)
    keys.add(key)
  })
  return rows
}

export function loadHealthPerformanceRows(): Promise<HealthPerformanceRow[]> {
  if (!performancePromise) {
    performancePromise = fetchCsvRows('/data/fact_health_performance.csv', performanceHeaders).then(rows =>
      requireUniqueRows(rows.map(row => ({
        perf_id: row.perf_id,
        system_id: row.system_id,
        country_id: row.country_id,
        date_id: row.date_id,
        beds_per_1000: row.beds_per_1000,
        icu_occupancy_pct: row.icu_occupancy_pct,
        ed_4hr_pct: row.ed_4hr_pct,
        elective_wait_weeks: row.elective_wait_weeks,
        excess_mortality_per_100k: row.excess_mortality_per_100k,
        mortality_per_1000: row.mortality_per_1000,
        readmission_30d_pct: row.readmission_30d_pct,
        avg_length_of_stay_days: row.avg_length_of_stay_days,
        cardiovascular_prevalence_pct: row.cardiovascular_prevalence_pct,
        diabetes_prevalence_pct: row.diabetes_prevalence_pct,
        cancer_incidence_per_100k: row.cancer_incidence_per_100k,
        respiratory_illness_pct: row.respiratory_illness_pct,
        health_spend_per_capita_usd: row.health_spend_per_capita_usd,
      })), 'fact_health_performance.csv', row => `${row.system_id}/${row.date_id}`),
    )
  }
  return performancePromise
}

export function loadWorkforceRows(): Promise<WorkforceRow[]> {
  if (!workforcePromise) {
    workforcePromise = fetchCsvRows('/data/workforce.csv', workforceHeaders).then(rows =>
      requireUniqueRows(rows.map(row => ({
        workforce_id: row.workforce_id,
        system_id: row.system_id,
        country_id: row.country_id,
        date_id: row.date_id,
        survey_year: row.survey_year,
        doctors_per_1000: row.doctors_per_1000,
        nurses_per_1000: row.nurses_per_1000,
        vacancy_rate_pct: row.vacancy_rate_pct,
        burnout_index: row.burnout_index,
        international_recruit_pct: row.international_recruit_pct,
      })), 'workforce.csv', row => `${row.system_id}/${row.date_id}`),
    )
  }
  return workforcePromise
}

function csvCoverage(rows: number | null): NonNullable<DatabaseStatus['datasets'][DatasetName]> {
  return rows === null
    ? { accessible: false, rows: null, source: 'Provided CSV' }
    : { accessible: true, rows, source: 'Provided CSV' }
}

export async function loadDatabaseStatus(): Promise<DatabaseStatus> {
  const fallback: DatabaseStatus = {
    connected: false,
    source: 'Unavailable',
    countries: 0,
    healthSystems: 0,
    performanceRows: 0,
    workforceRows: 0,
    performanceAccessible: false,
    workforceAccessible: false,
    datasets: {},
    checkedAt: new Date().toISOString(),
  }

  const [performanceResult, workforceResult] = await Promise.allSettled([
    loadHealthPerformanceRows(),
    loadWorkforceRows(),
  ])
  const performanceCount = performanceResult.status === 'fulfilled' ? performanceResult.value.length : null
  const workforceCount = workforceResult.status === 'fulfilled' ? workforceResult.value.length : null
  const csvErrors = [
    performanceResult.status === 'rejected' ? String(performanceResult.reason) : '',
    workforceResult.status === 'rejected' ? String(workforceResult.reason) : '',
  ].filter(Boolean)
  const performanceCsvCoverage=csvCoverage(performanceCount)
  const workforceCsvCoverage=csvCoverage(workforceCount)
  const csvDatasets: DatabaseStatus['datasets'] = {
    health_performance: performanceCsvCoverage,
    workforce: workforceCsvCoverage,
  }
  const client = supabase
  if (!client) {
    return {
      ...fallback,
      performanceRows: performanceCount ?? 0,
      workforceRows: workforceCount ?? 0,
      performanceAccessible: performanceCount !== null,
      workforceAccessible: workforceCount !== null,
      datasets: csvDatasets,
      error: [
        'Supabase is not configured; packaged operational CSVs are reported separately.',
        ...csvErrors,
      ].join(' '),
      checkedAt: new Date().toISOString(),
    }
  }

  try {
    const tableNames: DatasetName[] = [
      'country',
      'health_system',
      'date_dim',
      'health_performance',
      'workforce',
      'performance_enriched',
      'workforce_enriched',
      'analysis_notes',
    ]
    const results = await Promise.all(tableNames.map(async name => ({
      name,
      ...await client.from(name).select('*', { count: 'exact', head: true }),
    })))
    const datasets: DatabaseStatus['datasets'] = {}
    results.forEach(({ name, count, error }) => {
      datasets[name] = { accessible: !error && count !== null, rows: error ? null : count, source: 'Supabase' }
    })
    datasets.health_performance = {
      ...performanceCsvCoverage,
      supabaseRows: results.find(result => result.name === 'health_performance')?.count ?? null,
    }
    datasets.workforce = {
      ...workforceCsvCoverage,
      supabaseRows: results.find(result => result.name === 'workforce')?.count ?? null,
    }

    const country = datasets.country
    const system = datasets.health_system
    if (!country?.accessible || !system?.accessible) {
      const error = results.find(result => (result.name === 'country' || result.name === 'health_system') && result.error)?.error
      return {
        ...fallback,
        performanceRows: performanceCount ?? 0,
        workforceRows: workforceCount ?? 0,
        performanceAccessible: performanceCount !== null,
        workforceAccessible: workforceCount !== null,
        datasets,
        error: [error?.message ?? 'Reference table counts could not be verified.', ...csvErrors].join(' '),
        checkedAt: new Date().toISOString(),
      }
    }

    return {
      connected: true,
      source: 'Supabase',
      countries: country.rows ?? 0,
      healthSystems: system.rows ?? 0,
      performanceRows: performanceCount ?? 0,
      workforceRows: workforceCount ?? 0,
      performanceAccessible: performanceCount !== null,
      workforceAccessible: workforceCount !== null,
      datasets,
      checkedAt: new Date().toISOString(),
      ...(csvErrors.length ? { error: csvErrors.join(' ') } : {}),
    }
  } catch (error) {
    return {
      ...fallback,
      performanceRows: performanceCount ?? 0,
      workforceRows: workforceCount ?? 0,
      performanceAccessible: performanceCount !== null,
      workforceAccessible: workforceCount !== null,
      datasets: csvDatasets,
      error: [
        error instanceof Error ? error.message : 'Unable to reach Supabase',
        ...csvErrors,
      ].join(' '),
      checkedAt: new Date().toISOString(),
    }
  }
}

export async function loadDatasetPreview(table: DatasetName): Promise<DatasetPreview> {
  if (table === 'health_performance') {
    try {
      const rows = await loadHealthPerformanceRows()
      return { rows: rows.slice(0, 100).map(row => Object.fromEntries(Object.entries(row))), count: rows.length, source: 'Provided CSV' }
    } catch (error) {
      return { rows: [], count: null, source: 'Provided CSV', error: error instanceof Error ? error.message : 'Could not load performance CSV.' }
    }
  }
  if (table === 'workforce') {
    try {
      const rows = await loadWorkforceRows()
      return { rows: rows.slice(0, 100).map(row => Object.fromEntries(Object.entries(row))), count: rows.length, source: 'Provided CSV' }
    } catch (error) {
      return { rows: [], count: null, source: 'Provided CSV', error: error instanceof Error ? error.message : 'Could not load workforce CSV.' }
    }
  }
  if (!supabase) return { rows: [], count: null, source: 'Supabase', error: 'Supabase is not configured.' }
  const { data, error, count } = await supabase
    .from(table)
    .select('*', { count: 'exact' })
    .limit(100)

  if (error) return { rows: [], count: null, source: 'Supabase', error: error.message }
  return { rows: data ?? [], count, source: 'Supabase' }
}

export async function loadDateDimensions(): Promise<DateDimensionRow[]> {
  if (!supabase) return createCalendarDateDimensions()
  const { data, error } = await supabase.from('date_dim').select('*').order('date_id')
  if (error) throw error
  if (!data?.length) throw new Error('The date_dim table is accessible but contains no date rows.')
  const rows=data.map((value: unknown) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) {
      throw new Error('The date_dim table returned an invalid row.')
    }
    const row = value as Record<string, unknown>
    const dateId = Number(row.date_id)
    const year = Number(row.year)
    const quarterValue = row.quarter
    const quarter = typeof quarterValue === 'string'
      ? Number(quarterValue.replace(/^Q/i, ''))
      : Number(quarterValue)
    const phase = row.pandemic_phase ?? row.phase
    if (!Number.isFinite(dateId) || !Number.isFinite(year) || !Number.isFinite(quarter) || typeof phase !== 'string') {
      throw new Error('The date_dim table is missing date_id, year, quarter, or pandemic_phase values.')
    }
    const label = row.year_quarter ?? row.year_quarter_label
    return {
      date_id: dateId,
      year,
      quarter,
      year_quarter: typeof label === 'string' ? label : `${year} Q${quarter}`,
      pandemic_phase: phase,
    }
  })
  if (!rows.length) throw new Error('The date_dim table is accessible but contains no date rows.')
  return requireUniqueRows(rows, 'date_dim', row => String(row.date_id))
}

export function createCalendarDateDimensions(): DateDimensionRow[] {
  return Array.from({ length: 28 }, (_, index) => {
    const year = 2018 + Math.floor(index / 4)
    const quarter = index % 4 + 1
    return {
      date_id: index + 1,
      year,
      quarter,
      year_quarter: `${year} Q${quarter}`,
      pandemic_phase: 'Unmapped',
    }
  })
}

export async function loadCountries(): Promise<CountryRow[]> {
  if (!supabase) return []
  const { data, error } = await supabase
    .from('country')
    .select('country_id,country_name,iso3,who_region,income_group,is_eu_member,population_millions')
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
