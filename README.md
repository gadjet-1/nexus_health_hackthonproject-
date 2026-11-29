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

Performance and workforce records may be empty; dashboard demo metrics are labeled illustrative.
