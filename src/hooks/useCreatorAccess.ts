import { useEffect, useState } from 'react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

type Approval = { isCreator: boolean; displayName: string | null };
export async function getCreatorApproval(userId: string): Promise<Approval> {
  const { data, error } = await supabase.from('kin_creators' as any)
    .select('display_name, active').eq('user_id', userId).maybeSingle();
  if (error) throw error;
  const row = data as { display_name?: string; active?: boolean } | null;
  return { isCreator: row?.active === true, displayName: row?.active === true ? row.display_name ?? null : null };
}

export function useCreatorAccess() {
  const { user, isLoading } = useAuth();
  const userId = user?.id ?? null;
  const [state, setState] = useState<Approval & { owner: string | null; loaded: boolean }>({
    owner: null, loaded: false, isCreator: false, displayName: null,
  });

  useEffect(() => {
    let live = true;
    let sequence = 0;
    const load = async () => {
      const token = ++sequence;
      if (!userId || isLoading) {
        if (live) setState({ owner: userId, loaded: !isLoading, isCreator: false, displayName: null });
        return;
      }
      try {
        const result = await getCreatorApproval(userId);
        if (live && token === sequence) setState({ owner: userId, loaded: true, ...result });
      } catch {
        if (live && token === sequence) setState({ owner: userId, loaded: true, isCreator: false, displayName: null });
      }
    };
    void load();
    // A formerly approved creator must not retain access indefinitely if
    // revoked. Refresh on return to the tab and while it remains open.
    const visible = () => { if (!document.hidden) void load(); };
    const timer = window.setInterval(visible, 60_000);
    window.addEventListener('focus', visible);
    document.addEventListener('visibilitychange', visible);
    return () => {
      live = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', visible);
      document.removeEventListener('visibilitychange', visible);
    };
  }, [userId, isLoading]);

  // Fail closed on account changes, even before React's next effect runs.
  const matches = state.owner === userId && state.loaded && !isLoading;
  const isCreator = Boolean(userId && matches && state.isCreator);
  return { isCreator, displayName: isCreator ? state.displayName : null, loading: !matches };
}
