import { useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertTriangle, Bell, ChevronDown, ClipboardCheck,
  Database, Download, FileText, Gauge, HeartPulse, LayoutDashboard, Menu,
  MessageCircle, Network, Search, Settings, SlidersHorizontal, Users,
  X, CheckCircle2, ArrowUpRight, Printer
} from 'lucide-react'
import {
  CartesianGrid, Legend, Line, LineChart, ResponsiveContainer,
  Scatter, ScatterChart, Tooltip, XAxis, YAxis
} from 'recharts'
import './App.css'
import {
  createCalendarDateDimensions, loadCountries, loadDatabaseStatus, loadDatasetPreview, loadDateDimensions,
  loadHealthPerformanceRows, loadHealthSystems, loadWorkforceRows,
  type CountryRow, type DatabaseStatus, type DatasetName, type DatasetPreview,
  type DateDimensionRow, type HealthPerformanceRow, type HealthSystemRow, type WorkforceRow,
} from './services/dataService'
import {
  buildReferencePoints, calculateNumericCorrelation, median, type CorrelationMethod,
} from './services/analytics'

type Page = 'Executive Overview' | 'Pressure & Bottlenecks' | 'Workforce & Resilience' |
  'Correlation Analysis' | 'Intervention Lab' | 'Recommendations' | 'Reports & Analytics' |
  'Data Explorer' | 'Data Status' | 'Settings'

type ChatMessage = { question: string; answer: string }

type ActionTaskStatus = 'To do' | 'In progress' | 'Done'
type ActionTask = {
  id: string
  title: string
  role: string
  owner: string
  status: ActionTaskStatus
  dueDate: string
}
type ActionTaskStore = { tasks: ActionTask[]; issue: string | null }

type AssistantContext = {
  status: DatabaseStatus | null
  countries: CountryRow[]
  country: string
  systems: HealthSystemRow[]
  region: string
}

type AssistantReply = {
  answer: string
  page?: Page
  country?: string
}

const navItems: { label: Page; icon: typeof LayoutDashboard }[] = [
  { label: 'Executive Overview', icon: LayoutDashboard },
  { label: 'Pressure & Bottlenecks', icon: AlertTriangle },
  { label: 'Workforce & Resilience', icon: Users },
  { label: 'Correlation Analysis', icon: Network },
  { label: 'Intervention Lab', icon: SlidersHorizontal },
  { label: 'Recommendations', icon: ClipboardCheck },
  { label: 'Reports & Analytics', icon: FileText },
  { label: 'Data Explorer', icon: Database },
  { label: 'Data Status', icon: Activity },
  { label: 'Settings', icon: Settings },
]

const datasetTableNames: DatasetName[] = [
  'country',
  'health_system',
  'date_dim',
  'health_performance',
  'workforce',
  'performance_enriched',
  'workforce_enriched',
  'analysis_notes',
]

function average(values: number[]): number | null {
  return values.length ? values.reduce((total, value) => total + value, 0) / values.length : null
}

function averageFor<T>(rows: T[], select: (row: T) => number): number | null {
  return average(rows.map(select).filter(Number.isFinite))
}

function validateOperationalCoverage(performance: HealthPerformanceRow[], workforce: WorkforceRow[], dates: DateDimensionRow[]): void {
  const performanceSystems = new Set(performance.map(row => row.system_id))
  const workforceSystems = new Set(workforce.map(row => row.system_id))
  const performanceDates = new Set(performance.map(row => row.date_id))
  const workforceYears = new Set(workforce.map(row => row.survey_year))
  const dateById = new Map(dates.map(row => [row.date_id, row]))
  if (performance.length !== performanceSystems.size * performanceDates.size) {
    throw new Error('Performance CSV coverage is incomplete or contains duplicate system/date keys.')
  }
  if (workforce.length !== workforceSystems.size * workforceYears.size) {
    throw new Error('Workforce CSV coverage is incomplete or contains duplicate system/year keys.')
  }
  if (performanceSystems.size !== workforceSystems.size || [...performanceSystems].some(id => !workforceSystems.has(id))) {
    throw new Error('Performance and workforce CSV system coverage does not match.')
  }
  const performanceCountries = new Map(performance.map(row => [row.system_id, row.country_id]))
  for (const row of workforce) {
    if (performanceCountries.get(row.system_id) !== row.country_id) {
      throw new Error(`CSV country mapping differs for health system ${row.system_id}.`)
    }
    const date = dateById.get(row.date_id)
    if (!date || date.year !== row.survey_year) {
      throw new Error(`Workforce survey year does not match date_id ${row.date_id}.`)
    }
  }
  if ([...performanceDates].some(id => !dateById.has(id))) {
    throw new Error('One or more performance date IDs do not exist in date_dim.')
  }
}

const actionTaskStorageKey = 'nexusflow-executive-action-tasks-v1'

function isActionTask(value: unknown): value is ActionTask {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const task = value as Record<string, unknown>
  return typeof task.id === 'string'
    && typeof task.title === 'string'
    && typeof task.role === 'string'
    && typeof task.owner === 'string'
    && (task.status === 'To do' || task.status === 'In progress' || task.status === 'Done')
    && typeof task.dueDate === 'string'
}

function readActionTasks(): ActionTaskStore {
  try {
    const stored = window.localStorage.getItem(actionTaskStorageKey)
    if (stored === null) return { tasks: [], issue: null }
    const parsed: unknown = JSON.parse(stored)
    if (
      typeof parsed !== 'object'
      || parsed === null
      || Array.isArray(parsed)
      || !('version' in parsed)
      || parsed.version !== 1
      || !('tasks' in parsed)
      || !Array.isArray(parsed.tasks)
      || !parsed.tasks.every(isActionTask)
    ) {
      return { tasks: [], issue: 'Saved action tasks have an unknown or invalid format; existing data was not overwritten.' }
    }
    return { tasks: parsed.tasks, issue: null }
  } catch (error) {
    const details = error instanceof Error ? ` ${error.message}` : ''
    return { tasks: [], issue: `Saved action tasks could not be read.${details}` }
  }
}

function answerDecisionSupport(question: string, context: AssistantContext): AssistantReply {
  const prompt = question.trim().toLowerCase()
  const status = context.status
  const performance = status
    ? status.performanceAccessible
      ? `${status.performanceRows} performance records from the supplied CSV`
      : 'the supplied performance CSV could not be loaded'
    : 'performance data is still loading'
  const workforce = status
    ? status.workforceAccessible
      ? `${status.workforceRows} annual workforce survey records from the supplied CSV`
      : 'the supplied workforce CSV could not be loaded'
    : 'workforce data is still loading'

  if (!prompt) {
    return { answer: 'Type a question first. Try “what data is available?”, “show recommendations”, or “explain the hospital-density formula”.' }
  }

  const countriesRequest = context.countries.find(item => prompt.includes(item.country_name.toLowerCase()))
  const wantsCountryFilter = /\b(show|filter|switch|set|select|focus|use)\b/.test(prompt)
  const selectedCountry = countriesRequest && wantsCountryFilter ? countriesRequest.country_name : undefined

  const asksToNavigate = /^(?:(?:please|can you|could you)\s+)?(?:open|go|navigate|take me|switch|show|view|load)\b/.test(prompt)
  let destination: Page | undefined
  if (asksToNavigate) {
    if (/data explorer|dataset|table|browse data/.test(prompt)) destination = 'Data Explorer'
    else if (/data status|connection|database/.test(prompt)) destination = 'Data Status'
    else if (/workforce|staff|resilien|burnout|vacanc/.test(prompt)) destination = 'Workforce & Resilience'
    else if (/correlation|relationship/.test(prompt)) destination = 'Correlation Analysis'
    else if (/scenario|intervention|simulation/.test(prompt)) destination = 'Intervention Lab'
    else if (/recommendation|action plan/.test(prompt)) destination = 'Recommendations'
    else if (/report|analytics|export/.test(prompt)) destination = 'Reports & Analytics'
    else if (/pressure|bottleneck|performance|occupancy|waiting/.test(prompt)) destination = 'Pressure & Bottlenecks'
    else if (/setting|preference/.test(prompt)) destination = 'Settings'
    else if (/overview|dashboard|home/.test(prompt)) destination = 'Executive Overview'
  }

  if (destination) {
    const filterText = selectedCountry ? ` I also applied the country filter: ${selectedCountry}.` : ''
    const limitation = destination === 'Workforce & Resilience'
      ? ` The bundled file currently has ${workforce}; its provenance has not been independently verified.`
      : destination === 'Pressure & Bottlenecks'
        ? ` The bundled file currently has ${performance}; its provenance has not been independently verified.`
        : destination === 'Correlation Analysis'
          ? ' The page calculates correlations from the connected health-system reference data; these are associations, not clinical outcomes or causal effects.'
          : destination === 'Intervention Lab'
            ? ' No validated intervention-effect model is available, so estimated service outcomes are not shown.'
            : ''
    return {
      answer: `Opening ${destination}.${filterText}${limitation}`,
      page: destination,
      country: selectedCountry,
    }
  }

  if (selectedCountry) {
    return {
      answer: `Updated the country filter to ${selectedCountry}. Reference-data summaries and analysis pages now use that selection.`,
      page: 'Executive Overview',
      country: selectedCountry,
    }
  }

  if (/help|what can you do|how do i|examples/.test(prompt)) {
    return { answer: 'I can explain data coverage and formulas, summarize the available operational measures, identify descriptive screening signals, and open dashboard tools. Try “what data is available?”, “show recommendations”, “open workforce analysis”, or “open correlation analysis”.' }
  }

  if (/list countries|which countries|what countries|country names/.test(prompt)) {
    return {
      answer: context.countries.length
        ? `${context.countries.length} countries are in the connected reference table: ${context.countries.map(item => item.country_name).join(', ')}. Ask me to filter to one by name.`
        : 'The country reference list is not available yet. Check Data Status and try again.',
    }
  }

  if (countriesRequest && /population|who region/.test(prompt)) {
    return {
      answer: `${countriesRequest.country_name} is in the ${countriesRequest.who_region} and has a reference population of ${countriesRequest.population_millions} million. This is reference data, not a live operational measure.`,
    }
  }

  if (/coverage|how many countries|how many health systems|data available|available data|data status|what data|connected|database/.test(prompt)) {
    if (!status) return { answer: 'I’m still checking the Supabase connection. Please try again in a moment.' }
    const referenceCoverage=status.connected
      ? `The reference tables contain ${status.countries} countries and ${status.healthSystems} health systems.`
      : 'Country and health-system row counts are unavailable because the reference tables could not be verified.'
    return {
      answer: `${status.connected ? 'Supabase is connected for reference metadata.' : 'Supabase reference metadata is not connected.'} ${referenceCoverage} The supplied files contain ${performance} and ${workforce}. These are packaged CSV observations, not live feeds, and their provenance has not been independently verified.`,
      page: /status|connection|database/.test(prompt) ? 'Data Status' : undefined,
    }
  }

  if (/workforce|staff|burnout|vacanc/.test(prompt)) {
    return {
      answer: `The supplied workforce file has ${workforce}. ${status?.workforceAccessible && status.workforceRows > 0
        ? 'The Workforce & Resilience page reports annual survey trends and filtered descriptive comparisons. Confirm provenance and definitions before treating them as real-world findings.'
        : 'The CSV could not be loaded, so workforce summaries are not displayed.'}`,
    }
  }

  if (/health system|region|hospital/.test(prompt)) {
    const systems = context.region === 'All regions'
      ? context.systems
      : context.systems.filter(item => item.system_name === context.region)
    const examples = systems.slice(0, 5).map(item => item.system_name).join(', ')
    return {
      answer: `For ${context.country}, the selected reference data includes ${systems.length} ${context.region === 'All regions' ? 'health systems' : 'matching health system'}.${examples ? ` Examples: ${examples}${systems.length > 5 ? ', and more' : ''}.` : ''} Operational performance and annual workforce summaries are shown separately and use the bundled CSV files.`,
    }
  }

  if (/correlation|correlat|relationship between/.test(prompt)) {
    return {
      answer: `Correlation Analysis includes elective waits vs length of stay or spending, ED 4-hour rate vs ICU occupancy, and vacancy vs burnout. It uses Pearson or Spearman on the filtered matched CSV observations, reports sample size, and does not establish causation. The supplied files have ${performance} and ${workforce}.`,
      page: 'Correlation Analysis',
    }
  }

  if (/recommend|what should|next step|action plan/.test(prompt)) {
    return {
      answer: `Recommendations now include both country-relative hospital density and operational measures compared with the selected-scope median. These are descriptive prompts for local validation, not clinical or staffing directives. The supplied files have ${performance} and ${workforce}.`,
      page: 'Recommendations',
    }
  }

  if (/scenario|intervention|simulate|forecast|predict/.test(prompt)) {
    return {
      answer: 'No validated intervention-effect model or operational baseline is available. The Intervention Lab explains this limitation rather than presenting simulated outcomes as forecasts.',
      page: 'Intervention Lab',
    }
  }

  if (/pressure|bottleneck|performance|occupancy|wait time|waiting|ed\b|icu\b/.test(prompt)) {
    return {
      answer: `The supplied health-performance CSV has ${performance}. ${status?.performanceAccessible && status.performanceRows > 0
        ? 'The dashboard summarizes ED, ICU, elective-wait, length-of-stay, and respiratory measures under the active filters; this is not a live feed and the file provenance is unverified.'
        : 'The CSV could not be loaded, so operational summaries are not displayed.'}`,
    }
  }

  if (/formula|method|model|density|calculate/.test(prompt)) {
    return {
      answer: 'Hospital density per 100,000 = hospitals_count / population_thousands × 100. Operational dashboard values are unweighted means: sum of each measure divided by the number of filtered system-quarter or system-year rows. Pearson divides covariance by the product of standard deviations; Spearman applies Pearson to average ranks. Correlation is descriptive, not causal. See Reports & Analytics for formulas and limitations.',
      page: 'Reports & Analytics',
    }
  }

  return { answer: 'I can help with data coverage, health-system comparisons, performance and workforce summaries, recommendations, correlations, formulas, and dashboard navigation. All CSV findings are descriptive and their provenance is unverified.' }
}

