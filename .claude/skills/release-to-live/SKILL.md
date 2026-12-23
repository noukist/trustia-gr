---
name: release-to-live
description: Puts finished Trustia work on the live site in the right order - permission, rehearsal, database, Edge Function, merge, check on live, notes. Use when merging any pull request into master, running a migration on the live database, or deploying an Edge Function. Does not give permission to release.
---

# Release to live

A merge into `master` is a release: Vercel puts it on www.trustia.gr by itself.

## 1. Before anything

1. **Permission.** This skill gives none. Read `/release-plan.md` in the project memory: it says what may go live, what Stathi must see first, and the order. Always ask before something that costs money, deletes data or touches the owner's own account.
2. **Room.** Vercel's free plan allows 100 deployments a day, previews included. Every branch needs the `vercel.json` that switches them off for `claude/*`. Used up: wait, do not try again and again.
3. **One at a time.** If another thread is releasing, wait for it.

## 2. Rehearse

Merge the waiting branches into a local branch in the planned order, run `npm run check:all` on the result, and note how each conflict was solved. A green check on each branch alone does not show that they work together.

## 3. The order

1. **Edge Function first, if the migration makes a new kind of notification.** The old function would send it in the wrong form. Take the function from the branch that the release plan names, all its files, once: several branches change `send-notification-emails`, and the last one deployed wins.
2. **Migration.** The live code must already work with it. Stathi may have to confirm the step in the app and has about a minute, so say so just before. Never send it without them there if it asks.
3. **Look at the result**, not at "success": read back the new constraints, policies and rights.
4. **Merge**, and wait for the deployment to finish. The pull request's own text may say another order; then it wins.

If a step fails, stop there. Do not merge code whose migration did not run.

## 4. After

- Open the changed pages on https://www.trustia.gr, in Greek and English. Only look: no test bookings, no test people, no attack.
- Something is broken: go back first (Vercel, previous deployment), search for the reason after. A migration is not undone by going back, which is why the old code must work with it.
- Update `/release-plan.md` and the line in the master list (`/master-list.md` says where). Tell the threads that waited for it.
- Tell Stathi in one or two sentences what is different for a visitor, and what was not tested.
