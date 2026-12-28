import type { SupabaseClient } from "@supabase/supabase-js";

/** La fila propia completa. De los demás, `users` solo da nombre, teléfono y foto. */
export const fetchMyProfile = (supabase: SupabaseClient) => supabase.rpc("my_profile").maybeSingle<any>(); // sin tipar, como la lectura de la tabla: quien la usa la convierte a `User`.