function Logo({ compact = false }: { compact?: boolean }) {
  return <div className="logo"><div className="logo-mark"><HeartPulse size={18} /></div>{!compact && <span>NEXUSFLOW</span>}</div>
}

function App() {
  const [showApp, setShowApp] = useState(true)
  const [page, setPage] = useState<Page>('Executive Overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarSearch, setSidebarSearch] = useState('')
  const [country, setCountry] = useState('All countries')
  const [countryGroup, setCountryGroup] = useState('All groups')
  const [region, setRegion] = useState('All regions')
  const [year, setYear] = useState('All years')
  const [period, setPeriod] = useState('All periods')
  const [phase, setPhase] = useState('All phases')
  const [compactTables, setCompactTables] = useState(false)
  const [countries, setCountries] = useState<CountryRow[]>([])
  const [healthSystems, setHealthSystems] = useState<HealthSystemRow[]>([])
  const [performanceRows, setPerformanceRows] = useState<HealthPerformanceRow[]>([])
  const [workforceRows, setWorkforceRows] = useState<WorkforceRow[]>([])
  const [dateDimensions, setDateDimensions] = useState<DateDimensionRow[]>([])
  const [operationalLoadError, setOperationalLoadError] = useState('')
  const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus | null>(null)
  const [systemError, setSystemError] = useState('')
  const [globalSearch, setGlobalSearch] = useState('')
  const [showNotifications, setShowNotifications] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [question, setQuestion] = useState('')
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])

  const selectedCountry = countries.find(item => item.country_name === country)
  const countryGroupOptions = useMemo(() => [
    'All groups',
    ...Array.from(new Set(countries.map(item => item.who_region).filter(Boolean))).map(value => `WHO: ${value}`),
    'EU members',
    'Non-EU countries',
    ...Array.from(new Set(countries.map(item => item.income_group).filter(Boolean))).map(value => `Income: ${value}`),
  ], [countries])
  const matchesCountryGroup = (item: CountryRow, group: string) => {
    if (group === 'All groups') return true
    if (group === 'EU members') return item.is_eu_member
    if (group === 'Non-EU countries') return !item.is_eu_member
    if (group.startsWith('WHO: ')) return item.who_region === group.slice(5)
    if (group.startsWith('Income: ')) return item.income_group === group.slice(8)
    return false
  }
  const countriesInScope = countries.filter(item =>
    (country === 'All countries' || item.country_name === country) &&
    matchesCountryGroup(item, countryGroup),
  )
  const countryIdsInScope = new Set(countriesInScope.map(item => item.country_id))
  const systemsInScope = healthSystems.filter(item => countryIdsInScope.has(item.country_id))
  const filteredSystems = systemsInScope.filter(item => region === 'All regions' || item.system_name === region)
  const referenceJoinError = useMemo(() => {
    if (!performanceRows.length || !healthSystems.length) return ''
    const factSystemIds=new Set(performanceRows.map(row=>row.system_id))
    if(healthSystems.length!==factSystemIds.size)return ''
    const systemsById=new Map(healthSystems.map(row=>[row.system_id,row]))
    const mismatch=performanceRows.find(row=>{
      const system=systemsById.get(row.system_id)
      return !system||system.country_id!==row.country_id
    })
    return mismatch
      ? `CSV/reference join validation failed for health system ${mismatch.system_id}; operational summaries are filtered to verified reference IDs.`
      : ''
  },[healthSystems,performanceRows])
  const systemIdsInScope = new Set(filteredSystems.map(item => item.system_id))
  const dateIdsInScope = new Set(dateDimensions
    .filter(item => (year === 'All years' || item.year === Number(year))
      && (period === 'All periods' || `Q${item.quarter}` === period)
      && (phase === 'All phases' || item.pandemic_phase === phase))
    .map(item => item.date_id))
  const filteredPerformanceRows = performanceRows.filter(item =>
    systemIdsInScope.has(item.system_id) && dateIdsInScope.has(item.date_id),
  )
  const filteredWorkforceRows = workforceRows.filter(item =>
    systemIdsInScope.has(item.system_id) && dateIdsInScope.has(item.date_id),
  )
  const yearOptions = ['All years', ...Array.from(new Set(dateDimensions.map(item => item.year))).sort((a, b) => a - b).map(String)]
  const periodOptions = ['All periods', 'Q1', 'Q2', 'Q3', 'Q4']
  const phaseOptions = ['All phases', ...Array.from(new Set(dateDimensions.map(item => item.pandemic_phase)))]
  const timeScopeLabel = [year, period, phase].filter(value => !value.startsWith('All ')).join(' · ') || 'All periods'
  const scopeLabel = [country, countryGroup === 'All groups' ? '' : countryGroup].filter(Boolean).join(' · ') || 'All countries'
  const matchingPages = globalSearch.trim()
    ? navItems.filter(item => item.label.toLowerCase().includes(globalSearch.toLowerCase()))
    : []
  const visibleNavItems = sidebarSearch.trim()
    ? navItems.filter(item => item.label.toLowerCase().includes(sidebarSearch.toLowerCase()))
    : navItems
  const askDecisionSupport = async () => {
    const prompt = question.trim()
    const normalizedPrompt = prompt.toLowerCase()
    const countryRequest = countries.find(item => normalizedPrompt.includes(item.country_name.toLowerCase()))
    const asksHealthSystemDetails = countryRequest
      && /\b(system|systems|region|regions|hospital|hospitals)\b/.test(normalizedPrompt)
      && /\b(how many|number of|count|list|which|what|show)\b/.test(normalizedPrompt)

    if (asksHealthSystemDetails) {
      if (country !== countryRequest.country_name) setHealthSystems([])
      setCountry(countryRequest.country_name)
      setCountryGroup('All groups')
      setRegion('All regions')
      setPage('Executive Overview')
      setAssistantOpen(false)
      setQuestion('')
      try {
        const rows = await loadHealthSystems(countryRequest.country_id)
        const answer = /\bhospitals?\b/.test(normalizedPrompt)
          ? `${countryRequest.country_name} has ${rows.reduce((total, item) => total + item.hospitals_count, 0).toLocaleString()} hospitals across ${rows.length} health systems in the connected reference data. This is not a measure of current hospital capacity or activity.`
          : `The connected reference data lists ${rows.length} health systems in ${countryRequest.country_name}: ${rows.map(item => item.system_name).join(', ')}.`
        setChatMessages(messages => [...messages, { question: prompt, answer }].slice(-4))
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Unable to load health-system reference data.'
        setChatMessages(messages => [...messages, {
          question: prompt,
          answer: `I couldn’t retrieve the health-system records for ${countryRequest.country_name}: ${message}`,
        }].slice(-4))
      }
      return
    }

    const reply = answerDecisionSupport(prompt, {
      status: databaseStatus,
      countries,
      country,
      systems: healthSystems,
      region,
    })
    if (reply.country) {
      if (country !== reply.country) setHealthSystems([])
      setCountry(reply.country)
      setCountryGroup('All groups')
      setRegion('All regions')
    }
    if (reply.page) {
      setPage(reply.page)
      setAssistantOpen(reply.page !== 'Executive Overview')
    }
    setChatMessages(messages => [...messages, {
      question: prompt || 'Help',
      answer: reply.answer,
    }].slice(-4))
    setQuestion('')
  }

  useEffect(() => {
    loadDatabaseStatus().then(setDatabaseStatus).catch(error => setDatabaseStatus({
      connected: false, source: 'Unavailable', countries: 0, healthSystems: 0,
      performanceRows: 0, workforceRows: 0, performanceAccessible: false,
      workforceAccessible: false, datasets: {}, checkedAt: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unable to load database status',
    }))
    loadCountries().then(rows => {
      setCountries(rows)
      setCountry(current => rows.length && current !== 'All countries' && !rows.some(item => item.country_name === current) ? rows[0].country_name : current)
    }).catch(error => setSystemError(error instanceof Error ? error.message : 'Could not load country list'))
    const datesPromise=loadDateDimensions().catch(error=>{
      setOperationalLoadError(current=>[
        current,
        `Date/phase metadata could not be loaded: ${error instanceof Error?error.message:'Unknown error'}. Year and quarter filters use CSV date IDs; phase labels are unmapped.`,
      ].filter(Boolean).join(' '))
      return createCalendarDateDimensions()
    })
    Promise.all([loadHealthPerformanceRows(),loadWorkforceRows(),datesPromise])
      .then(([performance,workforce,dates])=>{
        validateOperationalCoverage(performance,workforce,dates)
        const performanceCountries=new Map<number,number>()
        performance.forEach(row=>{
          const current=performanceCountries.get(row.system_id)
          if(current!==undefined&&current!==row.country_id)throw new Error(`Performance CSV maps health system ${row.system_id} to multiple countries.`)
          performanceCountries.set(row.system_id,row.country_id)
        })
        setPerformanceRows(performance)
        setWorkforceRows(workforce)
        setDateDimensions(dates)
      })
      .catch(error=>setOperationalLoadError(current=>[
        current,
        error instanceof Error?error.message:'Could not validate operational CSV coverage.',
      ].filter(Boolean).join(' ')))
  }, [])

  useEffect(() => {
    loadHealthSystems(selectedCountry?.country_id)
      .then(rows => {
        setHealthSystems(rows)
        setRegion(current => current !== 'All regions' && !rows.some(item => item.system_name === current) ? 'All regions' : current)
        setSystemError('')
      })
      .catch(error => setSystemError(error instanceof Error ? error.message : 'Could not load health systems'))
  }, [selectedCountry?.country_id])

  const resetAnalysisFilters = () => {
    if (country !== 'All countries') setHealthSystems([])
    setCountry('All countries')
    setCountryGroup('All groups')
    setRegion('All regions')
    setYear('All years')
    setPeriod('All periods')
    setPhase('All phases')
  }
  const filtersAreActive = country !== 'All countries' || countryGroup !== 'All groups' || region !== 'All regions'
    || year !== 'All years' || period !== 'All periods' || phase !== 'All phases'

  if (!showApp) return <Landing onLaunch={() => setShowApp(true)} />

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-head">
          <div className="brand-light"><div className="brand-mark">N</div><div><strong>NEXUSFLOW</strong><span>HEALTH ANALYTICS</span></div></div>
          <button className="icon-button close-nav" onClick={() => setSidebarOpen(false)}><X size={18}/></button>
        </div>
        <label className="sidebar-search"><Search size={15}/><input aria-label="Filter navigation" placeholder="Search pages" value={sidebarSearch} onChange={event=>setSidebarSearch(event.target.value)}/></label>
        <div className="sidebar-section">MAIN MENU</div>
        <nav>
          {visibleNavItems.filter(item=>navItems.indexOf(item)<6).map(({ label, icon: Icon }) => (
            <button key={label} className={page === label ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(label); setSidebarOpen(false) }}>
              <Icon size={18}/><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="sidebar-section">WORKSPACE</div>
        <nav>
          {visibleNavItems.filter(item=>navItems.indexOf(item)>=6).map(({ label, icon: Icon }) => (
            <button key={label} className={page === label ? 'nav-item active' : 'nav-item'} onClick={() => { setPage(label); setSidebarOpen(false) }}>
              <Icon size={18}/><span>{label}</span>
            </button>
          ))}
        </nav>
        <div className="support-card"><div className="support-icon"><Activity size={16}/></div><div><strong>Data & analytics</strong><span>Support team</span></div></div>
      </aside>
      {sidebarOpen && <button className="nav-backdrop" aria-label="Close navigation" onClick={() => setSidebarOpen(false)} />}

      <main className="main">
        <header className="topbar">
          <button className="icon-button menu-button" onClick={() => setSidebarOpen(true)}><Menu size={20}/></button>
          <nav className="topnav">
            <button onClick={()=>setPage('Executive Overview')}>Home</button>
            <button className={page==='Executive Overview'?'active':''} onClick={()=>setPage('Executive Overview')}>Dashboards</button>
            <button onClick={()=>setPage('Correlation Analysis')}>Analytics</button>
            <button onClick={()=>setPage('Data Explorer')}>Data</button>
            <button onClick={()=>setPage('Settings')}>Administration</button>
          </nav>
          <div className="global-search"><Search size={15}/><input aria-label="Search dashboards and pages" placeholder="Search dashboards, reports, metrics..." value={globalSearch} onChange={event => setGlobalSearch(event.target.value)}/>{matchingPages.length > 0 && <div className="search-results">{matchingPages.map(item=><button key={item.label} onClick={()=>{setPage(item.label);setGlobalSearch('')}}>{item.label}</button>)}</div>}</div>
          <div className="top-actions">
            <button className="icon-button notification" aria-label="Notifications" onClick={()=>setShowNotifications(true)}><Bell size={18}/><i /></button>
            <div className="avatar">TM</div>
          </div>
        </header>

        <div className="page">
          {page !== 'Data Status' && page !== 'Settings' && page !== 'Data Explorer' && (
            <div className="filter-row">
              <Filter label="Country" value={country} options={countries.length ? ['All countries', ...countries.map(item => item.country_name)] : ['All countries']} onChange={value=>{if(country!==value)setHealthSystems([]);setCountry(value);setCountryGroup('All groups');setRegion('All regions')}}/>
              <Filter label="Country group" value={countryGroup} options={countryGroupOptions} onChange={value=>{if(country!=='All countries'&&value!=='All groups'&&selectedCountry&&!matchesCountryGroup(selectedCountry,value)){setCountry('All countries');setHealthSystems([])}setCountryGroup(value);setRegion('All regions')}}/>
              <Filter label="Health system" value={region} options={['All regions', ...systemsInScope.map(item => item.system_name)]} onChange={setRegion}/>
              <Filter label="Year" value={year} options={yearOptions} onChange={setYear}/>
              <Filter label="Period" value={period} options={periodOptions} onChange={setPeriod}/>
              <Filter label="Pandemic phase" value={phase} options={phaseOptions} onChange={setPhase}/>
              <button className="secondary-button reset-filters" disabled={!filtersAreActive} onClick={resetAnalysisFilters}>Reset filters</button>
              <span className="filter-note">{filteredPerformanceRows.length.toLocaleString()} performance rows · {filteredWorkforceRows.length.toLocaleString()} annual workforce surveys in scope</span>
            </div>
          )}

          {systemError && <div className="inline-error" role="status">{systemError}</div>}
          {(operationalLoadError||referenceJoinError) && <div className="inline-error" role="alert">{operationalLoadError||referenceJoinError}</div>}
          {page !== 'Data Status' && page !== 'Settings' && page !== 'Data Explorer' && <div className="dataset-caveat"><strong>Data provenance:</strong> Performance and workforce values come from the supplied CSV files bundled with this app; their real-world/synthetic provenance has not been independently verified. Supabase supplies reference metadata. These are not live clinical feeds.</div>}
          {page === 'Executive Overview' && <ExecutiveOverview systems={systemsInScope} countries={countries} selectedRegion={region} country={scopeLabel} onNavigate={setPage} status={databaseStatus} performanceRows={filteredPerformanceRows} workforceRows={filteredWorkforceRows} dateDimensions={dateDimensions} timeScopeLabel={timeScopeLabel} question={question} messages={chatMessages} setQuestion={setQuestion} onAsk={askDecisionSupport} />}
          {page === 'Pressure & Bottlenecks' && <PressurePage status={databaseStatus} performanceRows={filteredPerformanceRows} dateDimensions={dateDimensions} countries={countries} scopeLabel={scopeLabel} selectedRegion={region} timeScopeLabel={timeScopeLabel} onNavigate={setPage}/>}
          {page === 'Workforce & Resilience' && <WorkforcePage status={databaseStatus} workforceRows={filteredWorkforceRows} countries={countries} dateDimensions={dateDimensions} scopeLabel={scopeLabel} selectedRegion={region} timeScopeLabel={timeScopeLabel}/>}
          {page === 'Correlation Analysis' && <CorrelationPage status={databaseStatus} systems={systemsInScope} selectedRegion={region} scopeLabel={scopeLabel} performanceRows={filteredPerformanceRows} workforceRows={filteredWorkforceRows} dateDimensions={dateDimensions}/>}
          {page === 'Intervention Lab' && <ScenarioPage />}
          {page === 'Recommendations' && <RecommendationsPage systems={systemsInScope} countries={countries} country={scopeLabel} selectedRegion={region} status={databaseStatus} performanceRows={filteredPerformanceRows} workforceRows={filteredWorkforceRows} onNavigate={setPage}/>}
          {page === 'Reports & Analytics' && <ReportsPage status={databaseStatus} systems={systemsInScope} countries={countries} country={scopeLabel} selectedRegion={region} performanceRows={filteredPerformanceRows} workforceRows={filteredWorkforceRows} timeScopeLabel={timeScopeLabel}/>}
          {page === 'Data Explorer' && <DataExplorerPage compact={compactTables}/>}
          {page === 'Data Status' && <DataStatusPage status={databaseStatus}/>}
          {page === 'Settings' && <SettingsPage compactTables={compactTables} onCompactTables={setCompactTables}/>}
        </div>
      </main>
      {page !== 'Executive Overview' && (
        <div className="assistant-widget">
          {assistantOpen && <section className="assistant-panel" aria-label="AI Decision Support chat">
            <header><div><MessageCircle size={16}/><strong>AI Decision Support</strong></div><button className="icon-button" aria-label="Close assistant" onClick={()=>setAssistantOpen(false)}><X size={16}/></button></header>
            <p className="assistant-note">Rule-based answers use Supabase reference metadata and supplied CSV summaries; not clinical advice or a predictive model.</p>
            <div className="assistant-messages" aria-live="polite">
              {chatMessages.length ? chatMessages.map((message, index)=><div className="ai-chat-turn" key={`${index}-${message.question}`}><p className="ai-chat-question">{message.question}</p><p className="ai-chat-answer">{message.answer}</p></div>) : <p className="assistant-welcome">Ask about data coverage, formulas, recommendations, or open a dashboard tool.</p>}
            </div>
            <div className="assistant-input"><form onSubmit={event=>{event.preventDefault();askDecisionSupport()}}><input placeholder="Ask a question..." aria-label="Ask a question" value={question} onChange={event=>setQuestion(event.target.value)}/><button aria-label="Ask decision support"><ArrowUpRight size={14}/></button></form></div>
          </section>}
          <button className="assistant-launcher" aria-expanded={assistantOpen} onClick={()=>setAssistantOpen(open=>!open)}><MessageCircle size={16}/><span>{assistantOpen ? 'Close assistant' : 'AI help'}</span></button>
        </div>
      )}
      {showNotifications && <Dialog title="Data notifications" onClose={()=>setShowNotifications(false)}><p>Operational summaries use the supplied performance and workforce CSV files. Review Data Status to confirm file counts and the Supabase reference connection; CSV provenance has not been independently verified.</p><button className="secondary-button" onClick={()=>{setPage('Data Status');setShowNotifications(false)}}>Open data status</button></Dialog>}
    </div>
  )
}

