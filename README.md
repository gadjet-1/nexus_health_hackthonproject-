# NEXUSFLOW

Healthcare operations dashboard built with React, TypeScript, Vite, and Supabase.

## Run locally

```sh
npm ci
npm run dev
```

Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `.env.local` for live reference data. Never use or publish a Supabase service-role key.

## Deploy

Import this repository into Vercel. Use the Vite defaults (`npm run build`, output directory `dist`) and add the two Supabase environment variables to the Vercel project.

## Data and analytical scope

The dashboard uses Supabase `country`, `health_system`, and `date_dim` tables for reference data and date/phase labels. The supplied operational files are bundled as static assets so the dashboard still works when Supabase fact tables are empty:

- `public/data/fact_health_performance.csv` — 5,936 system-quarter rows across 212 systems and 28 quarters (2018 Q1–2024 Q4).
- `public/data/workforce.csv` — 1,484 system-year survey rows across the same 212 systems and seven survey years (2018–2024).

The app validates CSV headers and numeric values, duplicate system/date keys, system coverage, country mapping, annual survey year/date joins, and date-dimension coverage before displaying the analytics. Data Explorer previews the first 100 rows and shows the complete source row count. The CSVs are source-provided; provenance, representativeness, definitions, and synthetic/real-world status have not been independently verified. They are not live clinical feeds. Supabase fact-table counts are reported separately from the packaged CSV counts.

Country, WHO-region, EU-membership, income-group, health-system, year, quarter, and pandemic-phase filters apply to the operational dashboard, pressure, workforce, correlation, and operational recommendation views. **Reset filters** restores all scopes. The annual workforce survey is linked by `date_id` and `survey_year`; selecting a quarter without survey rows (for example Q1) correctly yields no workforce observations rather than carrying values forward. If `date_dim` cannot be read, calendar quarters are derived from the supplied 2018-based date IDs and phase labels are explicitly marked unmapped.

Data Status reports verified Supabase reference counts separately from the bundled CSV row counts. Data Explorer reads reference tables from Supabase and operational fact previews from the supplied CSV assets.

## Metrics and methods

- **Hospital density per 100,000 people** = `hospitals_count / population_thousands * 100`.
- **Country-relative density index** = `system density / median valid system density in the same country * 100`. An index of 100 is the country median.
- **Operational summary** = `sum(filtered metric rows) / count(filtered metric rows)`. Each system-quarter or system-year row has equal weight; the result is not population weighted.
- Pressure dashboards report ED 4-hour rate, ICU occupancy, elective waits in weeks, length of stay, respiratory indicators, and disease indicators by quarter and mapped pandemic phase. Workforce pages report annual burnout, vacancy, doctors/nurses per 1,000, and UK/EU-member comparisons.
- Operational screening compares system-level means with the median in the selected scope. This is a descriptive screen, not an external benchmark, clinical threshold, or recommendation to intervene.
- **Pearson correlation** = covariance of the selected x/y measures divided by the product of their standard deviations.
- **Spearman correlation** = Pearson correlation applied to average ranks (ties share the average rank). Available pairs include elective wait versus length of stay or spending, ED 4-hour rate versus ICU occupancy, and vacancy versus burnout.

Operational correlations can contain repeated observations from the same systems over time. Correlation is descriptive and does not imply causation. The app does not present scenario sliders as forecasts or intervention-effect estimates. See Reports & Analytics in the app for the detailed formulas and limitations.

The Executive Overview action board separates rule-based reference-data review, staff validation, and executive data-readiness actions. Suggested actions can be added to a task list with an owner, due date, and status. Task state is saved in browser local storage only; it is not shared across users or synced to Supabase. Do not enter patient-identifiable or other sensitive health information.

Supply/procurement, waste, environmental impact, and workforce absence are not measured by the supplied files and are intentionally not estimated.
