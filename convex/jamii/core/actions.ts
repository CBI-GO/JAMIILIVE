/** What a security record is called on the screen. */
const ACTION_TEXT: Record<string, string> = {
  "auth.new_device": "New device signed in", "auth.logout": "Signed out", "auth.device_signed_out": "A device was signed out",
  "auth.signed_out_others": "All other devices signed out", "auth.2fa_on": "Two-step login turned on", "auth.2fa_off": "Two-step login turned off",
  "auth.pin_change": "PIN changed", "client.freeze": "Account frozen", "client.unfreeze": "Account unfrozen", "admin.granted": "Admin access given",
  "google.link": "Google sign-in linked", "google.unlink": "Google sign-in removed",
  "auth.pin_failed": "Wrong PIN typed at sign-in", "auth.pin_locked": "Sign-in locked after 5 wrong PINs", "auth.recovery_codes_new": "New recovery codes made",
  "auth.recovery_used": "Signed in with a recovery code", "auth.recovery_failed": "Wrong recovery code typed", "auth.appeal": "Appeal sent to support",
};
/** Never a code like "wallet.send": a record without words here still reads as a sentence. */
export const actionText = (action: string): string => {
  const t = ACTION_TEXT[action] ?? action.split(".").slice(-1)[0].replace(/_/g, " ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};
