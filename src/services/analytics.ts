import type { HealthSystemRow } from './dataService'

export type CorrelationMethod = 'Pearson' | 'Spearman'
export type CorrelationMetric = 'hospital-count' | 'hospital-density'

export type ReferencePoint = HealthSystemRow & {
  hospitalDensityPer100k: number
  referenceIndex: number | null
}

export type CorrelationResult = {
  coefficient: number | null
  sampleSize: number
  points: Array<{
    systemName: string
    populationThousands: number
    hospitalsCount: number
    hospitalDensityPer100k: number
    x: number
    y: number
  }>
}

export type NumericCorrelationResult = {
  coefficient: number | null
  sampleSize: number
}

export function hospitalDensityPer100k(hospitals: number, populationThousands: number): number | null {
  if (!Number.isFinite(hospitals) || hospitals < 0 || !Number.isFinite(populationThousands) || populationThousands <= 0) return null
  return hospitals / populationThousands * 100
}

export function median(values: number[]): number | null {
  if (!values.length) return null
  const sorted = [...values].sort((a, b) => a - b)
  const middle = Math.floor(sorted.length / 2)
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2
}

function averageRanks(values: number[]): number[] {
  const sorted = values.map((value, index) => ({ value, index })).sort((a, b) => a.value - b.value)
  const ranks = new Array<number>(values.length)
  let start = 0
  while (start < sorted.length) {
    let end = start + 1
    while (end < sorted.length && sorted[end].value === sorted[start].value) end++
    const averageRank = (start + 1 + end) / 2
    for (let index = start; index < end; index++) ranks[sorted[index].index] = averageRank
    start = end
  }
  return ranks
}

function pearson(x: number[], y: number[]): number | null {
  if (x.length < 2 || x.length !== y.length) return null
  const meanX = x.reduce((sum, value) => sum + value, 0) / x.length
  const meanY = y.reduce((sum, value) => sum + value, 0) / y.length
  let covariance = 0
  let varianceX = 0
  let varianceY = 0
  for (let index = 0; index < x.length; index++) {
    const deltaX = x[index] - meanX
    const deltaY = y[index] - meanY
    covariance += deltaX * deltaY
    varianceX += deltaX * deltaX
    varianceY += deltaY * deltaY
  }
  const denominator = Math.sqrt(varianceX * varianceY)
  return denominator > 0 ? Math.max(-1, Math.min(1, covariance / denominator)) : null
}

export function calculateNumericCorrelation(
  xValues: number[],
  yValues: number[],
  method: CorrelationMethod,
): NumericCorrelationResult {
  const pairs = xValues.flatMap((x, index) => {
    const y = yValues[index]
    return Number.isFinite(x) && Number.isFinite(y) ? [{ x, y }] : []
  })
  const rawX = pairs.map(pair => pair.x)
  const rawY = pairs.map(pair => pair.y)
  const x = method === 'Spearman' ? averageRanks(rawX) : rawX
  const y = method === 'Spearman' ? averageRanks(rawY) : rawY
  return { coefficient: pearson(x, y), sampleSize: pairs.length }
}

export function calculateReferenceCorrelation(
  systems: HealthSystemRow[],
  method: CorrelationMethod,
  metric: CorrelationMetric,
): CorrelationResult {
  const points = systems.flatMap(system => {
    const density = hospitalDensityPer100k(system.hospitals_count, system.population_thousands)
    if (density === null) return []
    return [{
      systemName: system.system_name,
      populationThousands: system.population_thousands,
      hospitalsCount: system.hospitals_count,
      hospitalDensityPer100k: density,
      x: system.population_thousands,
      y: metric === 'hospital-count' ? system.hospitals_count : density,
    }]
  })
  const rawX = points.map(point => point.x)
  const rawY = points.map(point => point.y)
  const x = method === 'Spearman' ? averageRanks(rawX) : rawX
  const y = method === 'Spearman' ? averageRanks(rawY) : rawY
  return { coefficient: pearson(x, y), sampleSize: points.length, points }
}

export function buildReferencePoints(systems: HealthSystemRow[]): ReferencePoint[] {
  const countryMedians = new Map<number, number>()
  const grouped = new Map<number, number[]>()
  systems.forEach(system => {
    const density = hospitalDensityPer100k(system.hospitals_count, system.population_thousands)
    if (density === null) return
    const group = grouped.get(system.country_id) ?? []
    group.push(density)
    grouped.set(system.country_id, group)
  })
  grouped.forEach((values, countryId) => {
    const value = median(values)
    if (value !== null) countryMedians.set(countryId, value)
  })
  return systems.flatMap(system => {
    const density = hospitalDensityPer100k(system.hospitals_count, system.population_thousands)
    if (density === null) return []
    const referenceMedian = countryMedians.get(system.country_id)
    return [{
      ...system,
      hospitalDensityPer100k: density,
      referenceIndex: referenceMedian && referenceMedian > 0 ? density / referenceMedian * 100 : null,
    }]
  })
}
