---
name: review-a-page
description: Reviews Trustia pages as visitor, customer, professional and admin, on phone and computer, in Greek and English, with pictures and a list of faults. Use after changing how a page looks or behaves, before showing it to Stathi, and when asked to check, audit or find bugs on pages.
---

# Review a page

Needs the running copy: skill `test-on-a-copy`, `site.sh up`.

## 1. Let the machine look first

```bash
node .claude/skills/review-a-page/scripts/look.mjs /services "/dashboard?tab=bookings" --as visitor,pro --lang el,en
```

People: visitor, customer, customer2, pro (full calendar), pro2 (picks a date), pro3 (contact only), newcomer (an account and nothing else), admin. `--dark` when the dark theme is on the branch. It lists errors, sideways scrolling, fields without a name, small buttons, Greek left on English pages and the plural in Greek texts, and saves pictures.

Open only the pictures you need, phone first. Each one costs tokens; a page that looks the same for two people needs one.

## 2. Then be the person

For each role ask what they came to do, and do it to the end by clicking, not by reading the code:

- **Visitor**: finds someone, wants the phone number. What stops them, and does the page say why?
- **Customer**: asks for a job, waits, is refused, changes their mind, leaves a review.
- **Professional**: on a phone, between two jobs, one thumb. Sees a new request and answers it.
- **Admin**: finds one person among a thousand, and can undo a mistake.

At every step try: nothing there yet, a very long name, a double press, no internet, the back button, an expired session. Every button shows that it is working, then success or failure. A failure that says nothing is the fault found most often here.

## 3. Write down

One line per fault, worst first: who, what they did, what happened, what should happen, `file:line`. Check that it is not already known: `/page-audit.md` and `/master-list.md` in the project memory, and the open pull requests. A fault that opens other people's data never goes into this public repository: report it in the thread.

Say which pages, roles and sizes you did not look at. Fix what is small and clear, add a story for it, and ask about the rest once, together.
