# Seller Ledger

Shows online sellers what they really keep, from the order files they can already download.

[![CI](https://github.com/imran9945/seller-ledger/actions/workflows/ci.yml/badge.svg)](https://github.com/imran9945/seller-ledger/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-10243e)](LICENSE)

**[Open the demo](https://imran9945.github.io/seller-ledger/)**. No account needed. It runs a real PostgreSQL inside your browser, with an invented shop.

![Overview: "You kept £1,910 of £4,975", a bar showing where every £100 went, and a chart of sales and money kept](docs/screenshots/overview.png)

## The problem

Marketplaces show sales. A seller needs to know what is left after stock, fees, postage and everything else. The numbers are all there, spread over several exports and a spreadsheet that broke in March.

I help run eBay accounts, and this is the page I want to see first.

## What it does

- **Reads any order export.** It finds the columns by name, works out whether 03/04 is April or March when the file gives it away, and asks when it doesn't. Bad lines are listed with the reason, and good ones still go in.
- **Never counts an order twice.** Overlapping files are fine.
- **Shows where every £100 went,** compared with the period before, by day, week or month.
- **Ranks products by profit,** and says which will run out first at the current pace.
- **Says when it doesn't know.** A product without a cost shows "Needs a cost", not a profit that is too good to be true.

![Products ranked by profit, with costs you can type into the table](docs/screenshots/products.png)

## Built with

TypeScript, React, Express and PostgreSQL. The chart is drawn by hand in SVG.

## One set of rules, two places to run them

```mermaid
flowchart TB
  subgraph core["core/ (no server, no browser)"]
    C["CSV reader"] --- L["ledger: every query"] --- V["input rules"]
  end
  subgraph full["The real app"]
    W["React screens"] -->|HTTP| S["Express<br>accounts, sessions"] --> core
    core --> P[("PostgreSQL")]
  end
  subgraph demo["The demo"]
    W2["the same screens"] --> core2["the same core/"] --> G[("PGlite, PostgreSQL<br>as WebAssembly")]
  end
```

The demo isn't a mock-up with fixed numbers. The screens talk to an interface with two versions, one that calls the server and one that runs `core/` in the tab. The SQL is the same file. The tests run on both databases, so the two can't drift apart.

| Path               | What it holds                                            |
| ------------------ | -------------------------------------------------------- |
| `core/csv.ts`      | Reading dates, amounts and columns from real-world files |
| `core/ledger.ts`   | Every query, tied to one seller                          |
| `core/contract.ts` | What input is allowed, shared by the server and the demo |
| `server/`          | Accounts, sessions, HTTP                                 |
| `web/`             | The screens                                              |

Some decisions:

- **Money is whole pence** in `integer` columns, and never a float in the database.
- **One function guards the data.** `ledgerFor(db, user)` puts the seller's id into every query, so a new screen can't forget it.
- **Importing is one transaction** with one `INSERT ... ON CONFLICT` for the whole file, so it is quick and never half done.

## Run it

The demo needs only Node 22:

```
git clone https://github.com/imran9945/seller-ledger.git
cd seller-ledger
npm ci
npm run dev:demo      # http://localhost:5173
```

The full app with accounts, using Docker:

```
docker compose up --build      # http://localhost:3000
```

Or with your own PostgreSQL:

```
cp .env.example .env           # set DATABASE_URL, and SECURE_COOKIES=false for http
npm run dev:server             # one terminal
npm run dev:web                # another
```

| Variable         | Meaning                                         |
| ---------------- | ----------------------------------------------- |
| `DATABASE_URL`   | Required. Tables are created on the first start |
| `PORT`           | 3000                                            |
| `SECURE_COOKIES` | `true`. Set to `false` only over plain http     |
| `TRUST_PROXY`    | `0`. How many reverse proxies are in front      |

To deploy, build the `Dockerfile`, give it a database, and put it behind HTTPS.

## API

All paths start with `/api`, take and return JSON, and need a session unless marked.

| Call                                            | What it does                                  |
| ----------------------------------------------- | --------------------------------------------- |
| `POST /users`, `POST /session`                  | Create an account, sign in. No session needed |
| `DELETE /session`, `GET /me`                    | Sign out, who am I                            |
| `GET /report?from&to&channel`                   | Totals, time series, channels                 |
| `GET /products?from&to&channel`, `GET /stock`   | Profit by product, days of stock left         |
| `PATCH /products/:sku`                          | Set the cost or the stock                     |
| `POST /imports`                                 | Import a CSV file                             |
| `GET`, `POST /expenses`, `DELETE /expenses/:id` | Expenses                                      |

## Tests

```
npm test                                                  # core and server, on PGlite
TEST_DATABASE_URL=postgresql://... npm test               # and again on a real PostgreSQL. It empties the database
npx playwright install chromium && npm run e2e            # in a browser, desktop and phone
```

They cover the arithmetic, one seller trying to reach another's data, sign-in limits, cross-site requests, and accessibility on every screen.

## Limits

- One currency for each account. Refunds are reported as lines it can't use.
- Imports don't lower the stock count.
- No password reset, because it sends no email.

## Contributing and licence

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). [MIT licence](LICENSE).

A personal project by [Muhammad Imran](https://github.com/imran9945).
