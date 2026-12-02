// Reviewed, versioned trust anchor for the non-production Supabase project.
// Set qaProjectRef only after independently verifying the exact QA project ref.
// Keep null until that evidence is available; the harness then fails closed.
export const QA_PROJECT_REF = null;
// Pin the independently verified production ref here as well. Keep null until
// reviewed; environment variables are deliberately not trust anchors.
export const PRODUCTION_PROJECT_REF = null;
