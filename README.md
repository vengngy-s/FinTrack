# MyFinance – Personal Finance & Expense Tracker

A multi-user web app for tracking income, expenses and savings in **USD**, with an Excel-style expense table and an Excel import wizard.

- **Frontend:** React + TypeScript + Vite + Tailwind CSS (shadcn-style components), hosted free on **GitHub Pages**
- **Backend:** **Supabase** (PostgreSQL + Auth), free plan
- **Security:** every table uses Row Level Security, so each user can only ever see and change their own records

**Features:** login and registration · Money In (with recurring salary) · Money Out in your Excel layout · Savings · Transactions · Dashboard with period filters and 6 charts · Budget Management with alerts · Financial Analytics (descriptive statistics, category analysis, period comparison, insights) · Excel import and export · light/dark theme · installable phone app.

### Light / dark theme and phone app
- **Theme:** switch between **Light**, **Dark** and **System** at the bottom of the sidebar (or in **Settings → Appearance & app**). *System* follows your phone or computer setting. The choice is saved on each device.
- **Install on your phone:** MyFinance is an installable web app (PWA). Nothing goes through the App Store or Google Play.
  - **iPhone (Safari):** tap **Share** → **Add to Home Screen** → **Add**.
  - **Android (Chrome):** tap **⋮** → **Install app**. Or tap **Install app** in the sidebar.
  - **Computer (Chrome/Edge):** click the install icon in the address bar.
  The installed app opens full-screen and updates itself after each deploy. Only the app’s own files are cached on the device. Your financial data always comes live from Supabase.