function Landing({ onLaunch }: { onLaunch: () => void }) {
  return (
    <div className="landing">
      <header className="landing-nav"><Logo/><button className="primary-button" onClick={onLaunch}>Open dashboard</button></header>
      <main className="landing-section"><div className="section-heading"><div><span>Healthcare reference data</span><h1>NexusFlow</h1></div><p>Explore connected health-system records, transparent comparisons, and clear data-coverage limits.</p></div><button className="primary-button" onClick={onLaunch}>Open dashboard <ArrowUpRight size={16}/></button></main>
    </div>
  )
}

function Filter({label,value,options,onChange,disabled=false}:{label:string,value:string,options:string[],onChange:(v:string)=>void,disabled?:boolean}) {
  return <label className={`filter${disabled?' disabled':''}`}><span>{label}</span><select value={value} disabled={disabled} onChange={e=>onChange(e.target.value)}>{options.map(o=><option key={o}>{o}</option>)}</select></label>
}

function PageHead({title,subtitle,action}:{title:string,subtitle:string,action?:React.ReactNode}) {
  return <div className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function MetricCard({label,value,detail,icon:Icon}:{label:string,value:string,detail:string,icon:typeof Activity}) {
  return <article className="metric-card"><div className="metric-card-icon"><Icon size={18}/></div><span>{label}</span><strong>{value}</strong><small>{detail}</small></article>
}

function summarizePerformanceByDate(rows: HealthPerformanceRow[], dates: DateDimensionRow[]) {
  const dateLabels = new Map(dates.map(item => [item.date_id, item.year_quarter]))
  const grouped = new Map<number, HealthPerformanceRow[]>()
  rows.forEach(row => grouped.set(row.date_id, [...(grouped.get(row.date_id) ?? []), row]))
  return Array.from(grouped, ([dateId, records]) => ({
    dateId,
    label: dateLabels.get(dateId) ?? `Date ${dateId}`,
    ed4hr: averageFor(records, row => row.ed_4hr_pct),
    icu: averageFor(records, row => row.icu_occupancy_pct),
    wait: averageFor(records, row => row.elective_wait_weeks),
    respiratory: averageFor(records, row => row.respiratory_illness_pct),
    cardiovascular: averageFor(records, row => row.cardiovascular_prevalence_pct),
    diabetes: averageFor(records, row => row.diabetes_prevalence_pct),
    cancer: averageFor(records, row => row.cancer_incidence_per_100k),
    count: records.length,
  })).sort((a, b) => a.dateId - b.dateId)
}

function ExecutiveOverview({systems,countries,selectedRegion,country,onNavigate,status,performanceRows,workforceRows,dateDimensions,timeScopeLabel,question,messages,setQuestion,onAsk}:{systems:HealthSystemRow[],countries:CountryRow[],selectedRegion:string,country:string,onNavigate:(page:Page)=>void,status:DatabaseStatus|null,performanceRows:HealthPerformanceRow[],workforceRows:WorkforceRow[],dateDimensions:DateDimensionRow[],timeScopeLabel:string,question:string,messages:ChatMessage[],setQuestion:(value:string)=>void,onAsk:()=>void}) {
  const referencePoints = buildReferencePoints(systems)
  const countryNames = new Map(countries.map(item=>[item.country_id,item.country_name]))
  const displayedPoints = referencePoints
    .filter(item => selectedRegion === 'All regions' || item.system_name === selectedRegion)
    .sort((a,b) => a.hospitalDensityPer100k - b.hospitalDensityPer100k)
  const displayedSystems = systems.filter(item => selectedRegion === 'All regions' || item.system_name === selectedRegion)
  const trendRows = summarizePerformanceByDate(performanceRows, dateDimensions)
  const edAverage = averageFor(performanceRows, row => row.ed_4hr_pct)
  const icuAverage = averageFor(performanceRows, row => row.icu_occupancy_pct)
  const waitAverage = averageFor(performanceRows, row => row.elective_wait_weeks)
  const vacancyAverage = averageFor(workforceRows, row => row.vacancy_rate_pct)
  const scopeDetail = `Unweighted mean · n=${performanceRows.length.toLocaleString()} system-quarter rows`
  const workforceDetail = `Annual survey mean · n=${workforceRows.length.toLocaleString()} system-year rows`
  return <>
    <div className="operations-head">
      <div><h1>Executive Overview</h1><p>{country} · {selectedRegion} · {timeScopeLabel} · supplied operational dataset, not a live feed</p></div>
      <div className="operations-actions"><span className={`connection-pill ${status?.connected?'connected':'disconnected'}`}>{status?.connected?'Supabase reference + CSV facts':'CSV facts loaded'}</span><button className="icon-button" aria-label="Print dashboard" onClick={()=>window.print()}><Download size={16}/></button></div>
    </div>
    <div className="judge-guide"><strong>How to use this dashboard</strong><span>1. Filter geography and time</span><span>2. Review measured CSV indicators</span><span>3. Compare trends and staffing</span><span>4. Check methods and provenance</span></div>
    <div className="quick-kpis">
      <MetricCard label="ED 4-hour rate" value={edAverage===null?'No matching rows':`${edAverage.toFixed(1)}%`} detail={scopeDetail} icon={Activity}/>
      <MetricCard label="ICU occupancy" value={icuAverage===null?'No matching rows':`${icuAverage.toFixed(1)}%`} detail={scopeDetail} icon={HeartPulse}/>
      <MetricCard label="Elective wait" value={waitAverage===null?'No matching rows':`${waitAverage.toFixed(1)} weeks`} detail={scopeDetail} icon={Gauge}/>
      <MetricCard label="Workforce vacancy" value={vacancyAverage===null?'No matching surveys':`${vacancyAverage.toFixed(1)}%`} detail={workforceDetail} icon={Users}/>
    </div>
    <ExecutiveActionBoard referenceCount={displayedPoints.length} status={status} onNavigate={onNavigate}/>
    <div className="operations-grid">
      <section className="panel chart-panel operations-chart">
        <PanelHead title="Service indicators by quarter" subtitle="ED 4-hour rate, ICU occupancy, and respiratory illness · percentages"/>
        {trendRows.length ? <div className="chart-box"><ResponsiveContainer width="100%" height="100%"><LineChart data={trendRows} margin={{top:8,right:12,bottom:0,left:0}}><CartesianGrid stroke="#DFE7E1" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false}/><YAxis unit="%" axisLine={false} tickLine={false}/><Tooltip formatter={(value)=>typeof value==='number'?`${value.toFixed(1)}%`:value}/><Legend/><Line type="monotone" dataKey="ed4hr" name="ED 4-hour rate" stroke="#278451" strokeWidth={2} dot={{r:3}} connectNulls/><Line type="monotone" dataKey="icu" name="ICU occupancy" stroke="#174B35" strokeWidth={2} dot={{r:3}} connectNulls/><Line type="monotone" dataKey="respiratory" name="Respiratory illness" stroke="#A9C9B4" strokeWidth={2} dot={{r:3}} connectNulls/></LineChart></ResponsiveContainer></div> : <div className="empty-chart"><strong>No performance rows match these filters.</strong><span>Reset or change the country, health system, year, period, or pandemic phase.</span></div>}
        <VisualProvenance source="Provided CSV: fact_health_performance.csv" period={timeScopeLabel} units="ED 4-hour rate, ICU occupancy, and respiratory illness (%)" aggregation="Unweighted mean across system-quarter rows for each quarter" method="Arithmetic mean per date_id; dates and phases joined by date_dim" scope={`${country} · ${selectedRegion}`}/>
      </section>
      <section className="panel evidence-panel">
        <PanelHead title="Data in this filter" subtitle="Bundled operational files plus reference counts"/>
        <div className="evidence-list"><div><Database size={15}/><span>Countries</span><strong>{status?.connected ? status.countries : 'Reference unavailable'}</strong></div><div><Users size={15}/><span>Health systems</span><strong>{status?.connected ? status.healthSystems : 'Reference unavailable'}</strong></div><div><Activity size={15}/><span>Performance rows</span><strong>{performanceRows.length.toLocaleString()}</strong></div><div><HeartPulse size={15}/><span>Annual workforce rows</span><strong>{workforceRows.length.toLocaleString()}</strong></div></div>
        <button className="secondary-button" onClick={()=>onNavigate('Data Status')}>Review data status</button>
      </section>
    </div>
    <p className="demo-disclaimer">CSV aggregates are unweighted system-quarter or system-year averages, not population-weighted national estimates. File provenance has not been independently verified; do not interpret as live clinical measurements.</p>
    <section className="panel facility-panel">
      <PanelHead title="Health-system reference records" subtitle={status?.connected?`${displayedSystems.length} rows in the selected country/system scope`:'Reference row count unavailable'}/>
      <div className="facility-table"><table><thead><tr><th>Health system</th><th>Country</th><th>Type</th><th>Population (000s)</th><th>Hospitals</th><th>Hospitals / 100,000</th><th>System code</th></tr></thead><tbody>{displayedPoints.map(item=><tr key={item.system_id}><td>{item.system_name}</td><td>{countryNames.get(item.country_id)??item.country_id}</td><td>{item.area_type}</td><td>{item.population_thousands.toLocaleString()}</td><td>{item.hospitals_count}</td><td>{item.hospitalDensityPer100k.toFixed(2)}</td><td>{item.system_code}</td></tr>)}</tbody></table>{!displayedPoints.length&&<div className="empty-chart">{status?.connected?'No valid reference rows match this filter.':'Reference records are unavailable; no row count is shown.'}</div>}</div>
      <VisualProvenance source="Supabase health_system" period="Cross-sectional; no measurement date" units="Population in thousands; hospital counts; density per 100,000" aggregation="One reference row per health system in scope" method="Density = hospitals_count / population_thousands × 100" scope={`${country} · ${selectedRegion}`}/>
    </section>
    <div className="executive-layout">
      <div className="operations-content">
        <section className="panel evidence-panel">
          <PanelHead title="Operational data scope" subtitle="Packaged evidence; not a live feed"/>
          <p>Current filter: {performanceRows.length.toLocaleString()} performance rows · {workforceRows.length.toLocaleString()} annual workforce rows.</p>
          <p>Use observed trends for screening only. Validate provenance, definitions, and local context; these records do not estimate causal intervention effects.</p>
          <button className="secondary-button" onClick={()=>onNavigate('Data Explorer')}>Open Data Explorer</button>
        </section>
      </div>
      <aside className="insights-rail">
        <div className="insights-head"><div><Network size={17}/><strong>Data Decision Support</strong></div><span>Rule-based</span></div>
        <div className="ai-explainer"><strong>Reference-data assistant</strong><p>Answers from connected records and documented formulas. It is not a generative model or clinical decision tool.</p></div>
        <article className="insight-card"><span className="insight-label">AVAILABLE NOW</span><strong>Compare hospital density within a country.</strong><p>Open the recommendations page to see each system relative to its country median.</p><button onClick={()=>onNavigate('Recommendations')}>View comparisons</button></article>
        {messages.length > 0 && <div className="ai-chat-history" aria-live="polite">{messages.map((message, index)=><div className="ai-chat-turn" key={`${index}-${message.question}`}><p className="ai-chat-question">{message.question}</p><p className="ai-chat-answer">{message.answer}</p></div>)}</div>}
        <div className="insights-question"><form onSubmit={event=>{event.preventDefault();onAsk()}}><input placeholder="Ask about data or formulas..." aria-label="Ask a question" value={question} onChange={event=>setQuestion(event.target.value)}/><button aria-label="Ask decision support"><ArrowUpRight size={14}/></button></form></div>
      </aside>
    </div>
  </>
}

