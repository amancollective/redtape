# Contributing to Redtape

Thanks for helping. Redtape is used by contractors and office managers between jobs. Changes that keep the board quick to read on a phone, and the next step on each job right, are the easiest to accept.

## Before you start

- **Bugs:** open an issue with the "Something's broken" form. Say what you did, what you expected and what you saw.
- **Ideas:** open an issue with the "Idea" form before writing code, so we can agree on the shape first.
- **Small fixes** (typos, docs, a clear bug) can go straight to a pull request.

## Working on the code

You need [Node.js](https://nodejs.org) 22 or newer. There's nothing to install from npm: Redtape uses only what comes with Node.

```bash
npm run dev     # the app at http://localhost:8080
npm test        # run the tests
```

How it fits together:

| Path | What it does |
| --- | --- |
| `server.mjs` | The HTTP routes: the app, its API, files, the calendar feed and the daily list. |
| `src/rules.js` | Works out each job's next step, what needs attention and the Monday report. |
| `src/store.js` | Jobs, permits, inspections, cities and settings, kept in the data folder. |
| `src/calendar.js` | The inspection calendar feed your phone can subscribe to. |
| `src/notify.js` | Sends the daily list to Slack, Microsoft Teams or Discord. |
| `site/app/` | The app: board, job details, the week, cities, report and settings. Also the demo. |
| `test/` | Tests using Node's built-in test runner. |

## Guidelines

- **The next step is right.** Every job shows one clear next step. A change to the rules needs a test.
- **Dates are local.** Due dates and inspections use the company's own time zone.
- **No portal logins.** Redtape links to each city's portal and never stores passwords for it.
- **No dependencies.** The server uses only Node; the pages use only the browser.
- **Plain language.** Messages and docs are read by people who aren't developers. Say what to do, not what went wrong inside.
- Add or update tests with your change, and run `npm test` before opening a pull request.

## Pull requests

Keep each one to a single change, describe what someone would see before and after, and add a screenshot for anything visual.

By contributing, you agree that your contribution is licensed under the [GNU Affero General Public Licence, version 3](LICENSE).

## Be kind

Assume good intent, keep feedback about the work, and help newcomers. Harassment of any kind isn't welcome here.
