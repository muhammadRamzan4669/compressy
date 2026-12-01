import { createClient } from "@supabase/supabase-js";
import { SUPABASE_URL } from "$app/env/private";
import { SUPABASE_SECRET_KEY } from "$app/env/private";

export const supabase = createClient(
  SUPABASE_URL,
  SUPABASE_SECRET_KEY
);
