import { useEffect, useMemo, useState } from 'react'
import {
  Activity, AlertTriangle, BarChart3, Bell, ChevronDown, ClipboardCheck,
  Database, Download, FileText, Gauge, HeartPulse, LayoutDashboard, Menu,
  MessageCircle, Network, Search, Settings, ShieldCheck, SlidersHorizontal, Users,
  X, CheckCircle2, ArrowUpRight, ArrowDownRight, Printer
} from 'lucide-react'
import {
  Area, AreaChart, Bar, BarChart, CartesianGrid, Legend, Line, LineChart,
  ResponsiveContainer, Tooltip, XAxis, YAxis
} from 'recharts'
import './App.css'
import { loadCountries, loadDatabaseStatus, loadDatasetPreview, loadHealthSystems, type CountryRow, type DatabaseStatus, type DatasetName, type DatasetPreview, type HealthSystemRow } from './services/dataService'

type Page = 'Executive Overview' | 'Pressure & Bottlenecks' | 'Workforce & Resilience' |
  'Correlation Analysis' | 'Intervention Lab' | 'Recommendations' | 'Reports & Analytics' |
  'Data Explorer' | 'Data Status' | 'Settings'

type ChatMessage = { question: string; answer: string }

type AssistantContext = {
  status: DatabaseStatus | null
  countries: CountryRow[]
  country: string
  systems: HealthSystemRow[]
  region: string
  year: string
  period: string
  trend: typeof trendData
}

type AssistantReply = {
  answer: string
  page?: Page
  country?: string
  year?: string
  period?: string
}

const trendData = [
  { period: 'Q1 2023', ed: 82, icu: 78, wait: 18, vacancy: 11.8, burnout: 26 },
  { period: 'Q2 2023', ed: 84, icu: 81, wait: 20, vacancy: 12.1, burnout: 28 },
  { period: 'Q3 2023', ed: 81, icu: 83, wait: 22, vacancy: 12.6, burnout: 30 },
  { period: 'Q4 2023', ed: 86, icu: 79, wait: 19, vacancy: 12.0, burnout: 29 },
  { period: 'Q1 2024', ed: 88, icu: 84, wait: 17, vacancy: 11.4, burnout: 27 },
  { period: 'Q2 2024', ed: 89, icu: 82, wait: 16, vacancy: 10.8, burnout: 25 },
  { period: 'Q3 2024', ed: 87, icu: 86, wait: 15, vacancy: 10.2, burnout: 24 },
  { period: 'Q4 2024', ed: 91, icu: 84, wait: 14, vacancy: 9.8, burnout: 23 },
]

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

function answerDecisionSupport(question: string, context: AssistantContext): AssistantReply {
  const prompt = question.trim().toLowerCase()
  const status = context.status
  const performance = status
    ? status.performanceAccessible
      ? `${status.performanceRows} performance records`
      : 'performance records are not accessible through the public Data API'
    : 'performance data is still loading'
  const workforce = status
    ? status.workforceAccessible
      ? `${status.workforceRows} workforce records`
      : 'workforce records are not accessible through the public Data API'
    : 'workforce data is still loading'

  if (!prompt) {
    return { answer: 'Type a question first. Try “what data is available?”, “show workforce”, or “what does the current trend mean?”' }
  }

  const countriesRequest = context.countries.find(item => prompt.includes(item.country_name.toLowerCase()))
  const wantsCountryFilter = /\b(show|filter|switch|set|select|focus|use)\b/.test(prompt)
  let selectedCountry: string | undefined
  let selectedYear: string | undefined
  let selectedPeriod: string | undefined

  if (countriesRequest && wantsCountryFilter) selectedCountry = countriesRequest.country_name

  const requestedYear = prompt.match(/\b20\d{2}\b/)?.[0]
  const requestedPeriod = prompt.match(/\bq[1-4]\b/i)?.[0].toUpperCase()
  if (requestedYear && /\b(show|filter|switch|set|select|trend|period|year)\b/.test(prompt)) {
    selectedYear = requestedYear
  }
  if (requestedPeriod && /\b(show|filter|switch|set|select|trend|period|quarter)\b/.test(prompt)) {
    selectedPeriod = requestedPeriod
  }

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
    const filterChange = selectedCountry || selectedYear || selectedPeriod
    const filterText = filterChange
      ? ` I also applied ${[
        selectedCountry && `country: ${selectedCountry}`,
        selectedYear && `year: ${selectedYear}`,
        selectedPeriod && `period: ${selectedPeriod}`,
      ].filter(Boolean).join(', ')}.`
      : ''
    const limitation = destination === 'Workforce & Resilience'
      ? ` The connected table currently has ${workforce}.`
      : destination === 'Pressure & Bottlenecks'
        ? ` The connected table currently has ${performance}.`
        : destination === 'Correlation Analysis'
          ? ' A correlation cannot be calculated until matched live performance and workforce observations are available.'
          : destination === 'Intervention Lab'
            ? ' The scenario tool uses illustrative assumptions; it is not a forecast.'
            : ''
    return {
      answer: `Opening ${destination}.${filterText}${limitation}`,
      page: destination,
      country: selectedCountry,
      year: selectedYear,
      period: selectedPeriod,
    }
  }

  if (selectedCountry || selectedYear || selectedPeriod) {
    const applied = [
      selectedCountry && `country ${selectedCountry}`,
      selectedYear && `year ${selectedYear}`,
      selectedPeriod && `period ${selectedPeriod}`,
    ].filter(Boolean).join(', ')
    return {
      answer: `Updated the dashboard filter for ${applied}. Reference data will reflect the country selection. Trend and KPI values remain illustrative demo data, not live operational observations.`,
      page: 'Executive Overview',
      country: selectedCountry,
      year: selectedYear,
      period: selectedPeriod,
    }
  }

  if (/help|what can you do|how do i|examples/.test(prompt)) {
    return { answer: 'I can explain connected data coverage, describe the selected demo trend, identify evidence limitations, and open dashboard tools. Try “what data is available?”, “list countries”, “show workforce”, “open data explorer”, or “filter to Japan for Q2 2024”.' }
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
    return {
      answer: `${status.connected ? 'Supabase is connected.' : 'Supabase is not connected; the app is using demo fallback data.'} The reference tables contain ${status.countries} countries and ${status.healthSystems} health systems. The operational tables have ${performance} and ${workforce}. KPI and trend charts are illustrative; live operational conclusions are not available without those observations.`,
      page: /status|connection|database/.test(prompt) ? 'Data Status' : undefined,
    }
  }

  if (/workforce|staff|burnout|vacanc/.test(prompt)) {
    const latest = context.trend[context.trend.length - 1]
    return {
      answer: `The connected workforce table has ${workforce}. ${status?.workforceAccessible && status.workforceRows > 0
        ? 'Open Data Explorer to inspect the available records before drawing conclusions.'
        : `There is not enough live evidence to report workforce outcomes or make recommendations.${latest ? ` For context only, the latest illustrative demo point (${latest.period}) shows ${latest.vacancy}% vacancy and a burnout index of ${latest.burnout}; these are not observed workforce records.` : ''}`}`,
    }
  }

  if (/health system|region|hospital/.test(prompt)) {
    const systems = context.region === 'All regions'
      ? context.systems
      : context.systems.filter(item => item.system_name === context.region)
    const examples = systems.slice(0, 5).map(item => item.system_name).join(', ')
    return {
      answer: `For ${context.country}, the selected reference data includes ${systems.length} ${context.region === 'All regions' ? 'health systems' : 'matching health system'}.${examples ? ` Examples: ${examples}${systems.length > 5 ? ', and more' : ''}.` : ''} This is reference data only; operational performance and workforce observations are separate.`,
    }
  }

  if (/correlation|correlat|relationship between/.test(prompt)) {
    return {
      answer: `Correlation analysis needs matched performance and workforce observations. The current tables have ${performance} and ${workforce}, so there is no verified coefficient to calculate.`,
    }
  }

  if (/recommend|what should|next step|action plan/.test(prompt)) {
    return {
      answer: `There are no live performance or workforce observations to support an operational recommendation. The defensible next step is to populate and verify those tables; the ${status?.countries ?? '—'} countries and ${status?.healthSystems ?? '—'} health systems are reference data only.`,
      page: 'Recommendations',
    }
  }

  if (/scenario|intervention|simulate|forecast|predict/.test(prompt)) {
    return {
      answer: 'The Intervention Lab compares scenarios using explicit illustrative assumptions. It does not predict real outcomes or replace validated forecasting. I can open it for you.',
      page: 'Intervention Lab',
    }
  }

  if (/pressure|bottleneck|performance|occupancy|wait time|waiting|ed\b|icu\b/.test(prompt)) {
    const latest = context.trend[context.trend.length - 1]
    const demoValues = latest
      ? ` The latest illustrative point (${latest.period}) is ED ${latest.ed}%, ICU occupancy ${latest.icu}%, and waiting ${latest.wait} days. These are demo values, not live measurements.`
      : ' There are no illustrative observations for the selected period.'
    return {
      answer: `The health-performance table has ${performance}. ${status?.performanceAccessible && status.performanceRows > 0
        ? 'Review the live records before interpreting operational pressure.'
        : 'There are no live observations to establish ED performance, occupancy, or waiting times.'}${demoValues}`,
    }
  }

  if (/trend|metric|dashboard|overview|current period|quarter|year/.test(prompt)) {
    const latest = context.trend[context.trend.length - 1]
    return {
      answer: latest
        ? `You’re viewing ${context.country}, ${context.region}, ${context.year} ${context.period}. The latest visible point is ${latest.period}: ED ${latest.ed}%, ICU occupancy ${latest.icu}%, waiting ${latest.wait} days, vacancy ${latest.vacancy}%, and burnout index ${latest.burnout}. These are illustrative demo values, not live health-system measurements.`
        : `You’re viewing ${context.country}, ${context.region}, ${context.year} ${context.period}. There are no illustrative points for this selection. The operational tables currently have ${performance} and ${workforce}.`,
    }
  }

  return { answer: 'I can help with reference-data coverage, countries and health systems, workforce or performance data readiness, demo trends, recommendations, correlations, scenarios, and dashboard navigation. Ask a specific question or type “help” for examples.' }
}

