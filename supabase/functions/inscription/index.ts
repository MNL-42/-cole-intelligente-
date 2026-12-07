// Création de compte immédiate : le compte est confirmé tout de suite (pas d'e-mail de confirmation à attendre).
// La clé privée reste ici, côté serveur : elle n'est jamais envoyée au navigateur.
import { createClient } from 'npm:@supabase/supabase-js@2';

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const reply = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return reply({ code: 'methode' }, 405);
  let b: { email?: string; password?: string; full_name?: string };
  try { b = await req.json(); } catch { return reply({ code: 'requete_invalide' }, 400); }
  const email = String(b.email ?? '').trim().toLowerCase();
  const password = String(b.password ?? '');
  const full_name = String(b.full_name ?? '').trim().slice(0, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || email.length > 160) return reply({ code: 'email_invalide' }, 422);
  if (password.length < 8 || password.length > 72) return reply({ code: 'mot_de_passe_invalide' }, 422);
  if (full_name.length < 2) return reply({ code: 'nom_invalide' }, 422);
  const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await admin.auth.admin.createUser({ email, password, email_confirm: true, user_metadata: { full_name } });
  if (error) {
    if (/already|exists|registered/i.test(error.message)) return reply({ code: 'user_already_exists' }, 409);
    return reply({ code: 'creation_impossible' }, 400);
  }
  return reply({ ok: true });
});
