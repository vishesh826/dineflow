# Database tests

Runs the three migrations plus a 90-assertion suite (full order workflow, all three payment paths,
tenant isolation, plan limits, super admin) against a plain local Postgres 16, using small stubs for
Supabase's `auth`, `storage` and `realtime` schemas. Roles `anon` / `authenticated` / `service_role`
are used exactly as Supabase uses them, so Row Level Security is genuinely exercised.

```bash
createdb dftest
psql -d dftest -f supabase/tests/00_supabase_stub.sql
for f in 001_schema 002_storage_limits 003_billing; do psql -d dftest -f supabase/migrations/$f.sql; done
psql -d dftest -f supabase/tests/01_flow_and_isolation.sql | grep -E 'PASS|FAIL|ERROR'
```
Expect every line to be `PASS`. (Run against a scratch database, not a production Supabase project.)
