# ARISE

ARISE uses the Next.js App Router with TypeScript. The browser application and its `/api` endpoints run in the same Next.js server; MySQL-backed route handlers retain the existing API paths and response shapes.

## Development

From the repository root:

```sh
npm run dev
```

Or from this directory:

```sh
npm run dev
```

The app is served at `http://localhost:3000`. Local database and optional AI settings are read from `../server/.env`; provide `DB_HOST`, `DB_USER`, `DB_PASSWORD`, `DB_NAME`, and `JWT_SECRET`. `GEMINI_API_KEY`, `AI_MODEL`, and `AI_FEEDBACK` remain optional.

## Checks and production

```sh
npm test
npm run typecheck
npm run build
npm start
```

`server/` retains the SQL schema and seed scripts. API implementation is in `src/server/` and `app/api/`.
