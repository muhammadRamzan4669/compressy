import { defineEnvVars } from "@sveltejs/kit/env";

export const variables = defineEnvVars({
  DATABASE_URL: {},
  SUPABASE_URL: {},
  SUPABASE_SECRET_KEY: {},
});
