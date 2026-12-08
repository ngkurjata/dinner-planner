# Multi-family (parked)

Not live. Work-in-progress for letting other families sign up with their own data.

- `index.html` on this branch: sign-up, family setup (names), join by family code / ?join= link,
  per-family people, household-scoped sync (deletes saved as blanks so other families never see them).
- The database migration (households, household_members, household_id on dinner_kv, per-family RLS,
  create_household / join_household RPCs) was written but NOT applied. It must go in before this app version.
- Supabase "Confirm email" is on, and the built-in email sender only reaches project team members,
  so friends can't confirm sign-ups until auto-confirm is turned on or a real email sender (SMTP) is set up.
- Tested against the mock in this folder: two families stayed separate; a partner joined by link.