function ExecutiveActionBoard({referenceCount,status,onNavigate}:{referenceCount:number,status:DatabaseStatus|null,onNavigate:(page:Page)=>void}) {
  const [taskStore,setTaskStore]=useState(readActionTasks)
  const performanceRows=status?.performanceAccessible?status.performanceRows:null
  const workforceRows=status?.workforceAccessible?status.workforceRows:null
  const operationalDataLoaded=performanceRows!==null&&workforceRows!==null
  const actions=[
    {
      id:'density-review',
      role:'NEXUSFLOW analysis · Rule-based',
      owner:'Health-system analyst',
      title:'Review country-relative density comparisons',
      summary:'Use the country-median screen to identify reference rows for validation. A difference is not evidence of a capacity, access, or quality gap.',
      evidence:status?.connected?`${referenceCount} valid systems in the current filter; source provenance is not independently verified.`:'Reference data is not currently verified.',
      page:'Recommendations' as Page,
      link:'Open comparisons',
    },
    {
      id:'source-validation',
      role:'Staff follow-up · Data steward',
      owner:'Data steward',
      title:'Validate CSV provenance and measure definitions',
      summary:'Confirm the supplied files’ source, synthetic/real-world status, units, denominators, and system/date joins before presenting their values as real-world findings.',
      evidence:`${performanceRows?.toLocaleString()??'Unverified'} performance rows and ${workforceRows?.toLocaleString()??'unverified'} annual survey rows are packaged with the app; provenance is not independently verified.`,
      page:'Data Status' as Page,
      link:'Review data status',
    },
    {
      id:'operations-onboarding',
      role:'Executive priority · Leadership',
      owner:'Operations lead',
      title:operationalDataLoaded?'Review filtered pressure and workforce signals':'Resolve operational CSV loading',
      summary:operationalDataLoaded
        ?'Use the dated indicators as screening evidence, then validate findings with local teams. The dataset is not a forecast and does not establish which intervention will work.'
        :'Restore access to the supplied performance and workforce CSV files before interpreting operational indicators.',
      evidence:status?`Bundled source rows: performance ${performanceRows??'unverified'}; workforce ${workforceRows??'unverified'}.`:'Operational file counts are still loading.',
      page:operationalDataLoaded?'Pressure & Bottlenecks' as Page:'Data Status' as Page,
      link:operationalDataLoaded?'Review pressure':'Review data status',
    },
  ]
  const commitTasks=(tasks:ActionTask[])=>{
    if(taskStore.issue)return
    try {
      window.localStorage.setItem(actionTaskStorageKey,JSON.stringify({version:1,tasks}))
      setTaskStore({tasks,issue:null})
    } catch(error) {
      const details=error instanceof Error?` ${error.message}`:''
      setTaskStore(current=>({...current,issue:`Action tasks could not be saved.${details}`}))
    }
  }
  const addTask=(action:typeof actions[number])=>{
    if(taskStore.tasks.some(task=>task.title===action.title&&task.status!=='Done'))return
    const task:ActionTask={
      id:`${Date.now()}-${Math.random().toString(36).slice(2,10)}`,
      title:action.title,
      role:action.role,
      owner:action.owner,
      status:'To do',
      dueDate:'',
    }
    commitTasks([...taskStore.tasks,task])
  }
  const updateTask=(id:string,changes:Partial<Pick<ActionTask,'owner'|'status'|'dueDate'>>)=>{
    commitTasks(taskStore.tasks.map(task=>task.id===id?{...task,...changes}:task))
  }
  const completedTasks=taskStore.tasks.filter(task=>task.status==='Done').length
  return <section className="action-board" aria-labelledby="action-board-title">
    <div className="action-board-heading">
      <div><h2 id="action-board-title">Executive action board</h2><p>Evidence-linked next steps for NEXUSFLOW, staff, and leadership.</p></div>
      <span className="local-storage-note">Task tracking saves in this browser only · not shared</span>
    </div>
    <div className="action-template-grid">
      {actions.map(action=>{
        const alreadyAdded=taskStore.tasks.some(task=>task.title===action.title&&task.status!=='Done')
        return <article className="action-template" key={action.id}>
          <div className="action-role">{action.role}</div>
          <h3>{action.title}</h3>
          <p>{action.summary}</p>
          <div className="action-evidence"><strong>Evidence:</strong> {action.evidence}</div>
          <div className="action-template-buttons">
            <button className="secondary-button" onClick={()=>onNavigate(action.page)}>{action.link}</button>
            <button className="primary-button" disabled={alreadyAdded||Boolean(taskStore.issue)} onClick={()=>addTask(action)}>{alreadyAdded?'Task added':'Add staff task'}</button>
          </div>
        </article>
      })}
    </div>
    <div className="action-task-panel">
      <div className="action-task-heading"><div><h3>Staff task list</h3><p>{taskStore.tasks.length} tasks · {completedTasks} complete</p></div><span>Assign an owner, status, and due date</span></div>
      {taskStore.issue&&<p className="action-storage-error" role="alert">{taskStore.issue}</p>}
      {taskStore.tasks.length===0
        ?<p className="action-task-empty">Add a suggested action above to create a tracked staff task.</p>
        :<div className="action-task-list" aria-live="polite">{taskStore.tasks.map(task=><article className="action-task-row" key={task.id}>
          <div className="action-task-name"><strong>{task.title}</strong><span>{task.role}</span></div>
          <label>Owner<input aria-label={`Owner for ${task.title}`} value={task.owner} disabled={Boolean(taskStore.issue)} onChange={event=>updateTask(task.id,{owner:event.target.value})}/></label>
          <label>Due date<input aria-label={`Due date for ${task.title}`} type="date" value={task.dueDate} disabled={Boolean(taskStore.issue)} onChange={event=>updateTask(task.id,{dueDate:event.target.value})}/></label>
          <label>Status<select aria-label={`Status for ${task.title}`} value={task.status} disabled={Boolean(taskStore.issue)} onChange={event=>updateTask(task.id,{status:event.target.value as ActionTaskStatus})}><option>To do</option><option>In progress</option><option>Done</option></select></label>
          <button className="remove-action" disabled={Boolean(taskStore.issue)} aria-label={`Remove ${task.title}`} onClick={()=>commitTasks(taskStore.tasks.filter(item=>item.id!==task.id))}>Remove</button>
        </article>)}</div>}
      <small className="action-task-footnote">Do not enter patient-identifiable or other sensitive health information. Tasks are stored in this browser and are not synced to Supabase.</small>
    </div>
  </section>
}

function PanelHead({title,subtitle}:{title:string,subtitle:string}){return <div className="panel-head"><div><h3>{title}</h3><p>{subtitle}</p></div><button className="icon-button" aria-label={`Print ${title}`} onClick={()=>window.print()}><Download size={16}/></button></div>}

