import { stripe } from "@better-auth/stripe";
import { betterAuth } from "better-auth";
import { nextCookies } from "better-auth/next-js";
import { Pool } from "pg";
import Stripe from "stripe";

// The one paid plan. Its price ($9.99/month) is set up in the Stripe
// dashboard; STRIPE_PRICE_ID points at it.
export const PLAN_NAME = "plus";

// The demo account graders sign in with. It always has paid access, and gets
// a button to try a test-mode Stripe checkout with fake cards.
export const DEMO_EMAIL = "demo@demo.com";

export const stripeClient = new Stripe(process.env.STRIPE_SECRET_KEY!);

// STRIPE_PRICE_ID can be the plan's price ID (price_...) or its product ID
// (prod_...). For a product ID, we use the product's default price, looked
// up from Stripe once and remembered.
let planPriceId: Promise<string> | undefined;
function getPlanPriceId() {
  planPriceId ??= (async () => {
    const id = process.env.STRIPE_PRICE_ID!;
    if (!id.startsWith("prod_")) {
      return id;
    }
    const product = await stripeClient.products.retrieve(id);
    const price = product.default_price;
    if (!price) {
      throw new Error(`Stripe product ${id} has no default price.`);
    }
    return typeof price === "string" ? price : price.id;
  })().catch((error) => {
    // Try again next time instead of remembering the failure.
    planPriceId = undefined;
    throw error;
  });
  return planPriceId;
}

// True while using Stripe test keys, where only fake cards work.
export const stripeTestMode =
  process.env.STRIPE_SECRET_KEY?.startsWith("sk_test_") ?? false;

// Test-mode Stripe settings for the demo account's practice checkout, so it
// keeps working with fake cards after the site switches to live keys. Uses
// STRIPE_DEMO_SECRET_KEY / STRIPE_DEMO_PRICE_ID when set, otherwise the main
// keys while they're still test keys. Never a live key, so the demo can't
// charge a real card.
function getDemoCheckout() {
  const usingDemoKeys = Boolean(process.env.STRIPE_DEMO_SECRET_KEY);
  const key = usingDemoKeys ? process.env.STRIPE_DEMO_SECRET_KEY : process.env.STRIPE_SECRET_KEY;
  const priceId = usingDemoKeys ? process.env.STRIPE_DEMO_PRICE_ID : process.env.STRIPE_PRICE_ID;
  if (!key?.startsWith("sk_test_") || !priceId) {
    return null;
  }
  return { client: new Stripe(key), priceId };
}
export const demoCheckout = getDemoCheckout();

// Connection to the Neon database at DATABASE_URL. Better Auth stores
// accounts, sessions and subscriptions here; the planner also uses it to
// remember which books it has picked for each user.
export const db = new Pool({ connectionString: process.env.DATABASE_URL });

// Server-side auth setup. Better Auth also reads BETTER_AUTH_SECRET and
// BETTER_AUTH_URL from the environment.
export const auth = betterAuth({
  database: db,
  emailAndPassword: {
    enabled: true,
  },
  plugins: [
    // Handles Stripe customers, checkout, the billing portal and webhooks.
    // Use a test-mode key (sk_test_...) to practice with fake cards.
    stripe({
      stripeClient,
      stripeWebhookSecret: process.env.STRIPE_WEBHOOK_SECRET ?? "",
      createCustomerOnSignUp: true,
      subscription: {
        enabled: true,
        plans: async () => [{ name: PLAN_NAME, priceId: await getPlanPriceId() }],
      },
    }),
    // Lets server code set the login cookie. Must be the last plugin.
    nextCookies(),
  ],
});
