// Gives a signed-in Funtok user short-lived permission to upload one video to ImageKit.
// The ImageKit private key stays here as a Supabase secret and never reaches the app.
const FUNTOK_URL = Deno.env.get('FUNTOK_SUPABASE_URL') || 'https://c--08cec620-36b7-4b26-bb0b-8d94174e40c4-prod.lovable.cloud';
const FUNTOK_KEY = Deno.env.get('FUNTOK_PUBLISHABLE_KEY') || 'sb_publishable_IbAYUNI_dZwqz9y7ZHV_2A_I2rcvgEd';
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, apikey, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });
const enc = new TextEncoder();

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { headers: cors });
  if (req.method !== 'POST') return json({ error: 'Use POST' }, 405);
  const auth = req.headers.get('Authorization') || '';
  if (!auth.startsWith('Bearer ')) return json({ error: 'Sign in first' }, 401);
  const who = await fetch(`${FUNTOK_URL}/auth/v1/user`, { headers: { apikey: FUNTOK_KEY, Authorization: auth } });
  if (!who.ok) return json({ error: 'Sign in first' }, 401);
  const user = await who.json() as { id?: string };
  if (!user.id) return json({ error: 'Sign in first' }, 401);

  const privateKey = Deno.env.get('IMAGEKIT_PRIVATE_KEY');
  const publicKey = Deno.env.get('IMAGEKIT_PUBLIC_KEY');
  if (!privateKey || !publicKey) return json({ error: 'Upload service is missing its ImageKit keys' }, 500);

  const token = crypto.randomUUID();
  const expire = Math.floor(Date.now() / 1000) + 30 * 60; // ImageKit allows under 1 hour
  const key = await crypto.subtle.importKey('raw', enc.encode(privateKey), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', key, enc.encode(token + expire)));
  const signature = Array.from(sig, (b) => b.toString(16).padStart(2, '0')).join('');
  return json({ token, expire, signature, publicKey, folder: '/funtok/videos', userId: user.id });
});
