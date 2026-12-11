# Deploying your own copy

Generic steps for Supabase (database and auth) and Vercel (hosting). Any Next.js host works.

## 1. Supabase

1. Create a project. Note the project URL, the anon (public) key and the service-role key.
2. Apply the schema: either `supabase link --project-ref <your-ref>` then `supabase db push`,
   or paste each file in `supabase/migrations/` into the SQL editor, in order.
   Do **not** load `supabase/seed.sql` into a real project: it is the demo cohort.
3. Authentication > Providers > Email: enable email sign-in. Set the one-time code length to
   6 and use the template in `supabase/templates/sign-in-code.html` for the "Magic link" email,
   so it carries `{{ .Token }}` (the code) rather than a link.
4. Authentication > URL configuration: site URL = your app URL; add `<app URL>/auth/confirm`.
5. Authentication > SMTP: use a real sender on a domain you control. The built-in sender is
   rate-limited and meant for testing.

## 2. Configure the app

Set these in your host's environment settings (never commit them):

| Variable | Value |
|---|---|
| `ALLOWED_EMAIL_DOMAIN` | your members' email domain, e.g. `school.example` |
| `NEXT_PUBLIC_SUPABASE_URL` | project URL |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | anon key |
| `SUPABASE_SERVICE_ROLE_KEY` | service-role key (server only) |
| `NEXT_PUBLIC_SITE_URL` | your app URL |
| `EMAIL_PROVIDER`, `RESEND_API_KEY`, `EMAIL_FROM` | optional, for session invites and notices |
| `STAGING_SIGNIN_EMAIL_DOMAIN` | optional, staging only: a second sign-in domain for test accounts (ignored when `VERCEL_ENV=production`) |

Edit `src/config/site.ts` (name, cohort name, colors, logo, time zone) and replace
`public/logo.svg`.

## 3. Vercel

Import the repository, set the variables above for Production (and Preview if you use it),
and deploy. Node 24 (`engines` in `package.json`).

## 4. First admin

```bash
BOOTSTRAP_ADMIN_EMAIL=you@school.example npm run seed:admin   # reads .env.local for the keys
```

Sign in at `/login` with that address and the code from your inbox. To serve more than one
cohort, make this account the hub owner and add cohorts as in
[MULTI_COHORT.md](MULTI_COHORT.md#adding-a-cohort). Then:

- **Add members:** Admin > Add members, paste addresses (only the allowed domain is accepted).
- **Make someone an admin:** Admin > Members.
- **Links and LMS feed:** Admin > Links & LMS.
- **Switch modules on or off:** Admin > Pages & visibility.

## Updating

Apply new migrations **before** deploying code that needs them; new code against an old schema
fails. Migrations are idempotent and safe to re-run.

## Troubleshooting sign-in

`npm run diagnose:login <address>` runs the real send path for one address (it sends a code)
and prints Supabase's result and config checks. Admin > Login diagnostics helps from the browser.