function VisualProvenance({source,period,units,aggregation,scope,method}:{source:string,period:string,units:string,aggregation:string,scope:string,method:string}) {
  return <div className="visual-provenance"><span><strong>Source:</strong> {source}</span><span><strong>Provenance:</strong> Source and synthetic status unverified</span><span><strong>Period:</strong> {period}</span><span><strong>Units:</strong> {units}</span><span><strong>Aggregation:</strong> {aggregation}</span><span><strong>Method:</strong> {method}</span><span><strong>Filters:</strong> {scope}</span></div>
}

function PressurePage({performanceRows,dateDimensions,countries,scopeLabel,selectedRegion,timeScopeLabel,onNavigate}:{status:DatabaseStatus|null,performanceRows:HealthPerformanceRow[],dateDimensions:DateDimensionRow[],countries:CountryRow[],scopeLabel:string,selectedRegion:string,timeScopeLabel:string,onNavigate:(page:Page)=>void}) {
  const trendRows=summarizePerformanceByDate(performanceRows,dateDimensions)
  const dateById=new Map(dateDimensions.map(item=>[item.date_id,item]))
  const phaseGroups=new Map<string,HealthPerformanceRow[]>()
  performanceRows.forEach(row=>{
    const phase=dateById.get(row.date_id)?.pandemic_phase??'Unmapped'
    phaseGroups.set(phase,[...(phaseGroups.get(phase)??[]),row])
  })
  const phaseSummaries=Array.from(phaseGroups,([name,rows])=>({
    name,
    count:rows.length,
    ed:averageFor(rows,row=>row.ed_4hr_pct),
    icu:averageFor(rows,row=>row.icu_occupancy_pct),
    wait:averageFor(rows,row=>row.elective_wait_weeks),
  }))
  const countryNames=new Map(countries.map(item=>[item.country_id,item.country_name]))
  const countryGroups=new Map<number,HealthPerformanceRow[]>()
  performanceRows.forEach(row=>countryGroups.set(row.country_id,[...(countryGroups.get(row.country_id)??[]),row]))
  const countrySummaries=Array.from(countryGroups,([countryId,rows])=>({
    name:countryNames.get(countryId)??`Country ${countryId}`,
    count:rows.length,
    ed:averageFor(rows,row=>row.ed_4hr_pct),
    icu:averageFor(rows,row=>row.icu_occupancy_pct),
    wait:averageFor(rows,row=>row.elective_wait_weeks),
  })).sort((a,b)=>(a.ed??Infinity)-(b.ed??Infinity))
  const lowestQuarter=trendRows.filter(row=>row.ed4hr!==null).reduce<typeof trendRows[number]|null>((lowest,row)=>!lowest||(row.ed4hr??Infinity)<(lowest.ed4hr??Infinity)?row:lowest,null)
  const averageEd=averageFor(performanceRows,row=>row.ed_4hr_pct)
  const averageIcu=averageFor(performanceRows,row=>row.icu_occupancy_pct)
  const averageWait=averageFor(performanceRows,row=>row.elective_wait_weeks)
  return <>
    <PageHead title="Pressure & Bottlenecks" subtitle={`${performanceRows.length.toLocaleString()} supplied system-quarter records · ${scopeLabel} · ${timeScopeLabel}`}/>
    <div className="quick-kpis">
      <MetricCard label="ED 4-hour rate" value={averageEd===null?'No matching rows':`${averageEd.toFixed(1)}%`} detail={`Unweighted mean · n=${performanceRows.length}`} icon={Activity}/>
      <MetricCard label="ICU occupancy" value={averageIcu===null?'No matching rows':`${averageIcu.toFixed(1)}%`} detail={`Unweighted mean · n=${performanceRows.length}`} icon={HeartPulse}/>
      <MetricCard label="Elective wait" value={averageWait===null?'No matching rows':`${averageWait.toFixed(1)} weeks`} detail={`Unweighted mean · n=${performanceRows.length}`} icon={Gauge}/>
      <MetricCard label="Lowest quarterly ED rate" value={lowestQuarter?.ed4hr===null||lowestQuarter?.ed4hr===undefined?'No matching rows':`${lowestQuarter.ed4hr.toFixed(1)}%`} detail={lowestQuarter?.label??'No matching quarter'} icon={AlertTriangle}/>
    </div>
    <div className="dashboard-grid">
      <section className="panel"><PanelHead title="Quarterly service indicators" subtitle="Observed file values summarized across matched systems"/>
        {trendRows.length?<div className="chart-box"><ResponsiveContainer width="100%" height="100%"><LineChart data={trendRows}><CartesianGrid stroke="#DFE7E1" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false}/><YAxis unit="%" axisLine={false} tickLine={false}/><Tooltip formatter={value=>typeof value==='number'?`${value.toFixed(1)}%`:value}/><Legend/><Line type="monotone" dataKey="ed4hr" name="ED 4-hour rate" stroke="#278451" dot={false}/><Line type="monotone" dataKey="icu" name="ICU occupancy" stroke="#174B35" dot={false}/><Line type="monotone" dataKey="respiratory" name="Respiratory illness" stroke="#A9C9B4" dot={false}/></LineChart></ResponsiveContainer></div>:<div className="empty-chart"><strong>No performance rows match the active filters.</strong><span>Change or reset the geography and time filters to inspect other records.</span></div>}
        <VisualProvenance source="Provided CSV: fact_health_performance.csv" period={timeScopeLabel} units="Percent for ED 4-hour rate, ICU occupancy, respiratory illness; waits in weeks" aggregation="Arithmetic mean across system-quarter records by date_id" method="Quarterly means are unweighted across records; no population weighting" scope={`${scopeLabel} · ${selectedRegion}`}/>
      </section>
      <section className="panel"><PanelHead title="Pandemic-phase comparison" subtitle="Date phase is joined from Supabase date_dim"/>
        {phaseSummaries.length?<div className="phase-list">{phaseSummaries.map(item=><div key={item.name}><span>{item.name}</span><b>ED {item.ed===null?'—':`${item.ed.toFixed(1)}%`} · ICU {item.icu===null?'—':`${item.icu.toFixed(1)}%`}</b><strong>{item.count.toLocaleString()} rows · wait {item.wait===null?'—':`${item.wait.toFixed(1)} wk`}</strong></div>)}</div>:<div className="empty-chart">No phase-matched observations.</div>}
        <VisualProvenance source="Provided performance CSV + Supabase date_dim" period={timeScopeLabel} units="Percent; elective wait in weeks" aggregation="Unweighted mean by mapped pandemic phase" method="Join on date_id, then arithmetic mean across system-quarter records" scope={`${scopeLabel} · ${selectedRegion}`}/>
      </section>
    </div>
    <section className="panel"><PanelHead title="Country-level indicator summaries" subtitle="Descriptive averages; country filters apply to this table"/>
      {countrySummaries.length?<div className="table-wrap"><table><thead><tr><th>Country</th><th>Rows</th><th>ED 4-hour rate (%)</th><th>ICU occupancy (%)</th><th>Elective wait (weeks)</th></tr></thead><tbody>{countrySummaries.map(item=><tr key={item.name}><td>{item.name}</td><td>{item.count}</td><td>{item.ed?.toFixed(1)??'—'}</td><td>{item.icu?.toFixed(1)??'—'}</td><td>{item.wait?.toFixed(1)??'—'}</td></tr>)}</tbody></table></div>:<div className="empty-chart">No country-level summaries match these filters.</div>}
      <VisualProvenance source="Provided CSV: fact_health_performance.csv" period={timeScopeLabel} units="Percent and weeks" aggregation="Unweighted mean across system-quarter records by country" method="Group by country_id; each row receives equal weight" scope={`${scopeLabel} · ${selectedRegion}`}/>
    </section>
    <section className="panel"><PanelHead title="Disease indicator trends" subtitle="Cardiovascular/diabetes prevalence, cancer incidence, and respiratory illness"/>
      {trendRows.length?<div className="chart-box wide-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={trendRows} margin={{top:8,right:18,bottom:0,left:0}}><CartesianGrid stroke="#DFE7E1" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false}/><YAxis yAxisId="percent" unit="%" axisLine={false} tickLine={false}/><YAxis yAxisId="incidence" orientation="right" axisLine={false} tickLine={false}/><Tooltip/><Legend/><Line yAxisId="percent" type="monotone" dataKey="cardiovascular" name="Cardiovascular prevalence (%)" stroke="#174B35" dot={false}/><Line yAxisId="percent" type="monotone" dataKey="diabetes" name="Diabetes prevalence (%)" stroke="#278451" dot={false}/><Line yAxisId="percent" type="monotone" dataKey="respiratory" name="Respiratory illness (%)" stroke="#A9C9B4" dot={false}/><Line yAxisId="incidence" type="monotone" dataKey="cancer" name="Cancer incidence per 100,000" stroke="#68766E" dot={false}/></LineChart></ResponsiveContainer></div>:<div className="empty-chart">No disease indicator rows match these filters.</div>}
      <VisualProvenance source="Provided CSV: fact_health_performance.csv" period={timeScopeLabel} units="Prevalence/illness percentages; cancer incidence per 100,000" aggregation="Unweighted mean across system-quarter rows by quarter" method="Arithmetic mean per date_id; distinct axes preserve percentage and incidence units" scope={`${scopeLabel} · ${selectedRegion}`}/>
    </section>
    <p className="demo-disclaimer">Values are packaged CSV aggregates; the source and synthetic/real-world provenance have not been independently verified. These summaries are not live service data, forecasts, or causal estimates.</p>
    <button className="secondary-button" onClick={()=>onNavigate('Data Explorer')}>Inspect source records</button>
  </>
}