function Logo({ compact = false }: { compact?: boolean }) {
  return <div className="logo"><div className="logo-mark"><HeartPulse size={18} /></div>{!compact && <span>NEXUSFLOW</span>}</div>
}

function App() {
  const [showApp, setShowApp] = useState(true)
  const [page, setPage] = useState<Page>('Executive Overview')
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [sidebarSearch, setSidebarSearch] = useState('')
  const [country, setCountry] = useState('United Kingdom')
  const [region, setRegion] = useState('All regions')
  const [year, setYear] = useState('2024')
  const [period, setPeriod] = useState('All quarters')
  const [demoMode, setDemoMode] = useState(true)
  const [compactTables, setCompactTables] = useState(false)
  const [countries, setCountries] = useState<CountryRow[]>([])
  const [healthSystems, setHealthSystems] = useState<HealthSystemRow[]>([])
  const [databaseStatus, setDatabaseStatus] = useState<DatabaseStatus | null>(null)
  const [systemError, setSystemError] = useState('')
  const [globalSearch, setGlobalSearch] = useState('')
  const [showNotifications, setShowNotifications] = useState(false)
  const [assistantOpen, setAssistantOpen] = useState(false)
  const [dashboardEditing, setDashboardEditing] = useState(false)
  const [visibleTrendKeys, setVisibleTrendKeys] = useState(['ed', 'icu'])
  const [question, setQuestion] = useState('')
  const [chatMessages, setChatMessages] = useState<ChatMessage[]>([])

  const selectedCountry = countries.find(item => item.country_name === country)
  const visibleTrend = useMemo(() => demoMode ? trendData.filter(item => {
    const [quarter, itemYear] = item.period.split(' ')
    return itemYear === year && (period === 'All quarters' || period === quarter)
  }) : [], [year, period, demoMode])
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
      setCountry(countryRequest.country_name)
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
      year,
      period,
      trend: visibleTrend,
    })
    if (reply.country) {
      setCountry(reply.country)
      setRegion('All regions')
    }
    if (reply.year) setYear(reply.year)
    if (reply.period) setPeriod(reply.period)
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
      connected: false, source: 'Demo', countries: 0, healthSystems: 0,
      performanceRows: 0, workforceRows: 0, performanceAccessible: false,
      workforceAccessible: false, checkedAt: new Date().toISOString(),
      error: error instanceof Error ? error.message : 'Unable to load database status',
    }))
    loadCountries().then(rows => {
      setCountries(rows)
      setCountry(current => rows.length && !rows.some(item => item.country_name === current) ? rows[0].country_name : current)
    }).catch(error => setSystemError(error instanceof Error ? error.message : 'Could not load country list'))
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

  if (!showApp) return <Landing onLaunch={() => setShowApp(true)} />

  return (
    <div className="app-shell">
      <aside className={`sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-head">
          <div className="brand-light"><div className="brand-mark">+</div><div><strong>NorthStar</strong><span>HEALTH</span></div></div>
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
              <Filter label="Country" value={country} options={countries.length ? ['All countries', ...countries.map(item => item.country_name)] : ['United Kingdom']} onChange={value=>{setCountry(value);setRegion('All regions')}}/>
              <Filter label="Health system" value={region} options={['All regions', ...healthSystems.map(item => item.system_name)]} onChange={setRegion}/>
              <Filter label="Year" value={year} options={['2024','2023','2022','2021','2020','2019','2018']} onChange={setYear}/>
              <Filter label="Period" value={period} options={['All quarters','Q1','Q2','Q3','Q4']} onChange={setPeriod}/>
            </div>
          )}

          {systemError && <div className="inline-error" role="status">{systemError}</div>}
          {page === 'Executive Overview' && <ExecutiveOverview trend={visibleTrend} demoMode={demoMode} systems={healthSystems} selectedRegion={region} year={year} period={period} editing={dashboardEditing} onEdit={()=>setDashboardEditing(!dashboardEditing)} visibleTrendKeys={visibleTrendKeys} onTrendKeys={setVisibleTrendKeys} onNavigate={setPage} status={databaseStatus} question={question} messages={chatMessages} setQuestion={setQuestion} onAsk={askDecisionSupport} />}
          {page === 'Pressure & Bottlenecks' && <PressurePage trend={visibleTrend} />}
          {page === 'Workforce & Resilience' && <WorkforcePage trend={visibleTrend} />}
          {page === 'Correlation Analysis' && <CorrelationPage status={databaseStatus}/>}
          {page === 'Intervention Lab' && <ScenarioPage />}
          {page === 'Recommendations' && <RecommendationsPage status={databaseStatus} onNavigate={setPage}/>}
          {page === 'Reports & Analytics' && <ReportsPage status={databaseStatus} year={year} period={period} />}
          {page === 'Data Explorer' && <DataExplorerPage compact={compactTables}/>}
          {page === 'Data Status' && <DataStatusPage status={databaseStatus}/>}
          {page === 'Settings' && <SettingsPage demoMode={demoMode} onDemoMode={setDemoMode} compactTables={compactTables} onCompactTables={setCompactTables} period={period} onPeriod={setPeriod}/>}
        </div>
      </main>
      {page !== 'Executive Overview' && (
        <div className="assistant-widget">
          {assistantOpen && <section className="assistant-panel" aria-label="AI Decision Support chat">
            <header><div><MessageCircle size={16}/><strong>AI Decision Support</strong></div><button className="icon-button" aria-label="Close assistant" onClick={()=>setAssistantOpen(false)}><X size={16}/></button></header>
            <p className="assistant-note">Grounded in connected reference data and labeled demo metrics. Not clinical advice.</p>
            <div className="assistant-messages" aria-live="polite">
              {chatMessages.length ? chatMessages.map((message, index)=><div className="ai-chat-turn" key={`${index}-${message.question}`}><p className="ai-chat-question">{message.question}</p><p className="ai-chat-answer">{message.answer}</p></div>) : <p className="assistant-welcome">Ask about data coverage, trends, recommendations, or ask me to open a dashboard tool.</p>}
            </div>
            <div className="assistant-input"><form onSubmit={event=>{event.preventDefault();askDecisionSupport()}}><input placeholder="Ask a question..." aria-label="Ask a question" value={question} onChange={event=>setQuestion(event.target.value)}/><button aria-label="Ask decision support"><ArrowUpRight size={14}/></button></form></div>
          </section>}
          <button className="assistant-launcher" aria-expanded={assistantOpen} onClick={()=>setAssistantOpen(open=>!open)}><MessageCircle size={16}/><span>{assistantOpen ? 'Close assistant' : 'AI help'}</span></button>
        </div>
      )}
      {showNotifications && <Dialog title="Operational notifications" onClose={()=>setShowNotifications(false)}><p>Live performance and workforce tables are currently unavailable through the public Data API. Dashboard KPI tiles use clearly marked illustrative data; use Data Status to see the connection details.</p><button className="secondary-button" onClick={()=>{setPage('Data Status');setShowNotifications(false)}}>Open data status</button></Dialog>}
    </div>
  )
}

function Landing({ onLaunch }: { onLaunch: () => void }) {
  return (
    <div className="landing">
      <header className="landing-nav">
        <Logo/>
        <nav><a href="#overview">Overview</a><a href="#capabilities">Capabilities</a><a href="#how">How it works</a><a href="#about">About</a></nav>
        <button className="primary-button" onClick={onLaunch}>Launch dashboard</button>
      </header>
      <main>
        <section className="hero-section" id="overview">
          <div className="hero-copy">
            <div className="eyebrow"><span />Healthcare operational intelligence</div>
            <h1>Transforming healthcare data into <em>better decisions.</em></h1>
            <p>NexusFlow identifies operational pressure, diagnoses bottlenecks and helps healthcare teams compare practical interventions before resources are allocated.</p>
            <div className="hero-actions"><button className="primary-button" onClick={onLaunch}>Explore platform <ArrowUpRight size={16}/></button><a className="text-button" href="#how">Discover how it works</a></div>
            <div className="trust-row"><span><CheckCircle2 size={15}/> Demo-ready</span><span><CheckCircle2 size={15}/> Explainable analysis</span><span><CheckCircle2 size={15}/> Scenario-based</span></div>
          </div>
          <div className="hero-visual">
            <div className="visual-head"><div><span>Operational overview</span><strong>Northcare Health System</strong></div><div className="status-pill">Live demo</div></div>
            <div className="mini-kpis"><div><span>ED compliance</span><strong>91%</strong><small><ArrowUpRight size={12}/> 4.2%</small></div><div><span>ICU occupancy</span><strong>84%</strong><small className="amber">Monitor</small></div></div>
            <div className="visual-chart"><ResponsiveContainer width="100%" height="100%"><AreaChart data={trendData}><defs><linearGradient id="greenArea" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#278451" stopOpacity={0.25}/><stop offset="95%" stopColor="#278451" stopOpacity={0}/></linearGradient></defs><CartesianGrid stroke="#DFE7E1" vertical={false}/><XAxis dataKey="period" tick={{fontSize:10}} axisLine={false} tickLine={false}/><YAxis hide/><Tooltip/><Area type="monotone" dataKey="ed" stroke="#278451" strokeWidth={2.5} fill="url(#greenArea)"/></AreaChart></ResponsiveContainer></div>
            <div className="pressure-note"><AlertTriangle size={16}/><div><strong>Pressure detected</strong><span>East Region · ICU occupancy above 90%</span></div></div>
          </div>
        </section>

        <section className="workflow-strip" id="how">
          {['Detect','Diagnose','Simulate','Optimize','Recommend','Measure'].map((step,i)=><div key={step}><span>{i+1}</span><strong>{step}</strong></div>)}
        </section>

        <section className="landing-section" id="capabilities">
          <div className="section-heading"><div><span>Platform capabilities</span><h2>From operational signals to defensible action</h2></div><p>One connected workspace for understanding, testing and communicating healthcare decisions.</p></div>
          <div className="capability-grid">
            {[
              [Gauge,'Operational intelligence','Surface pressure and performance changes across regions.'],
              [AlertTriangle,'Bottleneck detection','Identify where constraints emerge and which indicators relate.'],
              [Users,'Workforce resilience','Understand vacancy and burnout alongside service performance.'],
              [SlidersHorizontal,'Scenario simulation','Compare practical interventions using transparent assumptions.'],
              [ClipboardCheck,'Explainable recommendations','Move from evidence to prioritised, actionable guidance.'],
              [BarChart3,'Decision reporting','Create management-ready summaries and downloadable exports.'],
            ].map(([Icon,title,text]: any)=><article key={title}><div className="capability-icon"><Icon size={21}/></div><h3>{title}</h3><p>{text}</p></article>)}
          </div>
        </section>

        <section className="landing-section solution" id="about">
          <div className="solution-copy"><span>Built for healthcare decision-makers</span><h2>Make resource allocation decisions with context, not guesswork.</h2><p>NexusFlow combines performance, workforce and regional data to support evidence-led planning across hospitals and health systems.</p><button className="primary-button" onClick={onLaunch}>Open demo workspace <ArrowUpRight size={16}/></button></div>
          <div className="sdg-grid"><div><strong>SDG 3</strong><span>Good Health & Well-being</span></div><div><strong>SDG 9</strong><span>Industry, Innovation & Infrastructure</span></div><div><strong>SDG 12</strong><span>Responsible Consumption & Production</span></div></div>
        </section>
      </main>
      <footer><Logo/><div><strong>Team Matched 268</strong><span>10Alytics Global Hackathon 2026</span></div><span>Demonstration platform</span></footer>
    </div>
  )
}

function Filter({label,value,options,onChange}:{label:string,value:string,options:string[],onChange:(v:string)=>void}) {
  return <label className="filter"><span>{label}</span><select value={value} onChange={e=>onChange(e.target.value)}>{options.map(o=><option key={o}>{o}</option>)}</select><ChevronDown size={14}/></label>
}

function PageHead({title,subtitle,action}:{title:string,subtitle:string,action?:React.ReactNode}) {
  return <div className="page-head"><div><h1>{title}</h1><p>{subtitle}</p></div>{action}</div>
}

function KpiCard({title,value,unit,change,detail,icon:Icon,warn=false}:{title:string,value:string,unit:string,change:string,detail:string,icon:typeof Activity,warn?:boolean}) {
  return <article className="kpi-card"><div className="kpi-top"><span>{title}</span><div className="kpi-icon"><Icon size={17}/></div></div><div className="kpi-value">{value}<small>{unit}</small></div><div className="kpi-meta"><span className={warn?'down-change':'up-change'}>{warn?<ArrowDownRight size={13}/>:<ArrowUpRight size={13}/>} {change}</span><span>vs previous quarter</span></div><p>{detail}</p></article>
}

type ExecutiveOverviewProps = {
  trend: typeof trendData
  systems: HealthSystemRow[]
  selectedRegion: string
  year: string
  period: string
  editing: boolean
  onEdit: () => void
  visibleTrendKeys: string[]
  onTrendKeys: (keys: string[]) => void
  onNavigate: (page: Page) => void
  status: DatabaseStatus | null
  question: string
  messages: ChatMessage[]
  setQuestion: (value: string) => void
  onAsk: () => void
}

function ExecutiveOverview({trend,demoMode,systems,selectedRegion,year,period,editing,onEdit,visibleTrendKeys,onTrendKeys,onNavigate,status,question,messages,setQuestion,onAsk}:ExecutiveOverviewProps & {demoMode:boolean}) {
  const displayedSystems = systems.filter(item => selectedRegion === 'All regions' || item.system_name === selectedRegion).slice(0, 5)
  const setTrendVisible = (key: string) => onTrendKeys(visibleTrendKeys.includes(key) ? visibleTrendKeys.filter(item => item !== key) : [...visibleTrendKeys, key])
  return <>
    <div className="operations-head">
      <div><h1>Operations Overview</h1><p>Start with data coverage, then use the analysis tools to investigate and compare options.</p></div>
      <div className="operations-actions"><span className="demo-label">Illustrative metrics · not live clinical data</span><button className="secondary-button" onClick={onEdit}>{editing?'Done editing':'Edit dashboard'}</button><button className="icon-button" aria-label="Print dashboard" onClick={()=>window.print()}><Download size={16}/></button></div>
    </div>
    <div className="judge-guide"><strong>How to use this dashboard</strong><span>1. Confirm data coverage</span><span>2. Explore pressure & relationships</span><span>3. Simulate an intervention</span><span>4. Review evidence-based guidance</span></div>
    {editing && <div className="dashboard-editor"><strong>Chart indicators</strong>{[['ed','ED performance'],['icu','ICU occupancy'],['wait','Elective waiting'],['vacancy','Workforce vacancy'],['burnout','Burnout']].map(([key,label])=><label key={key}><input type="checkbox" checked={visibleTrendKeys.includes(key)} onChange={()=>setTrendVisible(key)}/>{label}</label>)}</div>}
    <div className="executive-layout">
      <div className="operations-content">
        {demoMode?<div className="quick-kpis">
          <KpiCard title="ED performance" value="91" unit="%" change="Illustrative" detail="Demo scenario only" icon={HeartPulse}/>
          <KpiCard title="ICU occupancy" value="84" unit="%" change="Illustrative" detail="Demo scenario only" icon={Activity} warn/>
          <KpiCard title="Elective waiting" value="14" unit="days" change="Illustrative" detail="Demo scenario only" icon={Users}/>
          <KpiCard title="Workforce vacancy" value="9.8" unit="%" change="Illustrative" detail="Demo scenario only" icon={Gauge} warn/>
        </div>:<div className="empty-chart">Illustrative metrics are hidden. The live operational tables currently contain no available observations.</div>}
        <div className="operations-grid">
          <section className="panel chart-panel operations-chart">
            <PanelHead title="Operating indicators over time" subtitle={`${year} · ${period} · illustrative demo values`}/>
            {trend.length ? <div className="chart-box"><ResponsiveContainer width="100%" height="100%"><LineChart data={trend}><CartesianGrid stroke="#DFE7E1" vertical={false}/><XAxis dataKey="period" axisLine={false} tickLine={false}/><YAxis axisLine={false} tickLine={false}/><Tooltip/><Legend/>{visibleTrendKeys.includes('ed')&&<Line type="monotone" dataKey="ed" name="ED performance %" stroke="#278451" strokeWidth={2.5}/ >}{visibleTrendKeys.includes('icu')&&<Line type="monotone" dataKey="icu" name="ICU occupancy %" stroke="#A9C9B4" strokeWidth={2}/ >}{visibleTrendKeys.includes('wait')&&<Line type="monotone" dataKey="wait" name="Wait indicator" stroke="#68766E" strokeWidth={2}/ >}{visibleTrendKeys.includes('vacancy')&&<Line type="monotone" dataKey="vacancy" name="Vacancy %" stroke="#174B35" strokeWidth={2}/ >}{visibleTrendKeys.includes('burnout')&&<Line type="monotone" dataKey="burnout" name="Burnout index" stroke="#9D8874" strokeWidth={2}/ >}</LineChart></ResponsiveContainer></div> : <div className="empty-chart">No illustrative observations for {year} {period}. Choose 2023 or 2024, or select all quarters.</div>}
          </section>
          <section className="panel evidence-panel">
            <PanelHead title="What is verified" subtitle="Live project data coverage"/>
            <div className="evidence-list"><div><Database size={15}/><span>Countries</span><strong>{status?.countries ?? '—'}</strong></div><div><Users size={15}/><span>Health systems</span><strong>{status?.healthSystems ?? '—'}</strong></div><div><Activity size={15}/><span>Performance records</span><strong>{status?.performanceAccessible ? status.performanceRows : 'Unavailable'}</strong></div><div><HeartPulse size={15}/><span>Workforce records</span><strong>{status?.workforceAccessible ? status.workforceRows : 'Unavailable'}</strong></div></div>
          </section>
        </div>
        <p className="demo-disclaimer">{demoMode?'Demo trend and KPI values are identical across countries and health systems; the country/system filters apply only to the verified reference-data table. No live performance or workforce observations are available.':'Illustrative demo metrics are disabled. The live performance/workforce tables are not available for charting.'}</p>
        <section className="panel facility-panel">
          <PanelHead title="Health-system snapshot" subtitle="Real reference data for the current country filter"/>
          <div className="facility-table"><table><thead><tr><th>Health system</th><th>Type</th><th>Population (000s)</th><th>Hospitals</th><th>System code</th></tr></thead><tbody>{displayedSystems.map(item=><tr key={item.system_id}><td>{item.system_name}</td><td>{item.area_type}</td><td>{item.population_thousands.toLocaleString()}</td><td>{item.hospitals_count}</td><td>{item.system_code}</td></tr>)}</tbody></table>{!displayedSystems.length&&<div className="empty-chart">No health systems match the selected country and region.</div>}</div>
        </section>
      </div>
      <aside className="insights-rail">
        <div className="insights-head"><div><Network size={17}/><strong>AI Decision Support</strong></div><span>Demo</span></div>
        <div className="ai-explainer"><strong>Context-aware dashboard assistant</strong><p>Answers from connected reference data and clearly labeled demo metrics. No external model or clinical advice.</p></div>
        <article className="insight-card"><span className="insight-label">DATA READINESS</span><strong>{status?.performanceAccessible && status.performanceRows > 0 ? `${status.performanceRows} performance rows available for analysis.` : 'Live operational evidence is not available yet.'}</strong><p>{status?.performanceAccessible ? 'Performance table is accessible, but currently contains no observations.' : 'The public API cannot currently read the performance table.'}</p><button onClick={()=>onNavigate('Data Status')}>Review data status</button></article>
        <article className="insight-card"><span className="insight-label">NEXT STEP</span><strong>Inspect the health-system reference data, then import operating observations.</strong><p>Current live coverage: {status?.countries ?? '—'} countries and {status?.healthSystems ?? '—'} health systems.</p><button onClick={()=>onNavigate('Data Explorer')}>Explore data</button></article>
        {messages.length > 0 && <div className="ai-chat-history" aria-live="polite">{messages.map((message, index)=><div className="ai-chat-turn" key={`${index}-${message.question}`}><p className="ai-chat-question">{message.question}</p><p className="ai-chat-answer">{message.answer}</p></div>)}</div>}
        <div className="insights-question"><form onSubmit={event=>{event.preventDefault();onAsk()}}><input placeholder="Ask about data or evidence..." aria-label="Ask a question" value={question} onChange={event=>setQuestion(event.target.value)}/><button aria-label="Ask decision support"><ArrowUpRight size={14}/></button></form></div>
      </aside>
    </div>
  </>
}

function PanelHead({title,subtitle}:{title:string,subtitle:string}){return <div className="panel-head"><div><h3>{title}</h3><p>{subtitle}</p></div><button className="icon-button" aria-label={`Print ${title}`} onClick={()=>window.print()}><Download size={16}/></button></div>}

function PressurePage({trend}:{trend:typeof trendData}) {
  const [threshold,setThreshold]=useState(85)
  const latestOccupancy = trend[trend.length - 1]?.icu
  return <>
    <PageHead title="Pressure & Bottlenecks" subtitle="Threshold-based checks over illustrative demo data"/>
    <div className="demo-disclaimer">No live health-performance observations are available. These charts and threshold examples use clearly labeled illustrative data and must not be interpreted as hospital status.</div>
    <div className="three-grid">
      <section className="panel wide-chart"><PanelHead title="ED performance trend" subtitle="Illustrative index, percentage scale"/>{trend.length?<div className="chart-box"><ResponsiveContainer width="100%" height="100%"><LineChart data={trend}><CartesianGrid stroke="#DFE7E1" vertical={false}/><XAxis dataKey="period" axisLine={false} tickLine={false}/><YAxis domain={[70,100]} axisLine={false} tickLine={false}/><Tooltip/><Line type="monotone" dataKey="ed" name="Illustrative ED performance %" stroke="#278451" strokeWidth={3} dot={{r:3}}/></LineChart></ResponsiveContainer></div>:<div className="empty-chart">No illustrative data exists for the selected year and quarter.</div>}</section>
      <section className="panel threshold-panel"><PanelHead title="Threshold monitor" subtitle="Change threshold to test alert logic"/><label>ICU occupancy alert</label><input type="range" min="70" max="95" value={threshold} onChange={e=>setThreshold(Number(e.target.value))}/><div className="threshold-value"><strong>{threshold}%</strong><span>Demo value: {latestOccupancy === undefined ? '—' : `${latestOccupancy}%`}</span></div><div className={`threshold-status ${latestOccupancy !== undefined && latestOccupancy >= threshold ? 'triggered' : ''}`}>{latestOccupancy === undefined ? <AlertTriangle size={16}/> : latestOccupancy >= threshold ? <AlertTriangle size={16}/> : <CheckCircle2 size={16}/>} {latestOccupancy === undefined ? 'No data for this period' : latestOccupancy >= threshold ? 'Illustrative value crosses threshold' : 'Illustrative value below threshold'}</div></section>
    </div>
    <section className="panel"><PanelHead title="How to interpret this view" subtitle="No automatic crisis classification"/><div className="finding-grid"><div><span>What</span><strong>Threshold only; not a diagnosis</strong></div><div><span>Where</span><strong>Not identifiable without live records</strong></div><div><span>When</span><strong>{trend.length ? trend[trend.length-1].period : 'No selected-period data'}</strong></div><div><span>Next step</span><strong>Load health-performance observations</strong></div></div></section>
  </>
}

function WorkforcePage({trend}:{trend:typeof trendData}) {
  const latest = trend[trend.length - 1]
  return <>
    <PageHead title="Workforce & Resilience" subtitle="Illustrative workforce indicators and recovery phases"/>
    <div className="demo-disclaimer">The connected workforce table currently has no accessible observations. Trend and KPI values on this screen are illustrative scenarios only.</div>
    <div className="four-grid"><KpiCard title="Doctor availability" value={latest?'Demo':''} unit="" change="Illustrative" detail="No live metric available" icon={Users}/><KpiCard title="Nurse availability" value={latest?'Demo':''} unit="" change="Illustrative" detail="No live metric available" icon={HeartPulse}/><KpiCard title="Vacancy" value={latest?latest.vacancy.toFixed(1):'—'} unit="%" change="Illustrative" detail="Demo scenario; not observed" icon={Activity}/><KpiCard title="Burnout index" value={latest?latest.burnout.toFixed(0):'—'} unit="" change="Illustrative" detail="Demo scenario; not observed" icon={ShieldCheck} warn/></div>
    <div className="dashboard-grid">
      <section className="panel chart-panel"><PanelHead title="Workforce resilience" subtitle="Illustrative vacancy and burnout trend"/>{trend.length?<div className="chart-box"><ResponsiveContainer width="100%" height="100%"><LineChart data={trend}><CartesianGrid stroke="#DFE7E1" vertical={false}/><XAxis dataKey="period" axisLine={false} tickLine={false}/><YAxis axisLine={false} tickLine={false}/><Tooltip/><Legend/><Line type="monotone" dataKey="vacancy" name="Vacancy %" stroke="#278451" strokeWidth={2.5}/><Line type="monotone" dataKey="burnout" name="Burnout index" stroke="#68766E" strokeWidth={2}/></LineChart></ResponsiveContainer></div>:<div className="empty-chart">No illustrative data exists for the selected period.</div>}</section>
      <section className="panel"><PanelHead title="Pandemic recovery" subtitle="Resilience phases"/><div className="phase-list"><div><b>2018–2020</b><span>Pre-pandemic</span><strong>Baseline</strong></div><div><b>2020–2021</b><span>Acute pandemic</span><strong>Pressure</strong></div><div><b>2021–2022</b><span>Recovery</span><strong>Rebuilding</strong></div><div className="active"><b>2023–2024</b><span>Post-pandemic</span><strong>Improving</strong></div></div></section>
    </div>
  </>
}

function CorrelationPage({status}:{status:DatabaseStatus|null}) {
  const [analysis,setAnalysis]=useState('Elective wait vs workforce vacancy')
  const [method,setMethod]=useState('Pearson')
  return <>
    <PageHead title="Correlation Analysis" subtitle="Calculate relationships only from matched live observations"/>
    <div className="analysis-controls"><Filter label="Analysis" value={analysis} options={['Elective wait vs workforce vacancy','Elective wait vs burnout','ED compliance vs vacancy','ED compliance vs burnout']} onChange={setAnalysis}/><Filter label="Method" value={method} options={['Pearson','Spearman']} onChange={setMethod}/></div>
    <div className="correlation-grid"><section className="panel"><PanelHead title="Relationship view" subtitle="No matched live observations available"/><div className="no-correlation"><Network size={30}/><strong>Correlation not calculated</strong><p>{status?.performanceAccessible && status?.workforceAccessible ? 'The performance and workforce tables are accessible but currently contain no observations to match.' : 'The performance/workforce tables are not currently available from the public Data API. A scatter plot would imply evidence that is not present.'}</p><small>Selected analysis: {analysis}</small><button className="secondary-button" onClick={()=>window.print()}>Print analysis note</button></div></section><section className="panel correlation-summary"><PanelHead title="Analysis summary" subtitle="Evidence requirements"/><div className="correlation-value unavailable"><span>Correlation coefficient</span><strong>—</strong><small>Insufficient matched observations</small></div><dl><div><dt>Method</dt><dd>{method}</dd></div><div><dt>Sample size</dt><dd>0 verified matches</dd></div><div><dt>Performance records</dt><dd>{status?.performanceAccessible?status.performanceRows:'Unavailable'}</dd></div><div><dt>Workforce records</dt><dd>{status?.workforceAccessible?status.workforceRows:'Unavailable'}</dd></div></dl><p className="caution">Correlation indicates association, not causation. No coefficient is shown until actual matched observations are available.</p></section></div>
  </>
}

function ScenarioPage() {
  const [vacancy,setVacancy]=useState(12)
  const [efficiency,setEfficiency]=useState(8)
  const [capacity,setCapacity]=useState(5)
  const [scenarioName,setScenarioName]=useState('East Region recovery')
  const [applied,setApplied]=useState({vacancy:12,efficiency:8,capacity:5})
  const [runCount,setRunCount]=useState(0)
  const results=useMemo(()=>[
    {name:'Illustrative baseline',wait:24,vacancy:14.8,occupancy:91},
    {name:scenarioName||'Scenario',wait:Math.max(0,Math.round(24*(1-applied.vacancy/100-applied.efficiency/600))),vacancy:14.8-applied.vacancy/2,occupancy:91-applied.capacity},
  ],[applied,scenarioName])
  return <>
    <PageHead title="Intervention Lab" subtitle="Illustrative calculations only — not validated forecasts" action={<button className="primary-button" onClick={()=>window.print()}><Printer size={16}/> Print scenario</button>}/>
    <div className="demo-disclaimer">Baseline values are illustrative placeholders because operational data is not available. The formula below makes assumptions visible; outputs are not predictions or observed patient outcomes.</div>
    <div className="scenario-layout"><section className="panel scenario-controls"><PanelHead title="Scenario parameters" subtitle="Adjust inputs, then run to update"/><label>Scenario name<input value={scenarioName} onChange={e=>setScenarioName(e.target.value)}/></label><RangeControl label="Assumed vacancy reduction" value={vacancy} min={0} max={30} suffix="%" onChange={setVacancy}/><RangeControl label="Assumed operational efficiency" value={efficiency} min={0} max={20} suffix="%" onChange={setEfficiency}/><RangeControl label="Assumed capacity adjustment" value={capacity} min={0} max={15} suffix="%" onChange={setCapacity}/><button className="primary-button full" onClick={()=>{setApplied({vacancy,efficiency,capacity});setRunCount(count=>count+1)}}>Run illustrative estimate</button><small className="formula-note">Wait estimate = baseline wait × (1 − vacancy reduction − efficiency adjustment). Occupancy = baseline occupancy − capacity adjustment.</small></section>
    <section className="panel scenario-results"><PanelHead title="Scenario comparison" subtitle={runCount?`Estimate updated ${runCount} time${runCount===1?'':'s'} · illustrative`:'Initial illustrative baseline'} /><div className="chart-box"><ResponsiveContainer width="100%" height="100%"><BarChart data={results}><CartesianGrid stroke="#DFE7E1" vertical={false}/><XAxis dataKey="name" axisLine={false} tickLine={false}/><YAxis axisLine={false} tickLine={false}/><Tooltip/><Legend/><Bar dataKey="wait" name="Wait (illustrative days)" fill="#278451" radius={[4,4,0,0]}/><Bar dataKey="occupancy" name="Occupancy (illustrative %)" fill="#A9C9B4" radius={[4,4,0,0]}/></BarChart></ResponsiveContainer></div><div className="impact-row"><div><span>Estimated wait difference</span><strong>{(results[1].wait-results[0].wait).toFixed(0)} days</strong></div><div><span>Estimated vacancy input result</span><strong>{results[1].vacancy.toFixed(1)}%</strong></div><div><span>Estimated occupancy</span><strong>{results[1].occupancy}%</strong></div></div></section></div>
  </>
}

function RangeControl({label,value,min,max,suffix,onChange}:{label:string,value:number,min:number,max:number,suffix:string,onChange:(v:number)=>void}){return <div className="range-control"><div><label>{label}</label><strong>{value}{suffix}</strong></div><input type="range" min={min} max={max} value={value} onChange={e=>onChange(Number(e.target.value))}/></div>}

function RecommendationsPage({status,onNavigate}:{status:DatabaseStatus|null,onNavigate:(page:Page)=>void}) {
  const [priority,setPriority]=useState('All priorities')
  const [selected,setSelected]=useState<number|null>(null)
  const recommendations = status && (!status.performanceAccessible || !status.workforceAccessible || status.performanceRows === 0 || status.workforceRows === 0)
    ? [{
      title: 'Restore access to operational evidence before generating service recommendations',
      problem: 'The application cannot verify current performance and workforce observations.',
      region: 'All regions',
      priority: 'High',
      impact: 'Enable a defensible analysis once records are available',
      kpi: 'Data coverage',
      evidence: `Performance: ${status.performanceAccessible ? `${status.performanceRows} rows` : 'API unavailable'}; workforce: ${status.workforceAccessible ? `${status.workforceRows} rows` : 'API unavailable'}.`,
    }]
    : []
  const visibleRecommendations = recommendations.filter(item=>priority==='All priorities'||item.priority===priority)
  return <>
    <PageHead title="Recommendations" subtitle="Recommendations are generated only when evidence supports them" action={<button className="secondary-button" onClick={()=>downloadCsv('nexusflow-recommendations.csv',['title','region','priority','problem'],visibleRecommendations)}><Download size={16}/> Export report</button>}/>
    <div className="analysis-controls"><Filter label="Priority" value={priority} options={['All priorities','High','Medium','Low']} onChange={setPriority}/></div>
    <div className="recommendation-list">{visibleRecommendations.map((r,i)=><article className="recommendation" key={r.title}><div className={`priority ${r.priority.toLowerCase()}`}>{r.priority}</div><div className="rec-main"><h3>{r.title}</h3><p><strong>Finding:</strong> {r.problem}</p><p><strong>Evidence:</strong> {r.evidence}</p><div className="rec-tags"><span>{r.region}</span><span>{r.kpi}</span><span>Rule-based data readiness check</span></div></div><button className="secondary-button" onClick={()=>setSelected(selected===i?null:i)}>{selected===i?'Hide explanation':'Explain finding'} <ArrowUpRight size={14}/></button>{selected===i&&<div className="rec-detail"><div><strong>Suggested action</strong><p>Check table access and load the verified operational records.</p></div><div><strong>Expected impact</strong><p>{r.impact}.</p></div><div><strong>Trade-offs</strong><p>Requires data-owner review, import validation and appropriate access controls.</p></div><div><strong>Evidence limits</strong><p>This is a data-readiness action only. No clinical or service intervention is inferred.</p></div></div>}</article>)}
      {!visibleRecommendations.length&&<div className="empty-recommendations"><ClipboardCheck size={26}/><h3>No operational recommendations generated</h3><p>There are no verified, matched performance/workforce observations to support a service recommendation. This is intentional: NexusFlow will not invent operational findings.</p><button className="secondary-button" onClick={()=>onNavigate('Data Status')}>Review data status</button></div>}</div>
  </>
}

function ReportsPage({status,year,period}:{status:DatabaseStatus|null,year:string,period:string}) {
  const reports=['Executive summary','Regional performance','Workforce report','Resilience report','Bottleneck report','Scenario comparison','Recommendations report']
  const [selected,setSelected]=useState(reports[0])
  return <>
    <PageHead title="Reports & Analytics" subtitle="Management-ready analytical outputs"/>
    <div className="reports-layout"><section className="report-types"><h3>Available reports</h3>{reports.map(r=><button className={selected===r?'selected':''} key={r} onClick={()=>setSelected(r)}><FileText size={16}/><span>{r}</span><ChevronDown size={14}/></button>)}</section><section className="panel report-preview"><div className="report-toolbar"><strong>Preview · {selected}</strong><div><button className="secondary-button" onClick={()=>window.print()}><Printer size={15}/> Print / PDF</button><button className="secondary-button" onClick={()=>downloadCsv('nexusflow-data-status-report.csv',['dataset','available','row_count'],[{dataset:'country',available:true,row_count:status?.countries??0},{dataset:'health_system',available:true,row_count:status?.healthSystems??0},{dataset:'health_performance',available:status?.performanceAccessible??false,row_count:status?.performanceRows??0},{dataset:'workforce',available:status?.workforceAccessible??false,row_count:status?.workforceRows??0}])}><Download size={15}/> Coverage CSV</button></div></div><div className="report-document"><div className="report-brand"><Logo/><span>{year} · {period}</span></div><h2>{selected}</h2><p className="report-sub">NexusFlow data-coverage report · Generated from project API status</p><div className="report-kpis"><div><span>Countries</span><strong>{status?.countries??'—'}</strong></div><div><span>Health systems</span><strong>{status?.healthSystems??'—'}</strong></div><div><span>Live performance rows</span><strong>{status?.performanceAccessible?status.performanceRows:'N/A'}</strong></div></div><h3>Summary</h3><p>This report separates available reference data from operational observations. The live country and health-system tables can be inspected; performance and workforce analytics are unavailable until their tables are accessible and contain records.</p><h3>Evidence and limitations</h3><ul><li>Performance table: {status?.performanceAccessible?`${status.performanceRows} rows`:'API unavailable'}.</li><li>Workforce table: {status?.workforceAccessible?`${status.workforceRows} rows`:'API unavailable'}.</li><li>No live operational indicators or health-system recommendations are inferred from the missing data.</li></ul></div></section></div>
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
    <PageHead title="Data Explorer" subtitle="Live, read-only previews from the existing Supabase schema"/>
    <div className="explorer-layout"><aside className="panel dataset-list"><h3>Available datasets</h3>{tables.map(({name,label})=><button className={dataset===name?'selected':''} key={name} onClick={()=>{setDataset(name);setQuery('')}}><Database size={15}/><span>{label}<small>{datasets[name]?.error?'Not exposed':datasets[name]?.count===null?'Select to check':`${datasets[name]?.count} rows`}</small></span></button>)}</aside><section className={`panel data-table-panel ${compact?'compact-table':''}`}><div className="table-toolbar"><div className="search-box"><Search size={16}/><input placeholder={`Search ${dataset}`} aria-label={`Search ${dataset}`} value={query} onChange={e=>setQuery(e.target.value)}/></div><button className="secondary-button" disabled={!filteredRows.length} onClick={()=>downloadCsv(`nexusflow-${dataset}.csv`,columns,filteredRows)}><Download size={15}/> Export CSV</button></div>{loading?<div className="empty-chart">Loading {dataset} from Supabase…</div>:preview.error?<div className="empty-chart error-state"><AlertTriangle size={20}/><strong>Table preview unavailable</strong><span>{preview.error}</span></div>:filteredRows.length?<div className="table-wrap"><table><thead><tr>{columns.map(column=><th key={column}>{column.replaceAll('_',' ')}</th>)}</tr></thead><tbody>{filteredRows.map((row,index)=><tr key={String(row.id??row.system_id??row.country_id??row.date_id??index)}>{columns.map(column=><td key={column}>{row[column]===null?'—':String(row[column])}</td>)}</tr>)}</tbody></table></div>:<div className="empty-chart"><Database size={22}/><strong>{preview.count===0?'Table is accessible but has no records':'No matching records'}</strong><span>{preview.count===0?'Load the approved dataset in Supabase before expecting analytics.':'Change your search to see matching rows.'}</span></div>}<div className="table-footer"><span>{loading?'Checking table…':preview.error?'Data API access error':`${filteredRows.length} preview rows${preview.count===null?'':` of ${preview.count} total`}`}</span><span>Read-only · first 100 rows</span></div></section></div>
  </>
}

function DataStatusPage({status}:{status:DatabaseStatus|null}) {
  return <>
    <PageHead title="Data Status" subtitle="Application source and retrieval information"/>
    <div className="status-grid"><section className="status-card"><div className={`status-icon ${status?.connected ? '' : 'warning'}`}><Activity size={20}/></div><div><span>Database connection</span><strong>{status?.connected ? 'Supabase connected' : 'Demo fallback active'}</strong><p>{status?.connected ? 'Public API access is available.' : status?.error ?? 'Retrieving live database status.'}</p></div></section><section className="status-card"><div className="status-icon"><Database size={20}/></div><div><span>Current data source</span><strong>{status?.source ?? 'Checking source'} data</strong><p>{status?.connected ? 'Live and demo fallback available.' : 'All values are illustrative.'}</p></div></section><section className="status-card"><div className="status-icon"><CheckCircle2 size={20}/></div><div><span>Application version</span><strong>v1.0.0 · Frontend MVP</strong><p>{status ? `Last check: ${new Date(status.checkedAt).toLocaleString()}` : 'Checking status...'}</p></div></section></div>
    <section className="panel datasets-status"><PanelHead title="Dataset availability" subtitle="Verified Supabase coverage"/><div className="status-table"><div><span>health_performance</span><strong>{status?.performanceAccessible?`${status.performanceRows} rows`:'API inaccessible'}</strong><b>{status?.performanceAccessible?(status.performanceRows?'Available':'Empty'):'Check API access'}</b></div><div><span>workforce</span><strong>{status?.workforceAccessible?`${status.workforceRows} rows`:'API inaccessible'}</strong><b>{status?.workforceAccessible?(status.workforceRows?'Available':'Empty'):'Check API access'}</b></div><div><span>health_system</span><strong>{status?`${status.healthSystems} records`:'Checking…'}</strong><b>{status?.connected?'Live':'Unavailable'}</b></div><div><span>country</span><strong>{status?`${status.countries} records`:'Checking…'}</strong><b>{status?.connected?'Live':'Unavailable'}</b></div></div></section>
  </>
}

function SettingsPage({demoMode,onDemoMode,compactTables,onCompactTables,period,onPeriod}:{demoMode:boolean,onDemoMode:(value:boolean)=>void,compactTables:boolean,onCompactTables:(value:boolean)=>void,period:string,onPeriod:(value:string)=>void}) {
  return <>
    <PageHead title="Settings" subtitle="Configure the workspace for your analysis"/>
    <div className="settings-layout"><section className="panel settings-panel"><h3>Workspace preferences</h3><SettingToggle title="Show illustrative metrics" description="Display clearly marked example KPIs and trends when live analytics are unavailable" value={demoMode} onChange={onDemoMode}/><SettingToggle title="Compact table density" description="Reduce table row height in the Data Explorer" value={compactTables} onChange={onCompactTables}/><div className="setting-select"><div><strong>Reporting period</strong><p>Applies to period-filtered demo charts now</p></div><select value={period} onChange={e=>onPeriod(e.target.value)}><option>All quarters</option><option>Q1</option><option>Q2</option><option>Q3</option><option>Q4</option></select></div></section><section className="panel settings-about"><Logo/><h3>About NexusFlow</h3><p>A healthcare operational intelligence and decision-support demonstration platform. AI-style guidance is an explainable rule-based helper, not a generative or validated predictive model.</p><dl><div><dt>Team</dt><dd>Matched 268</dd></div><div><dt>Competition</dt><dd>10Alytics 2026</dd></div><div><dt>Version</dt><dd>1.0.0</dd></div></dl></section></div>
  </>
}

function SettingToggle({title,description,value,onChange}:{title:string,description:string,value:boolean,onChange:(v:boolean)=>void}){return <div className="setting-toggle"><div><strong>{title}</strong><p>{description}</p></div><button className={value?'toggle active':'toggle'} onClick={()=>onChange(!value)}><span/></button></div>}

function Dialog({title,children,onClose}:{title:string,children:React.ReactNode,onClose:()=>void}) {
  return <div className="dialog-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose()}}><section className="dialog" role="dialog" aria-modal="true" aria-labelledby="dialog-title"><div className="dialog-header"><h2 id="dialog-title">{title}</h2><button className="icon-button" aria-label="Close dialog" onClick={onClose}><X size={18}/></button></div><div className="dialog-content">{children}</div></section></div>
}

function downloadCsv(filename:string,columns:string[],rows:Record<string,unknown>[]) {
  const escape=(v:unknown)=>`"${String(v).replace(/"/g,'""')}"`
  const csv=[columns.map(escape).join(','),...rows.map(r=>columns.map(c=>escape(r[c])).join(','))].join('\n')
  const url=URL.createObjectURL(new Blob([csv],{type:'text/csv'}));const a=document.createElement('a');a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url)
}

export default App
