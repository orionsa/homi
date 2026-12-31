# Runbook: Vercel paused the account

For the product owner. What happened on 2026-12-29, what to do if it happens again, and how to see it coming. The rules for new code are in [architecture.md, "Processor-time budget"](../architecture/architecture.md#processor-time-budget).

## What happened

- **What we saw:** Vercel paused the account at 130% of the free 4 hours a month of Fluid Active CPU. New deployments failed with "Account is blocked".
- **Most likely cause:** the timer in the database called the app about 2,280 times a day on each of two projects, production and test, and almost every call found nothing to do. This is worked out from the schedules. It wasn't confirmed in Vercel's usage page when this was written.
- **Why nobody noticed:** each schedule looked harmless by itself. Nobody added up the calls, no check failed, and the test project cost as much as production.
- **What changed:** the database asks whether there's anything to do before it calls the app (decision #110), and checks fail when a new schedule would bring the problem back (decision #111).

## Look now and then

Once a week, and a few days after a release that adds a job or a live update, open **Usage → Fluid Active CPU** in Vercel. Four hours a month is about 8 minutes a day for all projects together. If a normal day is above that, start with step 1 below; don't wait for the pause.

## If it happens again

1. **Find what used the time.** In Vercel's usage page, look at Fluid Active CPU by project, and by path if it's offered.
2. **Count the timer's calls.** In each Supabase project's SQL editor (it keeps about the last 6 hours):

   ```sql
   select date_trunc('hour', created) as hour, count(*) as calls
   from net._http_response
   group by 1
   order by 1;
   ```

   About 6 an hour in production is normal when nothing is due.
3. **If the timer is the cause, stop the job that calls too often.** Find its name in `select jobname, schedule from cron.job;`, then run `select cron.unschedule('<name>');`. Its work waits until it's scheduled again, by a new migration.
4. **Ask Vercel support to unpause the account.** It isn't expected to resume by itself.
5. **While it's paused,** the app is down and the `preview-protection` check can't pass, because Vercel builds no previews. Merging anyway means lifting that one required check, which only the product owner may decide, for one named pull request. Put it back straight after.
6. **After it's unpaused,** check in Vercel's **Deployments** that production runs the latest `main`, and deploy it if not.
