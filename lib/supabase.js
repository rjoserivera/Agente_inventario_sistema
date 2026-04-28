import { createClient } from '@supabase/supabase-js'

// Inicializamos el cliente Supabase con las variables de entorno
// Este archivo se importa desde api.js para todas las operaciones de BD
const supabaseUrl  = process.env.NEXT_PUBLIC_SUPABASE_URL
const supabaseKey  = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY

export const supabase = createClient(supabaseUrl, supabaseKey)
