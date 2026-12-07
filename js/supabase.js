// Client Supabase : n'utilise que la clé publique. La sécurité repose sur les règles RLS de la base.
import { CONFIG } from '../config.js';

if (!window.supabase?.createClient) throw new Error('bibliotheque_supabase_absente');

export const db = window.supabase.createClient(CONFIG.supabaseUrl, CONFIG.supabaseKey, {
  auth: {
    flowType: 'pkce',
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: true,
    storageKey: 'ei.auth',
  },
  realtime: { params: { eventsPerSecond: 8 } },
  global: { headers: { 'x-client-info': `ecole-intelligente/${CONFIG.version}` } },
});

// Appel d'une fonction serveur (RPC) : renvoie les données ou lève l'erreur.
export async function rpc(name, args) {
  const { data, error } = await db.rpc(name, args);
  if (error) throw error;
  return data;
}
// Lecture d'une requête déjà construite : renvoie les données ou lève l'erreur.
export async function must(query) {
  const { data, error } = await query;
  if (error) throw error;
  return data;
}
