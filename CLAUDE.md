# solix-exporter

Prometheus-style metrics exporter for Anker Solix solar/battery systems. Polls the Anker Solix cloud API and exposes power data via HTTP for scraping.

## Architecture

```
app.ts          Entry point: starts the poll loop and HTTP server
fetch.ts        Core logic: login, site/device data fetching, returns device map
config.ts       Reads all configuration from environment variables
persistence.ts  Persists auth token to disk to avoid re-login on every poll
logger.ts       Logger type + consoleLogger factory (verbose-gated)
utils.ts        sleep() helper
```

The poll loop in `app.ts` calls `fetchDeviceStats()` (-> `fetchAndPublish()` in `fetch.ts`) on every interval, storing results in a `Map<deviceSn, stats>`. The HTTP handler in `restService()` reads from that map and renders Prometheus gauge lines.

## API dependency

Solix API calls are provided by the npm package **`@t21n/solix-api`** (pinned in `package.json`, currently `1.0.1`, which ships its own `.d.ts` files). The sibling repo `../solix-api` contains the source. There is no `tsconfig` `paths` alias any more.

## Environment variables

| Variable | Required | Default | Description |
|---|---|---|---|
| `ANKER_USERNAME` | yes | — | Anker account email |
| `ANKER_PASSWORD` | yes | — | Anker account password |
| `ANKER_COUNTRY` | yes | — | Two-letter country code (e.g. `DE`) |
| `DEVICE_SN` | yes | — | Serial number of the target device |
| `HTTP_PORT` | no | `3000` | Port for the Prometheus HTTP endpoint |
| `S2M_LOGIN_STORE` | no | `auth.data` | Path to the auth token cache file |
| `S2M_POLL_INTERVAL` | no | `120` | Poll interval in seconds |
| `LOG_VERBOSE` | no | `false` | Enable verbose logging |

Create a `.env` file in the project root for local development.

## Commands

```bash
npm run dev        # run with ts-node (no build needed)
npm run build      # compile TypeScript to bin/
npm start          # run compiled output (requires build)
npm run lint       # type-check + eslint
npm run lint:fix   # auto-fix lint issues
npm test           # lint + unit tests
npm run test:unit  # unit tests only (mocked API, no credentials)
npm run e2e        # run e2e tests (requires real credentials in env)
```

## Unit tests

`test/unit/` runs without credentials: `metrics` (rendering + staleness), `persistence` (incl. corrupt token file), `config`, `fetch` (mocked `SolixApi`: cached/expired token, rate-limited login, shared-account fallback, offline device, no Solarbank, state-change logging). `app.ts` has side effects on import (poll loop, HTTP server), so keep logic in `metrics.ts`/`fetch.ts`, not there.

## E2E tests

Tests in `test/` hit the real Anker API. Set `ANKER_USERNAME`, `ANKER_PASSWORD`, and `ANKER_COUNTRY` before running:

```bash
export $(cat .env | xargs)
npm run e2e
```

**Do not run e2e tests in parallel.** The Anker API rate-limits concurrent logins from the same account — a second simultaneous login returns `{ data: null }` (HTTP 200, no error thrown). CI e2e runs on a single Node version (24) for this reason. If the account gets rate-limited, wait ~15–60 min before retrying.

## Auth

The login payload uses ECDH key exchange + AES-256-CBC encryption (same mechanism as the Eufy app). The auth token is persisted to `auth.data` (configurable via `S2M_LOGIN_STORE`) and reused until expiry to avoid repeated logins.

**One active login at a time.** Logging in from another device or app session invalidates all previously issued tokens. For production, use a shared/read-only Anker account rather than the primary account.

## Docker

```bash
docker run -d \
  -e ANKER_USERNAME=*** \
  -e ANKER_PASSWORD=*** \
  -e ANKER_COUNTRY=DE \
  -e DEVICE_SN=A****** \
  -p 3000:3000 \
  tools4homeautomation/solix-exporter:latest
```

The image is built and pushed to Docker Hub via CI: `:latest` on tag push, `:next` and `:<version>_rc` on merge to `develop`.

## Behaviour notes

- The exporter no longer calls `energyAnalysis` or `getRelateAndBindDevices` (results were never used, and every call counts against the API rate limit). The old `energyAnalysis` month bug is fixed in `solix-api` and irrelevant here.
- A site without a Solarbank is skipped with a warning instead of crashing the poll.
- A corrupt `auth.data` is treated as "no cached login" (re-login) instead of failing every poll.
- When polls keep failing, the last values are no longer served as fresh: after 3 poll intervals without a success `/` returns `solar_api_status -1` (the Grafana alert `Solix - API Status` then fires).

## Prometheus metrics

Endpoint: `GET /` (default port 3000)

| Metric | Type | Description |
|---|---|---|
| `solar_api_status` | gauge | `0` = data available, `-1` = no data **or stale** (last successful poll older than 3 poll intervals, so a failing exporter no longer serves frozen values as fresh) |
| `solar_device_online` | gauge | `1` = Solarbank connected to Anker cloud, `0` = offline (values below are then stale/zero) |
| `solar_now_p` | gauge | Current solar input (W) |
| `solar_now_bat` | gauge | Battery state of charge (%) |
| `solar_now_bat_charge_p` | gauge | Battery charge power (W) |
| `solar_now_bat_discharge_p` | gauge | Battery discharge power (W) |
| `solar_now_grid` | gauge | Power to home/grid (W) |
