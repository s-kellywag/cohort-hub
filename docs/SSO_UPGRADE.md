# Upgrade path: school single sign-on

Cohort Hub signs people in with an email one-time code, gated by an allowlist. If your
school lets you register an application with its identity provider (for example Microsoft
Entra ID or Google Workspace), you can add single sign-on and stop maintaining the allowlist
by hand.

## What changes

1. Register an OAuth/OIDC application in the school's tenant, restricted to that tenant only.
   Redirect URL: `https://<your-supabase-project>/auth/v1/callback`.
2. In Supabase > Authentication > Providers, enable the provider (Azure for Entra ID, Google
   for Workspace) with the client ID and secret. Keep the secret in Supabase, never in the repo.
3. Add a "Sign in with your school account" button on `/login` that calls
   `supabase.auth.signInWithOAuth`, and route the callback through `/auth/confirm`.
4. Keep the `ALLOWED_EMAIL_DOMAIN` check and the `on_auth_user_created` trigger: they still
   make sure only school addresses become members. With SSO you can switch the trigger to
   create a member for any address at the domain instead of only allowlisted ones.

## Why it is additive

Auth sits behind the `AuthAdapter` interface in `src/lib/auth/`. Row-level security keys off
`public.members`, not off how someone signed in, so no policy changes. The one-time code can
stay as a fallback for people whose school account is not ready yet.

## Check first

Whether your school account is allowed to register applications at all. Many schools restrict
this to IT staff; if so, the allowlist stays.
