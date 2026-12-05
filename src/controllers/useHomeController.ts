import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../models/apiClient';
import type { AgendaEvent, AppBootstrap, JournalPost, Message, Post, TeamTask } from '../models/types';

export interface HomeData {
  lean_view: boolean;
  office_stats?: {
    pend_accueil: string;
    pend_communication: string;
    avg: string;
    new7: string;
    new7_sub: string;
    vote: string;
    vote_sub: string;
  };
  upcoming_events: AgendaEvent[];
  pending_tasks?: TeamTask[];
  recent_journal?: JournalPost[];
  open_questions?: Post[];
  my_groups?: Array<{ id: number; name: string; goal: string; deadline: string; members_count: number }>;
  recent_messages?: Message[];
  subject_counts?: Record<number, number>;
}

export function useHomeController(bootstrap: AppBootstrap) {
  const [data, setData] = useState<HomeData | null>(null);
  const [loading, setLoading] = useState(true);

  const promo = bootstrap.promotions.find((p) => p.code === bootstrap.space);

  const loadHome = useCallback(async () => {
    try {
      const res = await apiFetch<HomeData>('/api/home');
      setData(res);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadHome();
  }, [bootstrap.space, loadHome]);

  useEffect(() => {
    if (!bootstrap.lean_view) return;
    const id = setInterval(async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const st = await apiFetch<HomeData['office_stats']>('/api/stats');
        setData((prev) => (prev ? { ...prev, office_stats: st } : prev));
      } catch {
        // Ignore transient poll errors
      }
    }, 45000);
    return () => clearInterval(id);
  }, [bootstrap.lean_view]);

  return {
    data,
    loading,
    promo,
    reload: loadHome,
  };
}