function WorkforcePage({workforceRows,countries,dateDimensions,scopeLabel,selectedRegion,timeScopeLabel}:{status:DatabaseStatus|null,workforceRows:WorkforceRow[],countries:CountryRow[],dateDimensions:DateDimensionRow[],scopeLabel:string,selectedRegion:string,timeScopeLabel:string}) {
  const grouped=new Map<number,WorkforceRow[]>()
  workforceRows.forEach(row=>grouped.set(row.survey_year,[...(grouped.get(row.survey_year)??[]),row]))
  const annualRows=Array.from(grouped,([year,rows])=>({
    year,
    label:String(year),
    burnout:averageFor(rows,row=>row.burnout_index),
    vacancy:averageFor(rows,row=>row.vacancy_rate_pct),
    doctors:averageFor(rows,row=>row.doctors_per_1000),
    nurses:averageFor(rows,row=>row.nurses_per_1000),
    count:rows.length,
  })).sort((a,b)=>a.year-b.year)
  const peak=annualRows.filter(row=>row.burnout!==null).reduce<typeof annualRows[number]|null>((highest,row)=>!highest||(row.burnout??-Infinity)>(highest.burnout??-Infinity)?row:highest,null)
  const countryById=new Map(countries.map(item=>[item.country_id,item]))
  const ukRows=workforceRows.filter(row=>countryById.get(row.country_id)?.iso3==='GBR')
  const euRows=workforceRows.filter(row=>countryById.get(row.country_id)?.is_eu_member)
  const countryMean=(rows:WorkforceRow[],select:(row:WorkforceRow)=>number)=>averageFor(rows,select)
  const phaseByDateId=new Map(dateDimensions.map(item=>[item.date_id,item.pandemic_phase]))
  const availablePhases=Array.from(new Set(workforceRows.map(row=>phaseByDateId.get(row.date_id)??'Unmapped')))
  return <>
    <PageHead title="Workforce & Resilience" subtitle={`${workforceRows.length.toLocaleString()} annual survey records · ${scopeLabel} · ${timeScopeLabel}`}/>
    <div className="quick-kpis">
      <MetricCard label="Burnout index" value={averageFor(workforceRows,row=>row.burnout_index)?.toFixed(1)??'No matching surveys'} detail={`Annual survey mean · n=${workforceRows.length}`} icon={Users}/>
      <MetricCard label="Vacancy rate" value={averageFor(workforceRows,row=>row.vacancy_rate_pct)===null?'No matching surveys':`${averageFor(workforceRows,row=>row.vacancy_rate_pct)!.toFixed(1)}%`} detail={`Annual survey mean · n=${workforceRows.length}`} icon={Activity}/>
      <MetricCard label="Doctors / 1,000" value={averageFor(workforceRows,row=>row.doctors_per_1000)?.toFixed(2)??'No matching surveys'} detail={`Annual survey mean · n=${workforceRows.length}`} icon={HeartPulse}/>
      <MetricCard label="Nurses / 1,000" value={averageFor(workforceRows,row=>row.nurses_per_1000)?.toFixed(2)??'No matching surveys'} detail={`Annual survey mean · n=${workforceRows.length}`} icon={Database}/>
    </div>
    {peak&&<div className="no-data-banner"><Users size={19}/><div><strong>Highest selected-scope mean burnout index: {peak.year} ({peak.burnout?.toFixed(1)}).</strong><span>This is the maximum annual mean in the filtered file, not a validated clinical threshold. Available pandemic phase labels for these annual survey dates: {availablePhases.join(', ')}.</span></div></div>}
    <section className="panel"><PanelHead title="Annual workforce survey trend" subtitle="Survey years are shown as annual observations, not quarter-over-quarter measures"/>
      {annualRows.length?<div className="chart-box wide-chart"><ResponsiveContainer width="100%" height="100%"><LineChart data={annualRows} margin={{top:8,right:18,bottom:0,left:0}}><CartesianGrid stroke="#DFE7E1" vertical={false}/><XAxis dataKey="label" axisLine={false} tickLine={false}/><YAxis yAxisId="burnout" axisLine={false} tickLine={false} label={{value:'Burnout index',angle:-90,position:'insideLeft'}}/><YAxis yAxisId="vacancy" orientation="right" unit="%" axisLine={false} tickLine={false}/><Tooltip/><Legend/><Line yAxisId="burnout" type="monotone" dataKey="burnout" name="Burnout index" stroke="#174B35" strokeWidth={2} dot={{r:3}}/><Line yAxisId="vacancy" type="monotone" dataKey="vacancy" name="Vacancy rate (%)" stroke="#278451" strokeWidth={2} dot={{r:3}}/></LineChart></ResponsiveContainer></div>:<div className="empty-chart"><strong>No annual survey rows match these filters.</strong><span>Workforce records are collected on Q4 date IDs; selecting another quarter may remove annual observations.</span></div>}
      <VisualProvenance source="Provided CSV: workforce.csv" period={timeScopeLabel} units="Burnout index; vacancy percent" aggregation="Unweighted mean across system-year survey rows" method="Group by survey_year; annual surveys linked by date_id" scope={`${scopeLabel} · ${selectedRegion}`}/>
    </section>
    <section className="panel"><PanelHead title="UK and EU-member comparison" subtitle="Unweighted system-year means under the active filters"/>
      <div className="finding-grid"><div><span>UK burnout index</span><strong>{countryMean(ukRows,row=>row.burnout_index)?.toFixed(1)??'No matching surveys'}</strong></div><div><span>EU burnout index</span><strong>{countryMean(euRows,row=>row.burnout_index)?.toFixed(1)??'No matching surveys'}</strong></div><div><span>UK vacancy rate</span><strong>{countryMean(ukRows,row=>row.vacancy_rate_pct)?.toFixed(1)??'No matching surveys'}{ukRows.length?'%':''}</strong></div><div><span>EU vacancy rate</span><strong>{countryMean(euRows,row=>row.vacancy_rate_pct)?.toFixed(1)??'No matching surveys'}{euRows.length?'%':''}</strong></div></div>
      <VisualProvenance source="Provided workforce.csv + Supabase country reference" period={timeScopeLabel} units="Burnout index; vacancy percent" aggregation="Unweighted mean across matched system-year rows" method="Country classification via iso3=GBR and is_eu_member" scope={`${scopeLabel} · ${selectedRegion}`}/>
    </section>
    <section className="panel"><PanelHead title="Pre- vs post-2022 annual comparison" subtitle="2022 and earlier compared with 2023 onward; filtered rows only"/>
      {[
        {label:'Burnout index',select:(row:WorkforceRow)=>row.burnout_index},
        {label:'Vacancy rate (%)',select:(row:WorkforceRow)=>row.vacancy_rate_pct},
      ].map(metric=>{
        const pre=averageFor(workforceRows.filter(row=>row.survey_year<=2022),metric.select)
        const post=averageFor(workforceRows.filter(row=>row.survey_year>2022),metric.select)
        return <div className="phase-list" key={metric.label}><div><span>{metric.label}</span><b>2022 and earlier: {pre===null?'No matching surveys':pre.toFixed(1)}</b><strong>2023 onward: {post===null?'No matching surveys':post.toFixed(1)}</strong></div></div>
      })}
      <VisualProvenance source="Provided CSV: workforce.csv" period="Annual survey rows in active filters" units="Burnout index; vacancy percent" aggregation="Unweighted system-year means for years ≤2022 vs >2022" method="Descriptive split; no causal interpretation" scope={`${scopeLabel} · ${selectedRegion}`}/>
    </section>
    <p className="demo-disclaimer">Annual survey values are file-provided descriptive summaries; provenance, representativeness, definitions, and response denominators have not been independently verified. Correlation does not establish that vacancies cause burnout.</p>
  </>
}

type OperationalPairId='wait-los'|'wait-spend'|'ed-icu'|'vacancy-burnout'

function CorrelationPage({systems,selectedRegion,scopeLabel,performanceRows,workforceRows,dateDimensions}:{status:DatabaseStatus|null,systems:HealthSystemRow[],selectedRegion:string,scopeLabel:string,performanceRows:HealthPerformanceRow[],workforceRows:WorkforceRow[],dateDimensions:DateDimensionRow[]}) {
  const [method,setMethod]=useState<CorrelationMethod>('Pearson')
  const [pairId,setPairId]=useState<OperationalPairId>('wait-los')
  const namesById=new Map(systems.map(item=>[item.system_id,item.system_name]))
  const dateLabels=new Map(dateDimensions.map(item=>[item.date_id,item.year_quarter]))
  const pairs:Record<OperationalPairId,{label:string;xLabel:string;yLabel:string;units:string;grain:string;points:{name:string;x:number;y:number}[]}>={
    'wait-los':{label:'Elective wait vs length of stay',xLabel:'Elective wait (weeks)',yLabel:'Length of stay (days)',units:'Weeks and days',grain:'System-quarter observations',points:performanceRows.map(row=>({name:`${namesById.get(row.system_id)??row.system_id} · ${dateLabels.get(row.date_id)??row.date_id}`,x:row.elective_wait_weeks,y:row.avg_length_of_stay_days}))},
    'wait-spend':{label:'Elective wait vs health spending',xLabel:'Elective wait (weeks)',yLabel:'Spend per capita (USD)',units:'Weeks and USD per capita',grain:'System-quarter observations',points:performanceRows.map(row=>({name:`${namesById.get(row.system_id)??row.system_id} · ${dateLabels.get(row.date_id)??row.date_id}`,x:row.elective_wait_weeks,y:row.health_spend_per_capita_usd}))},
    'ed-icu':{label:'ED 4-hour rate vs ICU occupancy',xLabel:'ED 4-hour rate (%)',yLabel:'ICU occupancy (%)',units:'Percent',grain:'System-quarter observations',points:performanceRows.map(row=>({name:`${namesById.get(row.system_id)??row.system_id} · ${dateLabels.get(row.date_id)??row.date_id}`,x:row.ed_4hr_pct,y:row.icu_occupancy_pct}))},
    'vacancy-burnout':{label:'Vacancy vs burnout',xLabel:'Vacancy rate (%)',yLabel:'Burnout index',units:'Percent and index',grain:'System-year survey observations',points:workforceRows.map(row=>({name:`${namesById.get(row.system_id)??row.system_id} · ${row.survey_year}`,x:row.vacancy_rate_pct,y:row.burnout_index}))},
  }
  const pair=pairs[pairId]
  const result=useMemo(()=>calculateNumericCorrelation(pair.points.map(point=>point.x),pair.points.map(point=>point.y),method),[pair.points,method])
  const correlationLabel=result.coefficient===null?'Not defined':result.coefficient.toFixed(3)
  const pairOptions:Record<OperationalPairId,string>={'wait-los':'Elective wait vs length of stay','wait-spend':'Elective wait vs health spending','ed-icu':'ED 4-hour rate vs ICU occupancy','vacancy-burnout':'Vacancy vs burnout'}
  return <>
    <PageHead title="Correlation Analysis" subtitle={`${scopeLabel} · ${selectedRegion} · operational associations under active date filters`}/>
    <div className="analysis-controls"><Filter label="Measure pair" value={pairOptions[pairId]} options={Object.values(pairOptions)} onChange={value=>setPairId((Object.keys(pairOptions) as OperationalPairId[]).find(id=>pairOptions[id]===value)??'wait-los')}/><Filter label="Method" value={method} options={['Pearson','Spearman']} onChange={value=>setMethod(value==='Spearman'?'Spearman':'Pearson')}/></div>
    <div className="correlation-grid"><section className="panel"><PanelHead title={pair.label} subtitle={`${pair.xLabel} vs ${pair.yLabel}`}/>{result.sampleSize>1?<div className="chart-box"><ResponsiveContainer width="100%" height="100%"><ScatterChart margin={{top:12,right:18,bottom:22,left:8}}><CartesianGrid stroke="#DFE7E1"/><XAxis type="number" dataKey="x" name={pair.xLabel} label={{value:pair.xLabel,position:'insideBottom',offset:-10}} axisLine={false} tickLine={false}/><YAxis type="number" dataKey="y" name={pair.yLabel} label={{value:pair.yLabel,angle:-90,position:'insideLeft'}} axisLine={false} tickLine={false}/><Tooltip cursor={{strokeDasharray:'3 3'}} formatter={(value)=>typeof value==='number'?value.toFixed(2):value}/><Scatter name={pair.grain} data={pair.points} dataKey="y" fill="#278451"/></ScatterChart></ResponsiveContainer></div>:<div className="empty-chart"><strong>Not enough matched observations for this pair.</strong><span>Try another pair or broaden the geography and time filters. Annual workforce rows are recorded at Q4.</span></div>}<VisualProvenance source={pairId==='vacancy-burnout'?'Provided CSV: workforce.csv':'Provided CSV: fact_health_performance.csv'} period="Active year, quarter, and phase filters" units={pair.units} aggregation={pair.grain} method={`${method} correlation; n=${result.sampleSize}`} scope={`${scopeLabel} · ${selectedRegion}`}/></section><section className="panel correlation-summary"><PanelHead title="Analysis summary" subtitle={`Current filter scope: ${scopeLabel} · ${selectedRegion}`}/><div className={`correlation-value${result.coefficient===null?' unavailable':''}`}><span>{method} coefficient</span><strong>{correlationLabel}</strong><small>{result.coefficient===null?'Coefficient undefined for this sample':'Calculated from matched filtered observations'}</small></div><dl><div><dt>Measure pair</dt><dd>{pair.label}</dd></div><div><dt>Sample size</dt><dd>{result.sampleSize} observations</dd></div><div><dt>Grain</dt><dd>{pair.grain}</dd></div><div><dt>Units</dt><dd>{pair.units}</dd></div></dl><p className="caution">Correlation does not imply causation. The same health systems may contribute multiple observations over time, so samples are repeated system records and are not independent. Values are unweighted and file provenance is unverified.</p></section></div>
  </>
}

function ScenarioPage() {
  const [vacancyAssumption,setVacancyAssumption]=useState(12)
  const [efficiencyAssumption,setEfficiencyAssumption]=useState(8)
  const [capacityAssumption,setCapacityAssumption]=useState(5)
  return <>
    <PageHead title="Intervention Lab" subtitle="Hypothetical assumptions only; no forecast or outcome estimate"/>
    <div className="no-data-banner"><SlidersHorizontal size={19}/><div><strong>Sandbox values are not calibrated by the supplied data.</strong><span>The controls below record hypothetical assumptions only. No waiting-time, occupancy, staffing, or patient-outcome estimate is calculated.</span></div></div>
    <div className="scenario-layout"><section className="panel scenario-controls"><PanelHead title="Hypothetical assumptions" subtitle="Illustrative inputs; not measured changes"/><RangeControl label="Assumed vacancy reduction" value={vacancyAssumption} min={0} max={30} suffix="%" onChange={setVacancyAssumption}/><RangeControl label="Assumed operational-efficiency change" value={efficiencyAssumption} min={0} max={20} suffix="%" onChange={setEfficiencyAssumption}/><RangeControl label="Assumed capacity adjustment" value={capacityAssumption} min={0} max={15} suffix="%" onChange={setCapacityAssumption}/></section><section className="panel scenario-results"><PanelHead title="Assumptions selected" subtitle="No modeled impact is available"/><div className="impact-row"><div><span>Vacancy assumption</span><strong>{vacancyAssumption}%</strong></div><div><span>Efficiency assumption</span><strong>{efficiencyAssumption}%</strong></div><div><span>Capacity assumption</span><strong>{capacityAssumption}%</strong></div></div><p className="caution">These values are user-entered scenario inputs only. There is no operational baseline, causal model, calibration, or uncertainty estimate, so they must not be interpreted as expected intervention effects.</p></section></div>
    <section className="panel"><PanelHead title="Requirements before simulation" subtitle="Evidence needed for a responsible estimate"/><div className="finding-grid"><div><span>Baseline</span><strong>Observed outcomes and time window</strong></div><div><span>Intervention</span><strong>Defined, measurable exposure</strong></div><div><span>Method</span><strong>Validated causal or forecasting design</strong></div><div><span>Validation</span><strong>Back-testing and uncertainty reporting</strong></div></div></section>
  </>
}

