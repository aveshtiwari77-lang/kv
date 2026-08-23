# Nesta Student — Partner Portal

A real, hosted web app (not a browser prototype) for education consultancy
partners to submit student leads, with a separate internal dashboard for
your team.

- `/partner` — the page you share with education consultancies. Any
  counsellor enters their consultancy's referral code, submits leads, and
  sees live status on their own leads only.
- `/admin` — your team's dashboard. Passcode-protected on the server (the
  passcode never ships to the browser), shows every lead from every
  partner, lets you update status, add internal notes, generate new
  partner codes, and export everything to CSV.

## Deploying this for real (about 10–15 minutes)

You don't need to write any code for this — just follow these steps.

### 1. Put this code on GitHub
- Create a new repository on [github.com](https://github.com) (private is fine).
- Upload this entire folder to it (GitHub's website lets you drag-and-drop
  files if you don't want to use git commands — look for "uploading an
  existing file" on a new repo's page).

### 2. Import it into Vercel
- Go to [vercel.com](https://vercel.com) and sign up/log in (free tier is enough to start).
- Click **Add New → Project**, then choose the GitHub repository you just created.
- Vercel will detect it's a Next.js app automatically. Click **Deploy**.
- After a minute or two, you'll get a live URL like `nesta-dashboard.vercel.app`.

At this point the site is live, but leads won't save yet — you need to add storage next.

### 3. Add Vercel KV (the database)
- In your new Vercel project, go to the **Storage** tab.
- Click **Create Database → KV** (it's on Vercel's free tier for light usage).
- Once created, click **Connect Project** and select this project.
- Vercel automatically adds the `KV_REST_API_URL` and `KV_REST_API_TOKEN`
  environment variables for you — you don't need to type these in yourself.

### 4. Set your admin passcode
- In the project, go to **Settings → Environment Variables**.
- Add a new variable: `ADMIN_PASSCODE` = (choose your own value, e.g. a
  proper password, not `nesta2026` from the earlier prototype).
- Save it.

### 5. Redeploy
- Go to the **Deployments** tab and click **Redeploy** on the latest
  deployment (this picks up the new environment variables).
- Once it finishes, your app is fully live:
  - Partner link: `https://your-project.vercel.app/partner`
  - Admin link: `https://your-project.vercel.app/admin`

### 6. (Optional) Add your own domain
- In **Settings → Domains**, add something like `partners.nestastudent.com`
  and follow Vercel's instructions to point your DNS at it. This step
  requires access to your domain's DNS settings (wherever you registered
  nestastudent.com).

## Generating partner codes

Once deployed, go to `/admin`, log in with your `ADMIN_PASSCODE`, open the
**Partners** tab, type a consultancy's name, and click **Generate code**.
Share the resulting code (e.g. `GLOBALEDU-4821`) directly with that
consultancy — they'll type it into `/partner` to get in. Any number of
counsellors at that consultancy can use the same code.

## Running it on your own computer first (optional)

If you want to test it before deploying, and you have Node.js installed:

```
npm install
npm run dev
```

Then open `http://localhost:3000/partner`. Without Vercel KV connected,
it automatically stores data in a local `.data/` folder instead, so you
can try everything out before it's live.

## What's different from the earlier prototype

- Runs as a real website with its own URL, not inside a Claude artifact frame.
- The admin passcode lives only on the server — it's never visible in the
  browser's code, unlike the earlier version.
- `/partner` and `/admin` are real, separate pages — no URL-parameter
  tricks needed to reach the admin screen.
- Data is stored in a real database (Vercel KV) instead of the artifact's
  shared browser storage.
