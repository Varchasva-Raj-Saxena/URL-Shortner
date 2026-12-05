# URL Shortener

A small full-stack URL shortener built with **Node.js and JavaScript**. It includes a browser UI, PostgreSQL persistence, Redis caching and rate limiting, and Kafka-backed asynchronous click analytics.

## Features

- Shorten HTTP/HTTPS URLs and choose an optional 1–8 character alphanumeric alias.
- Optional expiration date; expired links return `410 Gone` and are removed hourly by a cleanup job.
- Redirects read from Redis first and fall back to PostgreSQL.
- Click events are sent to Kafka without waiting for PostgreSQL analytics writes. A separate worker persists events.
- Analytics dashboard at `/stats/{alias}` shows total clicks and recent timestamps, IPs, and user agents. A one-time secret returned at link creation protects the dashboard; it is kept in that browser's local storage.
- Redis fixed-window rate limit of 20 requests per minute per IP for URL creation. The limit is shared across app instances.
- If Kafka is unavailable, redirects continue and the click event is skipped. If Redis is unavailable, the API falls back to PostgreSQL and bypasses rate limiting temporarily.
- Basic validation rejects non-HTTP(S) schemes, malformed aliases, unexpected fields, and past expiration dates.

## Requirements

- Node.js 20 or newer and npm
- Docker Desktop (or Docker Engine) with Docker Compose

## Run locally

1. Start PostgreSQL, Redis, and Kafka:

   ```sh
   docker compose up -d
   ```

   PostgreSQL initializes its schema from `db/schema.sql` when the data volume is first created. Wait for the services to become healthy (`docker compose ps`).

2. Install dependencies and configure the app:

   ```sh
   npm install
   cp .env.example .env
   ```

   On PowerShell, use `Copy-Item .env.example .env` instead of `cp` if needed. The example values are already set for running Node on your host and the services through Docker Compose.

3. Start the API and static frontend in one terminal:

   ```sh
   npm run dev
   ```

4. Start the Kafka analytics consumer in a second terminal:

   ```sh
   npm run worker
   ```

5. Open [http://localhost:3000](http://localhost:3000). Stop services with `docker compose down`; add `-v` only if you intend to delete the local PostgreSQL data volume.

The app waits for PostgreSQL at startup. Redis and Kafka are optional for startup; if unavailable, the app logs the issue and uses its degraded behavior. The worker requires Kafka and PostgreSQL to be reachable.

## Configuration

Copy `.env.example` and set these values as needed:

| Variable | Purpose | Default |
|---|---|---|
| `PORT` | HTTP port | `3000` |
| `BASE_URL` | Origin used to construct short links | `http://localhost:3000` |
| `DATABASE_URL` | PostgreSQL connection string | local Compose database |
| `REDIS_URL` | Redis connection string | `redis://localhost:6379` |
| `KAFKA_BROKERS` | Comma-separated Kafka broker addresses | `localhost:9092` |
| `KAFKA_TOPIC` | Click event topic | `url-clicks` |
| `KAFKA_CLIENT_ID` | Kafka client identifier | `url-shortener` |
| `RATE_LIMIT_MAX` | URL creation limit per window | `20` |
| `RATE_LIMIT_WINDOW_MS` | Rate limit window in milliseconds | `60000` |

## API

### Create a short link

`POST /api/urls`

```json
{
  "url": "https://example.com/a/long/path",
  "alias": "example1",
  "expiresAt": "2027-01-01T00:00:00.000Z"
}
```

`alias` and `expiresAt` are optional. The expiry must be an ISO-8601 timestamp with timezone and must be in the future. Omit `alias` to get a generated code. Returns `201` for a new link, `200` when reusing a cached URL mapping, `400` for invalid input, `409` for a duplicate alias, and `429` when rate limited.

### Redirect

`GET /{alias}` redirects to the destination with HTTP `302`. An expired link returns `410`; an unknown alias returns `404`.

### Read click stats

`GET /api/stats/{alias}` returns URL details, total click count, and click records. It requires `Authorization: Bearer <statsToken>`; the token is returned once by link creation and stored in the creator's browser. The interactive dashboard is served at `/stats/{alias}`.

## Request and analytics pipeline

```text
Browser ── POST /api/urls ──> Express validation ──> PostgreSQL
                                      └───────────> Redis (alias and URL caches)

Browser ── GET /{alias} ──> Redis ── miss ──> PostgreSQL ──> HTTP 302
                                  └──────── click event ──> Kafka topic
                                                           └─> analytics worker ──> PostgreSQL clicks

Hourly cleanup ──> delete expired rows from PostgreSQL and invalidate Redis entries
```

Redirect handling publishes analytics asynchronously and does not wait for the worker's PostgreSQL insert. Kafka publish itself still takes time on the request path, so this is not a hard latency guarantee; when Kafka is down, publishing is skipped and the redirect proceeds. Events that cannot be published are lost in this starter implementation.

## File guide

| File | What it does |
|---|---|
| `package.json` | Defines dependencies and the start, development, and analytics worker commands. |
| `.env.example` | Lists the environment settings used by the app and its backing services. |
| `.gitignore` | Excludes local secrets, dependencies, and generated files from version control. |
| `docker-compose.yml` | Starts local PostgreSQL, Redis, and single-node Kafka containers. |
| `db/schema.sql` | Creates URL and click tables, validation constraints, and lookup indexes. |
| `src/config.js` | Loads environment variables and provides application defaults. |
| `src/db.js` | Creates the PostgreSQL connection pool and query helpers. |
| `src/redis.js` | Configures the Redis client used for cache and rate limit operations. |
| `src/kafka.js` | Configures Kafka producer and click publishing with graceful failure handling. |
| `src/validation.js` | Validates URL creation payloads and allows only HTTP and HTTPS destinations. |
| `src/rate-limit.js` | Applies a shared Redis fixed-window limit to link creation. |
| `src/routes.js` | Implements create, redirect, and stats API endpoints and cache behavior. |
| `src/analytics-worker.js` | Consumes Kafka click events and persists them to PostgreSQL. |
| `src/cleanup.js` | Deletes expired URLs hourly and removes their Redis cache entries. |
| `src/server.js` | Starts Express, serves the frontend, connects dependencies, and handles shutdown. |
| `public/index.html` | Defines the shortening form, optional settings, and analytics dashboard markup. |
| `public/styles.css` | Styles the responsive shortener and analytics UI. |
| `public/app.js` | Submits URLs, copies short links, and loads the stats dashboard. |

## Production notes

The project includes Vercel Function adapters in `api/`, an hourly Vercel Cron endpoint, and a `npm run migrate` schema command. For deployment, configure `DATABASE_URL`, `REDIS_URL`, `KAFKA_BROKERS`, `KAFKA_TOPIC`, `KAFKA_CLIENT_ID`, `CRON_SECRET`, and `BASE_URL` in Vercel. Run `npm run migrate` once against the hosted database before accepting traffic. A Kafka consumer must run as a separate always-on worker outside Vercel Functions; deploy `npm run worker` on a worker-capable host with the same database and Kafka environment variables. Click events still cannot be recovered if the API process cannot publish to Kafka, so monitor publish failures and use durable Kafka settings.

For production, use TLS service URLs, a least-privilege PostgreSQL account, backups, monitoring, and an explicit retention policy for stored IP addresses and user-agent strings. Stats require a per-link secret; losing the creator's browser storage means the dashboard token cannot be recovered. The HTTP(S) scheme check prevents script URLs, but it does not check whether a destination resolves to private/internal IPs. Since this service redirects without fetching the destination, this is not an SSRF path, but abuse and phishing controls may still be needed for a public shortener.
