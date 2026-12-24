// =============================================================
// app/api/checkout/route.ts
// =============================================================
// POST — Creates a Stripe Checkout Session for a professional
//        subscription payment.
//
// CALLED FROM
//   • Dashboard SubscriptionTab, "Pay" button (first payment and renewal)
//
// REQUEST BODY (JSON)
//   subscriptionId  — DB subscriptions.id (uuid)
//   professionalId  — DB professionals.id (uuid)
//   planLabel       — human-readable plan name for the line item
//   locale          — "el" | "en"
//
//   The amount is NOT accepted from the browser: it is read from the
//   subscription row, which only the database can write.
//
// RESPONSE
//   { url: string }  — Stripe Checkout page URL (redirect the user)
//
// WEBHOOK
//   checkout.session.completed → /api/webhooks/stripe updates
//   subscription.payment_status = 'verified'
// =============================================================

import { NextRequest, NextResponse } from "next/server";
import { getStripe }                  from "@/lib/stripe";
import { createClient }               from "@/lib/supabase/server";
import { PAYMENTS_DEMO }              from "@/lib/payments";

// Auth-only endpoint — must be logged in
export async function POST(req: NextRequest) {
  try {
    const supabase = await createClient();

    // ── Verify auth ─────────────────────────────────────────
    const { data: { user } } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    // ── Parse body ───────────────────────────────────────────
    const body = await req.json() as {
      subscriptionId: string;
      professionalId: string;
      planLabel:      string;
      locale:         string;
    };

    const { subscriptionId, professionalId, planLabel, locale } = body;

    if (!subscriptionId || !professionalId) {
      return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
    }

    // ── Verify the subscription belongs to this user ─────────
    const { data: sub } = await supabase
      .from("subscriptions")
      .select("id, professional_id, payment_status, billing_plan, total_amount")
      .eq("id",              subscriptionId)
      .eq("professional_id", professionalId)
      .single();

    if (!sub) {
      return NextResponse.json({ error: "Subscription not found" }, { status: 404 });
    }

    // Don't re-charge an already-verified subscription
    if (sub.payment_status === "verified") {
      return NextResponse.json({ error: "Already paid" }, { status: 409 });
    }

    const amountEuros = Number(sub.total_amount);
    if (!(amountEuros > 0)) {
      return NextResponse.json({ error: "Invalid amount" }, { status: 409 });
    }

    // Card payments are not set up on this server: say so, instead of a
    // general error, so that the button can explain it. Without the webhook
    // secret Stripe would take the money but the site would never hear of
    // it, so both are required. While the site is a demo nothing is ever
    // charged, whatever keys the server has.
    if (PAYMENTS_DEMO || !process.env.STRIPE_SECRET_KEY || !process.env.STRIPE_WEBHOOK_SECRET) {
      return NextResponse.json({ error: "payments_unavailable" }, { status: 503 });
    }

    // ── Build the base URL from the request origin ────────────
    const origin = req.headers.get("origin") ?? "https://www.trustia.gr";
    const localePrefix = locale === "en" ? "/en" : "";

    // ── Create Stripe Checkout Session ───────────────────────
    const session = await getStripe().checkout.sessions.create({
      mode:    "payment",          // One-time payment (not recurring subscription)
      currency: "eur",

      line_items: [
        {
          quantity: 1,
          price_data: {
            currency:    "eur",
            unit_amount: Math.round(amountEuros * 100), // Stripe works in cents
            product_data: {
              name: `Trustia.gr — ${planLabel}`,
              description:
                locale === "en"
                  ? "Professional listing subscription — no commission, keep 100% of earnings."
                  : "Συνδρομή επαγγελματία — μηδέν προμήθεια, κρατάτε το 100% των εισπράξεων.",
            },
          },
        },
      ],

      // Metadata passed back in the webhook so we know which subscription to update
      metadata: {
        subscription_id:  subscriptionId,
        professional_id:  professionalId,
        user_id:          user.id,
        // What is being paid for. The plan can still be changed in another
        // tab while this payment page is open, so the webhook trusts this.
        billing_plan:     sub.billing_plan,
      },

      // Greek language on the Stripe-hosted page
      locale: locale === "el" ? "el" : "en",

      // ── Redirect URLs ────────────────────────────────────
      // The subscription tab shows a message for each outcome.
      success_url: `${origin}${localePrefix}/dashboard?tab=subscription&payment=success`,
      cancel_url:  `${origin}${localePrefix}/dashboard?tab=subscription&payment=cancelled`,

      // Pre-fill customer email so they don't have to type it again
      customer_email: user.email ?? undefined,
    });

    // The session id is stored by the webhook, with the service client:
    // users have no right to change their own subscription row.
    return NextResponse.json({ url: session.url });
  } catch (err) {
    console.error("[api/checkout] error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