function RangeControl({label,value,min,max,suffix,onChange}:{label:string,value:number,min:number,max:number,suffix:string,onChange:(value:number)=>void}) {
  return <div className="range-control"><div><label>{label}</label><strong>{value}{suffix}</strong></div><input aria-label={label} type="range" min={min} max={max} value={value} onChange={event=>onChange(Number(event.target.value))}/></div>
}

type SignalMetric='elective_wait_weeks'|'icu_occupancy_pct'|'ed_4hr_pct'|'vacancy_rate_pct'|'burnout_index'

function RecommendationsPage({systems,countries,country,selectedRegion,status,performanceRows,workforceRows,onNavigate}:{systems:HealthSystemRow[],countries:CountryRow[],country:string,selectedRegion:string,status:DatabaseStatus|null,performanceRows:HealthPerformanceRow[],workforceRows:WorkforceRow[],onNavigate:(page:Page)=>void}) {
  const [comparison,setComparison]=useState('All comparisons')
  const [selectedId,setSelectedId]=useState<number|null>(null)
  const [signalMetric,setSignalMetric]=useState<SignalMetric>('elective_wait_weeks')
  const countryNames = new Map(countries.map(item=>[item.country_id,item.country_name]))
  const systemsById=new Map(systems.map(item=>[item.system_id,item]))
  const signalLabels:Record<SignalMetric,string>={
    elective_wait_weeks:'Elective wait (weeks)',
    icu_occupancy_pct:'ICU occupancy (%)',
    ed_4hr_pct:'ED 4-hour rate (%)',
    vacancy_rate_pct:'Vacancy rate (%)',
    burnout_index:'Burnout index',
  }
  const signalRows=new Map<number,number[]>()
  if(signalMetric==='vacancy_rate_pct'||signalMetric==='burnout_index'){
    workforceRows.forEach(row=>{
      const value=signalMetric==='vacancy_rate_pct'?row.vacancy_rate_pct:row.burnout_index
      signalRows.set(row.system_id,[...(signalRows.get(row.system_id)??[]),value])
    })
  }else{
    performanceRows.forEach(row=>{
      const value=signalMetric==='elective_wait_weeks'?row.elective_wait_weeks:signalMetric==='icu_occupancy_pct'?row.icu_occupancy_pct:row.ed_4hr_pct
      signalRows.set(row.system_id,[...(signalRows.get(row.system_id)??[]),value])
    })
  }
  const operationalSignals=Array.from(signalRows,([systemId,values])=>({
    systemId,
    system:systemsById.get(systemId),
    value:average(values),
    sampleSize:values.length,
  })).filter(item=>item.system&&item.value!==null)
  const scopeMedian=median(operationalSignals.flatMap(item=>item.value===null?[]:[item.value]))
  const displayedSignals=[...operationalSignals].sort((a,b)=>(b.value??0)-(a.value??0)).slice(0,8)
  const referencePoints=buildReferencePoints(systems)
    .filter(item=>selectedRegion==='All regions'||item.system_name===selectedRegion)
    .sort((a,b)=>(a.referenceIndex??Infinity)-(b.referenceIndex??Infinity))
  const classify=(referenceIndex:number|null)=>referenceIndex===null?'Not comparable':referenceIndex<100?'Below country median':referenceIndex>100?'Above country median':'At country median'
  const visibleRecommendations=referencePoints.filter(item=>comparison==='All comparisons'||classify(item.referenceIndex)===comparison)
  const exportRows=visibleRecommendations.map(item=>({
    health_system:item.system_name,
    country:countryNames.get(item.country_id)??item.country_id,
    population_thousands:item.population_thousands,
    hospitals:item.hospitals_count,
    hospitals_per_100k:item.hospitalDensityPer100k,
    country_median_index:item.referenceIndex,
    comparison:classify(item.referenceIndex),
  }))
  return <>
    <PageHead title="Recommendations" subtitle="Evidence-based screening comparisons · validate locally before acting" action={<button className="secondary-button" disabled={!exportRows.length} onClick={()=>downloadCsv('nexusflow-reference-comparisons.csv',Object.keys(exportRows[0]??{}),exportRows)}><Download size={16}/> Export comparisons</button>}/>
    <section className="panel operational-screening"><PanelHead title="Operational screening signal" subtitle="Uses the supplied fact files and current geography/time filters"/>
      <div className="analysis-controls"><Filter label="Measure" value={signalLabels[signalMetric]} options={Object.values(signalLabels)} onChange={value=>setSignalMetric((Object.keys(signalLabels) as SignalMetric[]).find(key=>signalLabels[key]===value)??'elective_wait_weeks')}/></div>
      <p className="caution">Each system is summarized by its unweighted mean in the selected periods. The comparison is against the selected-scope median, not a clinical threshold or quality rating; higher values are not automatically worse.</p>
      {displayedSignals.length?<div className="table-wrap"><table><thead><tr><th>Health system</th><th>Country</th><th>{signalLabels[signalMetric]}</th><th>Rows</th><th>Relative to selected-scope median</th></tr></thead><tbody>{displayedSignals.map(item=><tr key={item.systemId}><td>{item.system?.system_name}</td><td>{countryNames.get(item.system?.country_id??-1)??'—'}</td><td>{item.value?.toFixed(2)}</td><td>{item.sampleSize}</td><td>{operationalSignals.length<2?'Single-system scope':scopeMedian!==null&&item.value!==null?(item.value>scopeMedian?'Above':item.value<scopeMedian?'Below':'At')+' median':'Not comparable'}</td></tr>)}</tbody></table></div>:<div className="empty-chart"><strong>No operational rows match these filters.</strong><span>Change the geography or time filters to view measured screening summaries.</span></div>}
      <VisualProvenance source={signalMetric==='vacancy_rate_pct'||signalMetric==='burnout_index'?'Provided CSV: workforce.csv':'Provided CSV: fact_health_performance.csv'} period="Active year, quarter, and phase filters" units={signalLabels[signalMetric]} aggregation="Unweighted mean per health system, then compared with selected-scope median" method="Median of the displayed system-level means; no external benchmark applied" scope={`${country} · ${selectedRegion}`}/>
    </section>
    <div className="recommendation-context"><strong>Selected scope: {country} · {selectedRegion}</strong><span>Each system is compared with the median hospital density for its own country, even when viewing all countries together.</span><VisualProvenance source="Supabase health_system" period="Cross-sectional; no measurement date" units="Hospitals per 100,000 residents; index relative to country median" aggregation="System-level density, then country-specific median index" method="Density and median-index formulas in Reports & Analytics" scope={`${country} · ${selectedRegion}`}/></div>
    <div className="analysis-controls"><Filter label="Comparison" value={comparison} options={['All comparisons','Below country median','At country median','Above country median']} onChange={setComparison}/></div>
    <div className="recommendation-list">{visibleRecommendations.map(item=>{
      const finding=classify(item.referenceIndex)
      const isSelected=selectedId===item.system_id
      return <article className="recommendation" key={item.system_id}>
        <div className={`reference-tag ${finding==='Below country median'?'below':finding==='Above country median'?'above':'at'}`}>{finding}</div>
        <div className="rec-main"><h3>{item.system_name}</h3><p><strong>Reference finding:</strong> {item.hospitalDensityPer100k.toFixed(2)} hospitals per 100,000 people; {item.referenceIndex===null?'no valid country median is available':`${Math.abs(item.referenceIndex-100).toFixed(1)}% ${item.referenceIndex<100?'below':'above'} the country median`}.</p><p><strong>Evidence:</strong> {item.hospitals_count} listed hospitals and population {item.population_thousands.toLocaleString()} thousand.</p><div className="rec-tags"><span>{countryNames.get(item.country_id)??`Country ${item.country_id}`}</span><span>Reference density</span><span>Country-relative comparison</span></div></div>
        <button className="secondary-button" onClick={()=>setSelectedId(isSelected?null:item.system_id)}>{isSelected?'Hide method':'Explain comparison'} <ArrowUpRight size={14}/></button>
        {isSelected&&<div className="rec-detail"><div><strong>Calculation</strong><p>{item.hospitals_count} / {item.population_thousands.toLocaleString()} × 100 = {item.hospitalDensityPer100k.toFixed(2)} hospitals per 100,000 people.</p></div><div><strong>Country reference</strong><p>Index = this system's density ÷ the median density of valid systems in its country × 100. An index of 100 is the country median.</p></div><div><strong>How to use it</strong><p>Use as a prompt to review local service mix, boundaries, and source definitions. Do not infer access, capacity, quality, demand, or an intervention effect.</p></div><div><strong>Operational data coverage</strong><p>Performance: {status?.performanceAccessible?`${status.performanceRows} supplied CSV rows`:'CSV unavailable'}; workforce: {status?.workforceAccessible?`${status.workforceRows} supplied CSV rows`:'CSV unavailable'}. This density comparison does not use either fact file.</p></div></div>}
      </article>
    })}
      {!visibleRecommendations.length&&<div className="empty-recommendations"><ClipboardCheck size={26}/><h3>{systems.length?'No valid comparisons match this filter':'Health-system reference data is unavailable'}</h3><p>{systems.length?'Try another comparison filter. Systems without a valid population value are excluded from density calculations.':'Connect Supabase and load health_system reference rows to calculate country-relative comparisons.'}</p><button className="secondary-button" onClick={()=>onNavigate('Data Status')}>Review data status</button></div>}</div>
  </>
}

function ReportsPage({status,systems,countries,country,selectedRegion,performanceRows,workforceRows,timeScopeLabel}:{status:DatabaseStatus|null,systems:HealthSystemRow[],countries:CountryRow[],country:string,selectedRegion:string,performanceRows:HealthPerformanceRow[],workforceRows:WorkforceRow[],timeScopeLabel:string}) {
  const reports=['Data coverage','Operational metrics','Hospital-density methodology','Correlation methodology','Unmeasured domains']
  const [selected,setSelected]=useState(reports[0])
  const referencePoints=buildReferencePoints(systems).filter(item=>selectedRegion==='All regions'||item.system_name===selectedRegion)
  const countryNames = new Map(countries.map(item=>[item.country_id,item.country_name]))
  const exportRows=referencePoints.map(item=>({
    health_system:item.system_name,
    country:countryNames.get(item.country_id)??item.country_id,
    population_thousands:item.population_thousands,
    hospitals:item.hospitals_count,
    hospitals_per_100k:item.hospitalDensityPer100k,
    country_median_index:item.referenceIndex,
  }))
  const coverageRows=datasetTableNames.map(dataset=>{
    const coverage=status?.datasets?.[dataset]
    return {
      dataset,
      source:coverage?.source??'Not verified',
      accessible:coverage?.accessible??false,
      rows:coverage?.accessible?coverage.rows??'Unverified':'Unverified',
      supabaseRows:coverage?.source==='Provided CSV'?coverage.supabaseRows??'Unverified':'Not applicable',
    }
  })
  return <>
    <PageHead title="Reports & Analytics" subtitle="Data coverage, formulas, and interpretation boundaries"/>
    <div className="reports-layout"><section className="report-types"><h3>Report sections</h3>{reports.map(report=><button className={selected===report?'selected':''} key={report} onClick={()=>setSelected(report)}><FileText size={16}/><span>{report}</span><ChevronDown size={14}/></button>)}</section><section className="panel report-preview"><div className="report-toolbar"><strong>Report · {selected}</strong><div><button className="secondary-button" onClick={()=>window.print()}><Printer size={15}/> Print / PDF</button>{selected==='Hospital-density methodology'?<button className="secondary-button" disabled={!exportRows.length} onClick={()=>downloadCsv('nexusflow-hospital-density.csv',Object.keys(exportRows[0]??{}),exportRows)}><Download size={15}/> Comparison CSV</button>:<button className="secondary-button" onClick={()=>downloadCsv('nexusflow-data-coverage.csv',['dataset','source','accessible','rows','supabaseRows'],coverageRows)}><Download size={15}/> Coverage CSV</button>}</div></div><div className="report-document"><div className="report-brand"><Logo/><span>{country} · {selectedRegion}</span></div><h2>{selected}</h2>
      {selected==='Data coverage'&&<><p className="report-sub">Reference tables come from Supabase; the operational observations are bundled from the supplied CSV files.</p><div className="report-kpis"><div><span>Countries</span><strong>{status?.connected?status.countries:'Reference unavailable'}</strong></div><div><span>Health systems</span><strong>{status?.connected?status.healthSystems:'Reference unavailable'}</strong></div><div><span>Performance CSV rows</span><strong>{status?.performanceAccessible?status.performanceRows:'CSV unavailable'}</strong></div><div><span>Workforce CSV rows</span><strong>{status?.workforceAccessible?status.workforceRows:'CSV unavailable'}</strong></div></div><h3>Interpretation</h3><p>Packaged CSV counts are distinct from Supabase fact-table counts. Their provenance has not been independently verified.</p><ul>{coverageRows.map(row=><li key={row.dataset}>{row.dataset}: {row.accessible?`${row.rows} rows · ${row.source}${row.supabaseRows==='Not applicable'?'':row.supabaseRows==='Unverified'?' · Supabase fact-table count unverified':` · Supabase fact table ${row.supabaseRows} rows`}`:'Not verified'}.</li>)}</ul></>}
      {selected==='Operational metrics'&&<><p className="report-sub">{country} · {selectedRegion} · {timeScopeLabel}</p><h3>Performance and pressure</h3><p><code>filtered_metric_mean = Σ(metricᵢ) / n</code></p><p>Each record contributes equally to unweighted system-quarter summaries for ED 4-hour rate, ICU occupancy, elective waits, respiratory indicators, length of stay, and health spending. Time filters join the fact rows to date_dim by date_id; geographic filters match country_id and system_id.</p><h3>Workforce</h3><p><code>annual_metric_mean = Σ(metricᵢ) / n</code></p><p>Workforce measures are reported as system-year survey summaries, not quarter-over-quarter changes. The supplied data contains {performanceRows.length.toLocaleString()} performance and {workforceRows.length.toLocaleString()} workforce rows in the current filter. Year, quarter, and phase selections apply to all operational pages; annual survey rows are associated with their date_id.</p><h3>Correlation</h3><p>Pearson correlation is covariance divided by the product of standard deviations. Spearman correlation applies Pearson to average ranks. The available operational pairs include waits vs length of stay/spending, ED rate vs ICU occupancy, and vacancy vs burnout. Repeated systems may contribute multiple observations; correlation is descriptive and does not imply causation.</p><p>File provenance, source definitions, representativeness, and the synthetic/real-world status are not independently verified. These outputs are not forecasts or clinical recommendations.</p></>}
      {selected==='Hospital-density methodology'&&<><p className="report-sub">Descriptive reference comparison for the selected systems.</p><h3>Formula 1 · Hospital density</h3><p><code>hospital_density_per_100k = hospitals_count / population_thousands × 100</code></p><p>Population is stored in thousands, so the factor of 100 converts the ratio to hospitals per 100,000 residents. Rows with missing, non-finite, or non-positive population are excluded.</p><h3>Formula 2 · Country-relative index</h3><p><code>reference_index = system_density / median(country_system_densities) × 100</code></p><p>The median is computed from valid health-system rows within each country. An index of 100 equals that country's median. Below/above-median labels are descriptive comparison signals, not ratings, targets, service-need estimates, or recommendations about clinical care.</p><h3>Selected reference rows</h3><p>{status?.connected?`${referencePoints.length} valid systems are included in this filtered export.`:'Unavailable; reference rows could not be verified.'}</p></>}
      {selected==='Correlation methodology'&&<><p className="report-sub">Correlation Analysis uses matched observations from the supplied fact files and active filters.</p><h3>Pearson correlation</h3><p><code>r = Σ((xᵢ − x̄)(yᵢ − ȳ)) / √(Σ(xᵢ − x̄)² × Σ(yᵢ − ȳ)²)</code></p><p>Pairs include elective waiting time vs length of stay or spending, ED 4-hour rate vs ICU occupancy, and workforce vacancy vs burnout.</p><h3>Spearman rank correlation</h3><p>Assign average ranks for tied x and y values, then compute Pearson correlation on those ranks. At least two valid rows with non-zero variance are required; otherwise the coefficient is undefined.</p><h3>Interpretation limits</h3><p>System-quarter/year rows repeat the same systems over time, so observations are not independent. Correlations are unadjusted descriptive associations and do not establish cause and effect or prove that staffing causes outcomes.</p></>}
      {selected==='Unmeasured domains'&&<><p className="report-sub">The supplied performance and workforce CSVs cover several operational and disease indicators. They do not measure the following areas.</p><div className="unmeasured-grid"><div><strong>Supply and procurement</strong><span>Needs orders, deliveries, inventory, shortages, unit costs, and supplier/product identifiers.</span></div><div><strong>Waste and environment</strong><span>Needs measured waste, energy, water, and emissions by source, period, and organizational boundary.</span></div><div><strong>Workforce absence</strong><span>Needs defined absence records, period, role, denominator, and system mapping.</span></div><div><strong>Real-world validation</strong><span>Needs source lineage, data dictionary, quality checks, and confirmation of whether supplied records are synthetic.</span></div></div><p className="caution">These are data requirements, not measured findings. No supply, waste, environmental, or health-impact claims are inferred.</p></>}
    </div></section></div>
  </>
}

function DataExplorerPage({compact}:{compact:boolean}) {
  const [query,setQuery]=useState('')
  const [dataset,setDataset]=useState<DatasetName>('health_system')
  const [preview,setPreview]=useState<DatasetPreview>({rows:[],count:null})
  const [loadedDataset,setLoadedDataset]=useState<DatasetName|null>(null)
  const [datasets,setDatasets]=useState<Record<DatasetName,DatasetPreview>>({} as Record<DatasetName,DatasetPreview>)
  const loading=loadedDataset!==dataset
  const tables: {name:DatasetName; label:string}[]=[
    {name:'country',label:'country'},
    {name:'health_system',label:'health_system'},
    {name:'date_dim',label:'date_dim'},
    {name:'health_performance',label:'health_performance'},
    {name:'workforce',label:'workforce'},
    {name:'performance_enriched',label:'performance_enriched'},
    {name:'workforce_enriched',label:'workforce_enriched'},
    {name:'analysis_notes',label:'analysis_notes'},
  ]
  useEffect(()=>{
    let active=true
    loadDatasetPreview(dataset).then(result=>{
      if(!active)return
      setPreview(result)
      setDatasets(previous=>({...previous,[dataset]:result}))
      setLoadedDataset(dataset)
    }).catch(error=>{
      if(!active)return
      setPreview({rows:[],count:null,error:error instanceof Error?error.message:'Unable to load table preview'})
      setLoadedDataset(dataset)
    })
    return ()=>{active=false}
  },[dataset])
  const filteredRows=preview.rows.filter(row=>JSON.stringify(row).toLowerCase().includes(query.toLowerCase()))
  const columns=preview.rows.length?Object.keys(preview.rows[0]):[]
  return <>
    <PageHead title="Data Explorer" subtitle="Supabase reference previews and bundled CSV fact files"/>
    <div className="explorer-layout"><aside className="panel dataset-list"><h3>Available datasets</h3>{tables.map(({name,label})=><button className={dataset===name?'selected':''} key={name} onClick={()=>{setDataset(name);setQuery('')}}><Database size={15}/><span>{label}<small>{datasets[name]===undefined?'Select to load':datasets[name].error?'Load error':datasets[name].count===null?'Count unavailable':`${datasets[name].count.toLocaleString()} rows · ${datasets[name].source??'source not identified'}`}</small></span></button>)}</aside><section className={`panel data-table-panel ${compact?'compact-table':''}`}><div className="table-toolbar"><div className="search-box"><Search size={16}/><input placeholder={`Search ${dataset}`} aria-label={`Search ${dataset}`} value={query} onChange={e=>setQuery(e.target.value)}/></div><button className="secondary-button" disabled={!filteredRows.length} onClick={()=>downloadCsv(`nexusflow-${dataset}.csv`,columns,filteredRows)}><Download size={15}/> Export CSV</button></div>{loading?<div className="empty-chart">Loading {dataset}…</div>:preview.error?<div className="empty-chart error-state"><AlertTriangle size={20}/><strong>Table preview unavailable</strong><span>{preview.error}</span></div>:filteredRows.length?<div className="table-wrap"><table><thead><tr>{columns.map(column=><th key={column}>{column.replaceAll('_',' ')}</th>)}</tr></thead><tbody>{filteredRows.map((row,index)=><tr key={String(row.id??row.system_id??row.country_id??row.date_id??index)}>{columns.map(column=><td key={column}>{row[column]===null?'—':String(row[column])}</td>)}</tr>)}</tbody></table></div>:<div className="empty-chart"><Database size={22}/><strong>{preview.count===0?'Table is accessible but has no records':'No matching records'}</strong><span>{preview.count===0?'This accessible table currently contains zero rows.':'Change your search to see matching rows.'}</span></div>}<div className="table-footer"><span>{loading?'Checking data source…':preview.error?'Data source access error':`${filteredRows.length} preview rows${preview.count===null?'':` of ${preview.count.toLocaleString()} total`}`}</span><span>{preview.source??'Read-only'} · first 100 rows</span></div></section></div>
  </>
}

function DataStatusPage({status}:{status:DatabaseStatus|null}) {
  const datasetCoverage=datasetTableNames.map(name=>({name,coverage:status?.datasets?.[name]}))
  return <>
    <PageHead title="Data Status" subtitle="Application source and retrieval information"/>
    <div className="status-grid"><section className="status-card"><div className={`status-icon ${status?.connected ? '' : 'warning'}`}><Activity size={20}/></div><div><span>Reference database connection</span><strong>{status?.connected ? 'Supabase connected' : 'Supabase unavailable'}</strong><p>{status?.connected ? 'Country and health-system reference counts were verified.' : status?.error ?? 'Retrieving database status...'}</p></div></section><section className="status-card"><div className="status-icon"><Database size={20}/></div><div><span>Operational fact coverage</span><strong>{status?.performanceAccessible&&status.workforceAccessible?`${status.performanceRows+status.workforceRows} CSV rows`:'CSV files not loaded'}</strong><p>Fact rows come from the supplied, bundled CSV files; Supabase reference counts are separate.</p></div></section><section className="status-card"><div className="status-icon"><CheckCircle2 size={20}/></div><div><span>Application version</span><strong>v1.0.0 · Frontend MVP</strong><p>{status ? `Last check: ${new Date(status.checkedAt).toLocaleString()}` : 'Checking status...'}</p></div></section></div>
    <section className="panel datasets-status"><PanelHead title="Dataset availability" subtitle="Reference counts from Supabase; operational CSV counts are shown separately from Supabase fact-table counts"/><div className="status-table">{datasetCoverage.map(({name,coverage})=><div key={name}><span>{name}</span><strong>{coverage?.accessible?`${coverage.rows?.toLocaleString()} rows · ${coverage.source??'Supabase'}${coverage.source==='Provided CSV'?` · Supabase table: ${coverage.supabaseRows===null||coverage.supabaseRows===undefined?'unverified':`${coverage.supabaseRows} rows`}`:''}`:'Unavailable; count unverified'}</strong><b>{coverage?.accessible?(coverage.source==='Provided CSV'?'CSV loaded':coverage.rows===0?'Accessible, empty':'Accessible'):'Unavailable'}</b></div>)}</div></section>
  </>
}

function SettingsPage({compactTables,onCompactTables}:{compactTables:boolean,onCompactTables:(value:boolean)=>void}) {
  return <>
    <PageHead title="Settings" subtitle="Configure the workspace for your analysis"/>
    <div className="settings-layout"><section className="panel settings-panel"><h3>Workspace preferences</h3><SettingToggle title="Compact table density" description="Reduce table row height in the Data Explorer" value={compactTables} onChange={onCompactTables}/><div className="setting-select"><div><strong>Operational time filters</strong><p>Year, quarter, and pandemic phase filters apply to the bundled dated CSV observations.</p></div><span>Enabled</span></div></section><section className="panel settings-about"><Logo/><h3>About NexusFlow</h3><p>NexusFlow presents Supabase reference data and descriptive indicators from supplied operational CSVs. The CSV source provenance is not independently verified; scenario controls are hypothetical only.</p><dl><div><dt>Team</dt><dd>Matched 268</dd></div><div><dt>Competition</dt><dd>10Alytics 2026</dd></div><div><dt>Version</dt><dd>1.0.0</dd></div></dl></section></div>
  </>
}

function SettingToggle({title,description,value,onChange}:{title:string,description:string,value:boolean,onChange:(v:boolean)=>void}){return <div className="setting-toggle"><div><strong>{title}</strong><p>{description}</p></div><button className={value?'toggle active':'toggle'} aria-label={title} aria-pressed={value} onClick={()=>onChange(!value)}><span/></button></div>}

function Dialog({title,children,onClose}:{title:string,children:React.ReactNode,onClose:()=>void}) {
  return <div className="dialog-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose()}}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="dialog-header"><h2 id="dialog-title">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={18}/></button></div><div className="dialog-content">{children}</div></section></div>
}

function downloadCsv(filename:string,columns:string[],rows:Record<string,unknown>[]) {
  const escape=(v:unknown)=>`"${String(v).replace(/"/g,'""')}"`
  const csv=[columns.map(escape).join(','),...rows.map(r=>columns.map(c=>escape(r[c])).join(','))].join('\n')
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url)
}

export default App
