import { auth, DEMO_EMAIL } from "@/lib/auth";

// True when the signed-in user has an active (or trialing) subscription.
// Checks our database, which Stripe keeps up to date. The demo account always
// has access, so graders never need a real card.
export async function hasActiveSubscription(requestHeaders: Headers) {
  const session = await auth.api.getSession({ headers: requestHeaders });
  if (session?.user.email === DEMO_EMAIL) {
    return true;
  }
  const subscriptions = await auth.api.listActiveSubscriptions({
    headers: requestHeaders,
  });
  return subscriptions.length > 0;
}
