/** Sign-in problems in plain words, instead of Firebase's own messages. */
export const SAME_EMAIL_MESSAGE =
  "This email already has an account. Sign in the way you did before, such as Google or your email and password.";

const WORDS: Record<string, string> = {
  "invalid-credential": "That email and password don't match. If you joined with Google, use the Google button.",
  "wrong-password": "That email and password don't match. If you joined with Google, use the Google button.",
  "user-not-found": "That email and password don't match. If you joined with Google, use the Google button.",
  "invalid-login-credentials": "That email and password don't match. If you joined with Google, use the Google button.",
  "email-already-in-use": "This email already has an account. Sign in instead, or reset your password.",
  "account-exists-with-different-credential": SAME_EMAIL_MESSAGE,
  "weak-password": "Choose a longer password, with at least 6 characters.",
  "password-does-not-meet-requirements": "Choose a stronger password: longer, with letters and numbers.",
  "invalid-email": "Check the email address. It should look like you@example.com.",
  "missing-email": "Type your email address first.",
  "user-disabled": "This account is closed. Write to us if you think that is a mistake.",
  "too-many-requests": "Too many tries. Wait a few minutes, or reset your password.",
  "network-request-failed": "We couldn't reach the server. Check your connection, then try again.",
  "operation-not-allowed": "This way of signing in isn't available yet. Choose another one.",
  "configuration-not-found": "This way of signing in isn't available yet. Choose another one.",
  "unauthorized-domain": "Sign-in isn't open on this web address. Go to tankonomics.web.app.",
  "popup-blocked": "Your browser blocked the sign-in window. Allow pop-ups for this site, then try again.",
};

/** What to show, or "" when the person simply closed the window. */
export function authMessage(error: any): string {
  const code = String(error?.code || "").replace(/^auth\//, "");
  if (["popup-closed-by-user", "cancelled-popup-request", "user-cancelled", "no-auth-event"].includes(code)) return "";
  return WORDS[code] || "That didn't work. Try again in a moment.";
}