### Daily expense reminders
Each user picks morning / afternoon / evening times in **Settings → Daily reminders** (defaults 8:00 · 12:30 · 20:00) and turns them on per device. A reminder is skipped when an expense was already recorded since the previous one. One-time setup is in [step 11](#11-set-up-daily-reminders-once).

---

## Contents
1. [Install on your computer](#1-install-on-your-computer)
2. [Create the Supabase project](#2-create-the-supabase-project)
3. [Run it locally](#3-run-it-locally)
4. [Put it online with GitHub Pages](#4-put-it-online-with-github-pages)
5. [Import your existing Excel records](#5-import-your-existing-excel-records)
6. [Check that users are isolated](#6-check-that-users-are-isolated)
7. [Free-tier limits](#7-free-tier-limits)
8. [How the numbers are calculated](#8-how-the-numbers-are-calculated)
9. [Project structure](#9-project-structure)
10. [Troubleshooting](#10-troubleshooting)
11. [Set up daily reminders (once)](#11-set-up-daily-reminders-once)

---

## 1. Install on your computer

You need **Node.js 20 or newer** and **Git** (you already have both from RunLedger).

**1. Get the code** from GitHub. In PowerShell:

```powershell
cd D:\Projects
git clone https://github.com/vengngy-s/FinTrack.git
cd FinTrack
```

If you already have a copy, run `git pull` inside it first, so it matches GitHub.

**2. Install the packages** (1–3 minutes):

```powershell
npm install
```

Yellow warnings are normal. If npm can’t download `xlsx` from `cdn.sheetjs.com`, see [Troubleshooting](#10-troubleshooting).

**3. Run the tests:**

```powershell
npm test
```

You should see **`Tests  48 passed (48)`**.

---

## 2. Create the Supabase project

> ⚠️ The Supabase free plan allows **2 active projects**. If you already have two (for example RunLedger and another one), pause one first, or use a second free organization.

1. Go to **https://supabase.com/dashboard** → **New project**.
   - Name: `myfinance`
   - Database password: choose a strong one and save it somewhere safe
   - Region: **Southeast Asia (Singapore)** is closest to Cambodia
2. Wait until the project is ready (about 2 minutes).
3. Open **SQL Editor** → **+ New query**.
4. Open `supabase/migrations/001_initial_schema.sql` from this folder in Notepad, copy **everything**, and paste it into the editor.
5. Click **Run**. You should see *“Success. No rows returned”*.

This creates every table, the security rules (RLS), and the default categories that each new user gets automatically.

6. Open **Project Settings → API** (on newer dashboards: **Project Settings → API Keys**) and copy:
   - **Project URL**, like `https://abcdxyz.supabase.co`
   - the **anon / public** key (newer dashboards call it the **Publishable key**)

> 🔒 Never use the **service_role** or **secret** key in this app. It bypasses all security rules.

7. Open **Authentication → URL Configuration** and set:
   - **Site URL:** `http://localhost:5173` for now (you’ll change it in step 4)
   - **Redirect URLs:** add `http://localhost:5173/**`

### Email confirmation
By default, Supabase asks new users to confirm their email. The built-in email sender only allows a few emails per hour, which is fine for personal use. If you get *“Email rate limit exceeded”*, wait an hour, or connect a free SMTP service (Resend or Brevo) under **Authentication → Emails → SMTP Settings**.

---

## 3. Run it locally

**1. Create your settings file:**

```powershell
Copy-Item .env.example .env.local
notepad .env.local
```

Paste your **Project URL** and **anon key**, then save:

```
VITE_SUPABASE_URL=https://abcdxyz.supabase.co
VITE_SUPABASE_ANON_KEY=eyJhbGciOi...
```

`.env.local` is in `.gitignore`, so it is never uploaded to GitHub.

**2. Start the app:**

```powershell
npm run dev
```

Open **http://localhost:5173**, click **Create an account**, and register. After confirming your email, log in. You should see the dashboard with $0.00 totals.

Stop the app with **Ctrl + C**.

---

## 4. Put it online with GitHub Pages

### A–B. Code on GitHub
The code lives in the **public** repository **https://github.com/vengngy-s/FinTrack**. GitHub Pages is free only for public repositories. Your **code** is public, but your **data** stays private in Supabase behind RLS.

Claude pushes changes there directly. If you change code on your own computer, run `git pull` first and `git push` afterwards.

### C. Add your Supabase details as secrets
In the repository: **Settings → Secrets and variables → Actions → New repository secret**. Add two secrets:

| Name | Value |
|---|---|
| `VITE_SUPABASE_URL` | your Project URL |
| `VITE_SUPABASE_ANON_KEY` | your anon / publishable key |

### D. Turn on GitHub Pages
**Settings → Pages → Build and deployment → Source: GitHub Actions**.

Then open the **Actions** tab, choose **Deploy to GitHub Pages**, and click **Run workflow** (or just push again). After 1–2 minutes your app is live at:

**https://vengngy-s.github.io/FinTrack/**

Every `git push` to `main` runs the tests, builds the app and redeploys it automatically.

### E. Point Supabase at the live site
In Supabase → **Authentication → URL Configuration**:
- **Site URL:** `https://vengngy-s.github.io/FinTrack/`
- **Redirect URLs:** add `https://vengngy-s.github.io/FinTrack/**` (keep the localhost one)

This makes confirmation and password-reset emails open the live app.

> Password-reset links work only in the **same browser** where you asked for them (this is how Supabase’s secure PKCE flow works).

---

## 5. Import your existing Excel records

Open **Excel Import / Export** in the sidebar.

1. **Upload:** drag in one or more `.xlsx`, `.xls` or `.csv` files, then pick the file and worksheet.
2. **Preview:** check the first 20 rows. The header row is found automatically, even below a title row. Change it if needed.
3. **Map columns:** columns like *Shopping*, *Food - Work* and *Skin-care* are matched to your categories automatically. You can also:
   - map a column to a different category,
   - create a **new category** from an unknown column,
   - choose whether dates like `01/12/2026` are **day-first** or **month-first**.
   The **No.** column is ignored, and **Total** is only used to check your sums.
4. **Validate:** you’ll see invalid rows (missing or wrong dates, text in amount cells, negative values, non-USD amounts like `4000៛`), possible duplicates, and rows whose Total doesn’t match the categories. You decide whether to:
   - **skip duplicates** or import them anyway,
   - **exclude** mismatched rows or **recalculate** their total from the categories.
   Original values are never changed silently.
5. **Summary:** check the counts and total amount.
6. **Confirm:** everything is saved in **one database transaction**, so either the whole import is saved or none of it.

Every import appears in **Import history**, where **Undo** removes exactly the records from that import. Importing the same file twice is safe: with *Skip duplicates*, the second import adds nothing.

### Export
On the same page, **Export to Excel** downloads a full report (Summary, Analytics, Expenses, Income, Savings, Budgets), all expenses, one month or year of expenses, income, savings, budgets, or an analytics summary for any period. Money is exported as USD numbers and dates as real Excel dates. Exported expense files can be imported again.

---

## 6. Check that users are isolated

The security rules were tested automatically with two users (41 checks: each user sees only their own data, can’t write into another user’s records or categories, anonymous visitors see nothing, and deleting an account removes only that user’s data). To check on your live site:

1. Register **User A**, add an income, an expense and a savings record.
2. Log out, register **User B** with another email.
3. User B should see **$0.00** everywhere and an empty Transactions page.
4. In Supabase → **Table Editor → expense_entries**, you (as the project owner) can see both users’ rows, each with its own `user_id`.

---

## 7. Free-tier limits

| Service | Free limit | What it means for you |
|---|---|---|
| Supabase database | 500 MB per project | Years of personal records. One expense row is under 1 KB. |
| Supabase auth | 50,000 monthly active users | More than enough. |
| Supabase egress | 5 GB per month | Fine for personal use. |
| Supabase projects | 2 active projects | Pause an old one if you need room. |
| **Supabase pausing** | **Paused after 1 week with low activity** | Data is kept. Click **Restore** in the dashboard. Using the app at least weekly prevents it. |
| Supabase backups | No automatic backups on Free | Use **Settings → Export personal data** now and then. It downloads everything as one Excel file. |
| Supabase emails | A few auth emails per hour | Use free SMTP (Resend/Brevo) if you invite other users. |
| GitHub Pages | Public repo, 1 GB site, about 100 GB bandwidth per month | The app is about 1 MB. |
| GitHub Actions | Free for public repositories | Each deploy takes about 1–2 minutes. |

Nothing in this app needs a paid plan.

---

## 8. How the numbers are calculated

All amounts are **USD**, shown as `$1,250.00`. Internally, money is handled in whole cents, so there are no rounding errors.

| Figure | Rule |
|---|---|
| Total Income | Sum of all income records |
| Total Expenses | Sum of all expense amounts |
| Savings Balance | Contributions − withdrawals |
| Available Balance | Opening balance + income − expenses − contributions + withdrawals |
| Savings Rate | Contributions ÷ income × 100, or **N/A** when income is $0 |

Savings contributions and withdrawals are **transfers**. They are never counted as income or expenses.

| Dashboard card | Rule |
|---|---|
| Total Income / Total Expenses / Savings Rate | For the selected period |
| Total Savings / Available Balance | The balance at the end of the period (or today, if the period hasn’t ended) |
| Remaining Monthly Budget | Budget − spending for the current month. The overall limit is used if set, otherwise the sum of category budgets. |

**Budget alerts:** below 70% normal · 70–89% approaching · 90–99% almost reached · 100%+ exceeded. A budget never blocks you from recording expenses.

**Statistics (Financial Analytics):**
- Every row states its **observation unit**: one transaction (a category amount), one record, one day’s total, one month’s total, one year’s total, or one income record.
- Days and months **without records are not counted as $0**.
- Quartiles use linear interpolation, the same as Excel `QUARTILE.INC`. Variance and standard deviation are **sample** statistics (n − 1), shown as N/A for a single observation.
- Percentage change is **N/A** when the earlier period is $0.
- Insights are generated only from your own data. The previous period has the same length and comes immediately before the selected one.

- **Opening balance** (Settings): cash you had before your first record. It’s included in Available Balance.
- **Savings overdraft:** by default, a withdrawal can’t make your savings balance negative on any date. You can allow it in Settings.
- **Recurring salary:** set it up in *Money In → Recurring salary*. Each month you’ll be asked to **confirm** (or skip) the record. Nothing is created automatically.
- **Several purchases in one cell:** in the expense form, type `2+1.5` to record $3.50. You can also add several records for the same date.

---

## 9. Project structure

```
myfinance/
├─ .github/workflows/deploy.yml     Test, build and deploy to GitHub Pages
├─ supabase/migrations/
│  └─ 001_initial_schema.sql        Tables, constraints, indexes, RLS, functions
├─ src/
│  ├─ lib/
│  │  ├─ api.ts                     Every database call
│  │  ├─ money.ts, dates.ts         USD formatting and parsing, calendar dates
│  │  ├─ finance.ts                 Balance and savings-rate rules
│  │  ├─ excel/                     Excel reading, column mapping, validation, duplicates
│  │  └─ *.test.ts                  Automated tests
│  ├─ pages/                        One file per page
│  ├─ features/ImportWizard.tsx     The 6-step Excel import
│  └─ components/                   Layout, UI building blocks, category manager
├─ .env.example                     Template for your Supabase settings
└─ vite.config.ts                   Base path for GitHub Pages
```

### Database (summary)
| Table | Purpose |
|---|---|
| `profiles` | Name, email, date format, opening balance, overdraft setting |
| `income_categories`, `expense_categories` | Each user’s own categories (14 expense defaults + Salary and Other Income) |
| `income_transactions`, `recurring_incomes` | Money In, and the monthly salary templates |
| `expense_entries` | One row of the Excel-style table (date and remark) |
| `expense_transactions` | One category amount inside a row (normalized storage) |
| `savings_transactions` | Contributions and withdrawals |
| `monthly_budgets`, `default_budgets` | Budgets per month (overall + per category), and default amounts |
| `import_history` | One row per Excel import (enables Undo) |

Categories used by past records can’t be deleted, only deactivated, so your history always stays correct.

### Useful commands
| Command | What it does |
|---|---|
| `npm run dev` | Run locally at http://localhost:5173 |
| `npm test` | Run the automated tests |
| `npm run build` | Production build into `dist/` |

---

## 10. Troubleshooting

| What you see | What to do |
|---|---|
| “MyFinance needs configuration” | `.env.local` is missing or wrong (locally), or the GitHub secrets are missing (online). Fix them, then restart `npm run dev` or re-run the workflow. |
| `npm install` fails on `xlsx` | Your network blocks `cdn.sheetjs.com`. Run `npm install xlsx@0.18.5` instead. It works the same way, but it’s an older version. |
| “Email not confirmed” | Open the confirmation email. On the login page you can send it again. |
| A confirmation or reset link opens localhost | Update the Site URL and Redirect URLs (step 4E). |
| “Link expired” on password reset | Request a new link and open it in the same browser. |
| The site shows 404 | Check **Settings → Pages → Source = GitHub Actions**, and that the latest workflow run is green. |
| Error when running the SQL | Make sure you pasted the whole file, into a **new, empty** project. |
| Everything stopped working after a quiet week | The Supabase project was paused. Click **Restore project** in the Supabase dashboard. |

---

## 11. Set up daily reminders (once)

Reminders are real push notifications, sent by a small Supabase **Edge Function** that the database scheduler runs every 5 minutes. Everything is on the free plan. The keys for signing notifications are created automatically and stored only inside Supabase.

**1. Create the tables.** In Supabase → **SQL Editor** → **New query**, paste all of `supabase/migrations/002_reminders.sql` and click **Run**.

**2. Create the function.**
1. Open **Edge Functions** → **Deploy a new function** → **Via Editor**.
2. Name it exactly `send-reminders`.
3. Replace the example code with all of `supabase/functions/send-reminders/index.ts`, then click **Deploy function**.
4. Open the function's **Details** (or Settings) and turn **off** “Enforce JWT verification” (it may be called “Verify JWT”). Save.
   This is safe: the scheduler needs to call it without a login. A call only sends reminders that are already due, each one only once. Test notifications still check the user's login.

**3. Start the schedule.** In **SQL Editor**, run `supabase/migrations/003_schedule_reminders.sql`.

**4. Turn reminders on.** In the app, open **Settings → Daily reminders** → **Turn on reminders**, allow notifications, then tap **Send test**.
- **iPhone / iPad:** first add MyFinance to the Home Screen and open it from there (iOS 16.4 or later).
- **Android / computer:** Chrome or Edge.

**Checking it:** **Integrations → Cron** shows the `myfinance-reminders` job and its runs, and **Edge Functions → send-reminders → Logs** shows each run, e.g. `{"due":1,"sent":1}`.

**To stop all reminders:** run `select cron.unschedule('myfinance-reminders');` in SQL Editor.
