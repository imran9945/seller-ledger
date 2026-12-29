# Contributing

Bug reports and small, focused pull requests are welcome. For anything larger, open an issue first so we can agree on the approach.

## Set up

```
npm ci
npm run dev:demo      # no database needed
```

## Before you open a pull request

```
npm run lint
npm run typecheck
npm test
npm run e2e
```

CI runs the same commands. A bug fix should come with a test that fails without it.

Put business rules in `core/`, never in the server or a screen. Then the demo and the server can't disagree.

Set `TEST_DATABASE_URL` to run the database tests on a real PostgreSQL as well as on PGlite. Use an empty database: the tests delete everything in it.
