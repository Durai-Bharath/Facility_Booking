# Contributing

## Workflow

1. Branch from `main`: `feature/<short-name>` or `fix/<short-name>`.
2. Keep each change to one concern, small enough to review in one sitting.
3. Before opening a pull request, run in every package you touched:
   ```bash
   npm test && npm run lint          # backend/ and frontend/
   npm run build                     # frontend/
   ```
   For anything a user would notice, also run `cd e2e && npm test`.
4. Update the docs in the same change: [API.md](docs/API.md) for an endpoint, [DATABASE.md](docs/DATABASE.md) for a schema, `.env.example` for a variable, and the README for setup. Record a business-rule decision in [DECISIONS.md](docs/DECISIONS.md) and a limitation in [KNOWN_ISSUES.md](docs/KNOWN_ISSUES.md).
5. If a screen changed, rebuild the user manuals (below).
6. Write commit messages in the imperative (`fix(booking): reject periods that have started`), with the why in the body when it isn't obvious.

## Rules

- **Business rules need a decision.** Booking windows, approval, who may do what: change them only with an agreed entry in `docs/DECISIONS.md`, never on a guess.
- **The server enforces, the UI follows.** A new endpoint needs `auth`, a permission (`requirePermission` / `adminOnly`), a zod schema (`validators/schemas.js`) and an entry in `tests/helpers/permissionMatrix.js`. `routeInventory.test.js` fails without the last one and without a section in `docs/API.md`.
- **Act as the token's user.** Never take the acting user from the body or the query. For reads, use `scopedUserId`.
- **Rules live in services.** A route reads validated input, calls a service, and sends the result. Throw `AppError` for expected failures, and let anything else reach the error handler: no empty `catch`.
- **Use campus time for dates.** `lib/campusTime.js` on both sides; never `new Date().getDay()` or `setHours` on server-local time.
- **Bookings go through `services/booking.js`.** Timetable changes go through `services/timetable.js`. Both take the facility's lock, so neither can miss the other.
- **Frontend:** add a page to `app/routes.js` (path, roles, title, `lazy` component). Put API calls in the feature's `api.js`, load data with `useApi`, and use the UI components and design tokens ([DESIGN_SYSTEM.md](docs/DESIGN_SYSTEM.md)). Every page needs loading, error and empty states, labelled controls, and a confirmation for destructive actions.
- **Data changes** to existing databases go in a script under `backend/scripts/`. It must be a dry run by default, refuse production without `--allow-production`, be safe to run twice and be covered by a test. Document it in [MIGRATION.md](docs/MIGRATION.md).
- **Secrets:** never commit `.env` files, credentials or production URLs. Never log passwords, tokens or connection strings.
- **Dependencies:** add one only with a reason, and keep `npm audit --omit=dev` clean.

## Code style

- `.editorconfig`: two-space indentation, LF line endings, UTF-8.
- ESLint configurations are in each package. The backend is CommonJS (single quotes, semicolons); the frontend is ES modules and JSX (no semicolons).
- Name things for what they mean to users (`HistoryPage`, `withdrawOwn`), and keep functions small.
- Comments explain why, not what.

## User manuals

`manuals/<role>_manual.pdf` are generated, never edited by hand. The text is in `manuals/src/<role>.md`, with shared sections in `manuals/src/_*.md` pulled in by `@include _name.md` lines. The screenshots are taken from the real app.

```bash
cd e2e && npm run manuals
```

This seeds a throwaway database the same way the E2E suite does, logs in as each role, saves the screenshots to `manuals/images/`, then prints each Markdown file to PDF with Chrome. It needs no extra packages. The Markdown it understands: `#` headings, paragraphs, `-` and `1.` lists, tables, `![caption](images/x.jpg)`, `**bold**` and `` `code` ``. Commit the sources, images and PDFs together.

