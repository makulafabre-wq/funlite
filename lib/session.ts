import { useEffect, useState } from 'react';
import type { Session } from '@supabase/supabase-js';
import { supabase } from './supabase';

/**
 * The signed-in session, kept up to date. Every screen that uses this
 * refreshes by itself when someone signs in or out, so tabs that stay open
 * in the background never show an old account.
 */
export function useSession() {
  const [session, setSession] = useState<Session | null>(null);
  const [ready, setReady] = useState(!supabase);
  useEffect(() => {
    if (!supabase) return;
    let alive = true;
    void supabase.auth.getSession().then(({ data }) => {
      if (!alive) return;
      setSession(data.session);
      setReady(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      if (!alive) return;
      setSession(next);
      setReady(true);
    });
    return () => { alive = false; data.subscription.unsubscribe(); };
  }, []);
  return { session, userId: session?.user.id, ready };
}
