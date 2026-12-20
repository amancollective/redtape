<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="assets/brand/redtape-logo-on-dark.svg">
    <img src="assets/brand/redtape-logo.svg" alt="Redtape" width="280">
  </picture>
</p>

<p align="center"><b>Never lose track of a permit or inspection again.</b><br>Redtape keeps every HVAC job's permits and inspections on one board, shows which jobs are waiting on the city, and sends your team a daily list of what's due. You host it.</p>

<p align="center">
  <a href="https://amancollective.github.io/redtape/app/"><b>Try the demo</b></a> ·
  <a href="#install-it">Install it</a> ·
  <a href="#how-it-decides-the-next-step">How it decides the next step</a>
</p>

![The Redtape board for a made-up HVAC company: seven open jobs across several cities, each with its permit, its inspections and its next step, such as a failed rough-in to rebook, a permit waiting on Oak Park for 13 days, and a final inspection tomorrow at 9:00.](docs/example.png)

## What it does

Fifty open jobs, a dozen cities, each with its own portal and rules. When an inspection slips, the job can't close and the final payment waits. Redtape is one place for all of it.

- **One board for every job.** Each job shows its permit, its inspections and one next step: apply for the permit, waiting on the city, book the rough-in, log the result, ready to invoice.
- **Warnings before it's late.** Applications coming due, permits about to expire, failed inspections and permits stuck with the city too long go to the top. You choose how many days' warning.
- **The daily list.** Each morning, what's late, due and booked goes to your Slack, Microsoft Teams or Discord channel.
- **Inspections on every phone.** A calendar link that techs add to Google Calendar, Apple Calendar or Outlook.
- **Files where the job is.** Attach permits, photos and inspection reports to each job.
- **The week and the Monday report.** Every inspection and deadline across all cities for the next two weeks, and a one-page report for the office meeting.
- **Cities.** Each city's permit portal link, phone number and notes in one place. Redtape never stores portal logins.

[Try the demo](https://amancollective.github.io/redtape/app/) with a made-up company. Changes stay in your browser tab.

**What it doesn't do.** Redtape doesn't log in to city portals or read permit status from them: someone updates the dates in Redtape. It doesn't sync with job software yet; you add jobs by hand. Everyone shares one team password.

## Install it

**On Render:** fork this repository, then in [Render](https://render.com) choose **New**, then **Blueprint**, and pick your fork. Once it's running, set `REDTAPE_PUBLIC_URL` to the address Render gave you, such as `https://redtape-abcd.onrender.com`, so the calendar link is right. Jobs and files are kept on a disk, which needs one of Render's paid plans. Sign in with the `REDTAPE_PASSWORD` that Render made for you, under **Environment**, and share it with your team.

**With Docker:**

```bash
docker build -t redtape .
docker run -d -p 8080:8080 -v redtape-data:/data \
  -e REDTAPE_PASSWORD='choose-a-long-password' \
  -e REDTAPE_PUBLIC_URL='https://redtape.your-company.com' \
  redtape
```

**On a computer in the office:** you need [Node.js](https://nodejs.org) 22 or newer.

```bash
git clone https://github.com/amancollective/redtape.git
cd redtape
npm start
```

Open [http://localhost:8080](http://localhost:8080). Without a password, Redtape only answers on that computer. To use it from phones, run it on a server with `REDTAPE_PASSWORD` set and HTTPS in front.

## First steps

1. In **Settings**, set your company name and time zone. Due dates and inspection times use it.
2. In **Cities**, add the cities you pull permits in, with their portal links.
3. Choose **New job**. Add the job, then its permit (with the date to apply by, or the date you applied) and its inspections as you book them.
4. When the city issues the permit, open the job and press **Today** next to **Issued on**. When an inspection is done, press **Passed** or **Failed**.

## How it decides the next step

Each open job gets one next step, in this order:

1. **A permit has expired:** renew it.
2. **An inspection failed:** fix it and rebook. This stays until a new inspection of the same kind is booked.
3. **An inspection date has passed with no result:** log the result.
4. **No permit applied for yet:** apply for it, by the date you set.
5. **The permit is with the city:** waiting on the city, with how many days. After the number of days you choose (10 to start with), it's flagged.
6. **The permit expires soon** (21 days to start with) and the final hasn't passed: renew it.
7. **An inspection is booked:** the inspection and when.
8. **An inspection has no date yet:** book it.
9. **The final has passed:** ready to close and invoice.
10. **Otherwise:** book the rough-in, or the final once the rough-in has passed.

Red means late, amber means waiting on the city, blue means due soon, and green means done.

## The daily list

In Slack, Microsoft Teams or Discord, make an incoming webhook for the channel you want (each app's help explains how; in Teams it's a Workflows webhook). Paste its address in **Settings**, choose the time and days, and press **Send a test list now**. Redtape only sends to Slack, Teams and Discord addresses. The list is sent once a day while Redtape is running; if it can't be sent, Settings says why.

## The inspection calendar

**Settings** has a calendar link. Add it in Google Calendar (**Other calendars**, **From URL**), Apple Calendar (**File**, **New Calendar Subscription**) or Outlook (**Add calendar**, **Subscribe from web**). Calendar apps refresh it every few hours, not instantly. Anyone with the link can see job names, addresses and inspection times, so share it only with your team. **Make a new link** stops the old one working.

## Settings

| Setting | What it does |
| --- | --- |
| `REDTAPE_PASSWORD` | The team password. Needed on any server. Without it, Redtape only answers on the computer it runs on. |
| `REDTAPE_PUBLIC_URL` | The address people use to reach Redtape, such as `https://redtape.your-company.com`, for the calendar link. |
| `REDTAPE_SECRET` | Optional. Signs sign-in cookies. Set a long random value so sign-ins survive restarts. |
| `REDTAPE_DATA_DIR` | Where jobs, files and settings are kept. Default `./data`. |
| `REDTAPE_TRUST_PROXY` | Set to `1` behind a proxy such as Render's. |
| `PORT`, `HOST` | Where to listen. Default `127.0.0.1:8080`; use `HOST=0.0.0.0` on a server. |

Everything is kept in the data folder: `redtape.json` (jobs and cities), `config.json` (settings, the webhook and the calendar link, readable only by the account running Redtape) and `files/`. Back up that folder. **Settings** also has a CSV download of all jobs.

## Making changes

```bash
npm test        # next steps, the week and report, the calendar feed, files, sign-in and the daily list
npm run build   # copy the rules into the demo after you change src/rules.js
```

See [CONTRIBUTING.md](CONTRIBUTING.md).

## Want help?

Redtape is made by **Aman Dudeja**. If you'd like it set up for your company, or a fractional CFO to look at the numbers behind your business, get in touch at **[amandudeja.com](https://amandudeja.com)**.

## Licence

Redtape is released under the [GNU Affero General Public Licence v3.0](LICENSE). You can use it and change it for free. If you change it and offer it to other people as a hosted service, you must share your changes under the same licence. We chose the AGPL so a tool that contractors rely on stays open, even when someone runs it for them as a service.

The fonts are under the SIL Open Font Licence (see [site/fonts](site/fonts/README.md)). The company, jobs and people in the demo are made up. Slack, Microsoft Teams, Discord, Google Calendar, Apple Calendar and Outlook are trademarks of their owners, and Redtape isn't connected with them. The Redtape name and logo identify this project; see [docs/brand.md](docs/brand.md) for how to use them.

## Contributing

Bug reports, ideas and fixes are welcome, especially from people running HVAC jobs. Start with [CONTRIBUTING.md](CONTRIBUTING.md).
