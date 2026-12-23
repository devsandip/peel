/** Pre-registered native public-client callbacks. No account or entitlement authority. */
export const CLOUD_NATIVE_CALLBACKS = Object.freeze([
  "com.peelnotes.desktop:/auth/callback",
  "app.synkies.iphone:/auth/callback",
  "app.synkies.iphone.dogfood:/auth/callback",
] as const);
