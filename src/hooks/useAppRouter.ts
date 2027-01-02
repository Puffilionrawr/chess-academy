import { useCallback, useEffect, useState } from 'react';

export type AppTabId =
  | 'play'
  | 'review'
  | 'studio'
  | 'custom'
  | 'academy'
  | 'explorer'
  | 'scouting'
  | 'history';

export interface ParsedAppRoute {
  tab: AppTabId;
  scoutingUsername: string | null;
}

const SLUG_TO_TAB: Record<string, AppTabId> = {
  bermain: 'play',
  play: 'play',
  review: 'review',
  studio: 'studio',
  kustom: 'custom',
  custom: 'custom',
  akademi: 'academy',
  academy: 'academy',
  explorer: 'explorer',
  scouting: 'scouting',
  riwayat: 'history',
  history: 'history',
};

const TAB_TO_SLUG: Record<AppTabId, string> = {
  play: 'bermain',
  review: 'review',
  studio: 'studio',
  custom: 'kustom',
  academy: 'akademi',
  explorer: 'explorer',
  scouting: 'scouting',
  history: 'riwayat',
};

const TAB_TITLES: Record<AppTabId, string> = {
  play: 'Bermain & Pelatih | Karsa Catur',
  review: 'Review Partai Chess.com | Karsa Catur',
  studio: 'Motion Chess Edit Studio | Karsa Catur',
  custom: 'Papan Kustom & Analisis | Karsa Catur',
  academy: 'Akademi Catur 33 Modul | Karsa Catur',
  explorer: 'Opening Explorer 3.911 ECO | Karsa Catur',
  scouting: 'Scouting Lawan & Turnamen | Karsa Catur',
  history: 'Riwayat Partai | Karsa Catur',
};

/**
 * Pure hash-route parser safe for GitHub Pages (`base: './'`) and custom domains.
 * Examples:
 *  - "" / "#/" / "#/bermain" -> { tab: 'play', scoutingUsername: null }
 *  - "#/scouting/TheGreatTomo" -> { tab: 'scouting', scoutingUsername: 'TheGreatTomo' }
 */
export function parseHashRoute(rawHash: string): ParsedAppRoute {
  const cleaned = (rawHash || '')
    .replace(/^#/, '')
    .replace(/^\/+/, '')
    .split('?')[0]
    .trim();

  if (!cleaned) {
    return { tab: 'play', scoutingUsername: null };
  }

  const segments = cleaned.split('/').filter(Boolean);
  const first = (segments[0] ?? '').toLowerCase();
  const tab = SLUG_TO_TAB[first] ?? 'play';

  if (tab === 'scouting' && segments[1]) {
    let decoded = segments[1];
    try {
      decoded = decodeURIComponent(segments[1]);
    } catch {
      // keep raw
    }
    const trimmedUser = decoded.trim();
    if (/^[a-zA-Z0-9_-]{3,25}$/.test(trimmedUser)) {
      return { tab: 'scouting', scoutingUsername: trimmedUser };
    }
  }

  return { tab, scoutingUsername: null };
}

export function buildHashRoute(tab: AppTabId, scoutingUsername?: string | null): string {
  const slug = TAB_TO_SLUG[tab] ?? 'bermain';
  if (tab === 'scouting' && scoutingUsername && /^[a-zA-Z0-9_-]{3,25}$/.test(scoutingUsername.trim())) {
    return `#/${slug}/${encodeURIComponent(scoutingUsername.trim())}`;
  }
  return `#/${slug}`;
}

function syncRobotsMeta(noindex: boolean): void {
  if (typeof document === 'undefined') return;
  let tag = document.querySelector<HTMLMetaElement>('meta[name="robots"]');
  if (noindex) {
    if (!tag) {
      tag = document.createElement('meta');
      tag.name = 'robots';
      document.head.appendChild(tag);
    }
    tag.content = 'noindex, nofollow';
  } else if (tag) {
    tag.remove();
  }
}

export function useAppRouter() {
  const [route, setRoute] = useState<ParsedAppRoute>(() =>
    typeof window !== 'undefined' ? parseHashRoute(window.location.hash) : { tab: 'play', scoutingUsername: null }
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    // Normalize initial empty hash cleanly without polluting history stack
    if (!window.location.hash) {
      window.history.replaceState(null, '', buildHashRoute(route.tab, route.scoutingUsername));
    }

    const onHashChange = () => {
      setRoute(parseHashRoute(window.location.hash));
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    if (route.tab === 'scouting' && route.scoutingUsername) {
      document.title = `Scouting ${route.scoutingUsername} | Karsa Catur`;
      syncRobotsMeta(true);
    } else {
      document.title = TAB_TITLES[route.tab];
      syncRobotsMeta(false);
    }
  }, [route]);

  const navigate = useCallback((tab: AppTabId, options?: { scoutingUsername?: string | null; replace?: boolean }) => {
    const targetUsername = tab === 'scouting' ? (options?.scoutingUsername ?? null) : null;
    const nextHash = buildHashRoute(tab, targetUsername);
    setRoute({ tab, scoutingUsername: targetUsername });
    if (typeof window !== 'undefined' && window.location.hash !== nextHash) {
      if (options?.replace) {
        window.history.replaceState(null, '', nextHash);
      } else {
        window.location.hash = nextHash;
      }
    }
  }, []);

  return {
    activeTab: route.tab,
    scoutingUsername: route.scoutingUsername,
    navigate,
  };
}
