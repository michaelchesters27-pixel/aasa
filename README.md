# BTC Smart Money Machine V2.2 - Static No-Build Deploy

This version is designed to deploy on Netlify without npm, Vite, React, package installs, or a build step.

## Why this version exists

The previous deployment failed inside Netlify's build step. This package removes that failure point completely:

- no package.json
- no npm install
- no `npm run build`
- no Vite
- no React dependency
- static `index.html`, `styles.css`, `app.js`
- Netlify scheduled functions still run server-side with the laptop closed

## Netlify environment variables

Required:

- `TWELVE_DATA_API_KEY`
- `SUPABASE_URL` or `VITE_SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `SUPABASE_ANON_KEY` or `VITE_SUPABASE_ANON_KEY`

## Supabase

Run:

```sql
supabase/schema.sql
```

This upgrades the V1 database safely using `add column if not exists`.

## Scanner schedule

The scheduled scan runs every 1 minute:

```toml
schedule = "* * * * *"
```

The dashboard refreshes every 30 seconds and reads the latest completed scan from Supabase.
