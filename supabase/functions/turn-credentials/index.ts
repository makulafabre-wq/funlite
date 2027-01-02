// Gives a signed-in Streamy user short-lived relay (TURN) passes for Fire lives,
// so camera and sound connect even on mobile data where phones can't reach each other directly.
// The Cloudflare TURN key stays here as a Supabase secret and never reaches the app.
const FUNTOK_URL = Deno.env.get('FUNTOK_SUPABASE_URL') || 'https://c--08cec620-36b7-4b26-bb0b-8d94174e40c4-prod.lovable.cloud';
const FUNTOK_KEY = Deno.env.get('FUNTOK_PUBLISHABLE_KEY') || 'sb_publishable_IbAYUNI_dZwqz9y7ZHV_2A_I2rcvgEd';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'Sign in first' }, 401);
  const who = await fetch(`${FUNTOK_URL}/auth/v1/user`, { headers: { apikey: FUNTOK_KEY, Authorization: auth } });
  if (!who.ok) return json({ error: 'Sign in first' }, 401);

  const keyId = Deno.env.get('CLOUDFLARE_TURN_KEY_ID');
  const token = Deno.env.get('CLOUDFLARE_TURN_API_TOKEN');
  if (!keyId || !token) return json({ error: 'Relay is not set up' }, 500);
  const res = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${keyId}/credentials/generate-ice-servers`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ttl: 6 * 60 * 60 }),
  });
  if (!res.ok) return json({ error: 'Relay is busy' }, 502);
  const data = await res.json() as { iceServers?: unknown };
  const list = Array.isArray(data.iceServers) ? data.iceServers : data.iceServers ? [data.iceServers] : [];
  return json({ iceServers: list, ttl: 6 * 60 * 60 });
});
