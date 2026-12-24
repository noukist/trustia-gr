# Who pays what

The rules behind migrations 125 and 126. Ordinary cases follow a rule. Exceptions are decided by a person, are written down, and can be undone.

## The price of one payment

1. **Start with the list price.** Today's, or the one the member keeps from an earlier day, whichever is lower. With migration 163, somebody with trades in several price groups pays the sum of those groups, each by this rule.
2. **Take off the personal discount**, if there is one. Both apply together.
3. **A free place costs nothing.** While it lasts there is nothing to pay and nothing to choose.

The free start (6 months, 12 for the first 150) stays as it is for everybody.

## The introductory price

- Today's prices are introductory. It is said on the price page, on the last step of the registration, and in the message 30 days, 7 days and 1 day before the end (migration 173). No crossed-out "normal" price: none has been decided.
- It may change at a renewal, never during a period that is paid. The first payment after the free months is the price they saw when they chose the plan.
- Whoever keeps a price, or has a discount, reads that instead.

## The plans

- 6 or 12 months, 12 chosen from the start (migration 172). Whoever has the old plan of 3 months (`monthly` in the database) keeps its price and months, may pay it, and renews with 6 or 12.

## The locked price: the first 100 who pay

- A place is taken when a payment above €0 is confirmed. Registering, the free start and a free place take none. Made-up professionals never count.
- What is kept is the price the member saw when they chose that plan, for every plan.
- A place that was taken stays taken, also when the member leaves. Only a refund of the only payment gives it back.
- A payment that is taken back (failed or refunded) takes its months back too. Paid renewals behind it move forward and keep their full length.
- Setting: `locked_price_places` (100). Whoever was a founding member under the old rule (first 50 to register) keeps that promise and holds a place.
- Wording: "for as long as Trustia runs and you renew", never "for life".

## Personal deals

- Free, or 1 to 99% off. One at a time; a new one replaces the old one.
- For some months, or without an end. The screen starts with one year, because giving more is easier than taking back.
- The time counts from the end of what the member already has. "One year free" to somebody with 10 free months left means 22 months.
- A discount applies to every period that starts before its end.
- Stopping a free place leaves 30 days to choose a plan. Stopping a discount counts from the next payment.
- A deal has no effect on search order, reviews or badges, and visitors never see it.
- The member sees the deal, never the reason.

## Late

| When | What happens |
|---|---|
| 30, 7 and 1 day before the end | The member gets a message |
| The end, and 7 days after | Still visible, same price. Setting: `grace_period_days` |
| After that | The profile leaves the search. The locked price and the discount **pause**, they do not end. The member can ask to keep them with one press, and the case waits for a person |
| "Keep the price" | Same price again, visible again, 30 days to renew |
| "Not this time" | Today's price. It can still be changed later |

Nobody loses a price for ever by a rule, also not after a year away.

A deal with an end date still ends on that date. A pause does not move it.

## Who decides

| Right | May |
|---|---|
| `deals.forgive` | Keep the price of somebody up to 30 days late. Setting: `helper_forgive_days` |
| `deals.give` | That without a limit, and give, change or stop deals |

Global admins have both. Nobody decides about their own profile, not even a Global admin. Every decision needs a few words of reason and is in the history with who and when.

## A deleted account

The deals and their reasons go. The history keeps what was decided and when, without the name and the reason. A place that was taken stays taken.
