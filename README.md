# Dinner Planner

Family dinner planner: pick dinners for the next 7 days, keep the grocery list, track freezer and fridge protein, and get reminders to pull meat to thaw.

- Open on a phone and install it (Chrome: ⋮ → Install app; iPhone Safari: Share → Add to Home Screen).
- Sign in once with the family login. Everyone shares the same data, live.
- Data lives in Supabase (`dinner_kv` table), readable only by emails in `dinner_members`.
