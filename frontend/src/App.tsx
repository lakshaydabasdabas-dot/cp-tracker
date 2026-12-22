import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Undo2, X } from 'lucide-react';
import { SpatialHero } from './components/SpatialHero';
import { AwwwardsShowcase } from './components/AwwwardsShowcase';
import { formatSigned } from './lib/analytics';
import { COMP121_SwissInternationalDataViz, type SwissBand121 } from './lab/COMP-121-SwissInternationalDataViz';
import GenerativeNav239 from './lab/COMP-239-GenerativeNav';
import { COMP_026_RegisterPortal } from './lab/COMP-026-RegisterPortal';
import { COMP_394_OceanWaveSummaryNav, type OceanSummarySection } from './lab/COMP-394-OceanWaveSummaryNav';
import type { DashboardData, PersonProfile } from './types';

function safeLinkedinHref(raw?: string): string | null {
  const s = (raw || '').trim();
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      if (u.protocol === 'https:' || u.protocol === 'http:') return u.toString();
    } catch {
      return null;
    }
    return null;
  }
  const clean = s.replace(/^\/?(in\/)?/i, '').replace(/\/+$/, '');
  if (!/^[A-Za-z0-9._-]+$/.test(clean)) return null;
  return `https://www.linkedin.com/in/${encodeURIComponent(clean)}`;
}

async function safeJson(res: Response): Promise<Record<string, unknown> | null> {
  const text = await res.text();
  if (!text) return null;
  try {
    const parsed = JSON.parse(text);
    return parsed && typeof parsed === 'object' ? (parsed as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export default function App() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [dashError, setDashError] = useState('');
  const [weeksAgo, setWeeksAgo] = useState(0);
  const [scrollPct, setScrollPct] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [summaryOpen, setSummaryOpen] = useState(false);
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<PersonProfile | null>(null);
  const [lookupError, setLookupError] = useState('');

  const dashSeqRef = useRef(0);
  const dashAbortRef = useRef<AbortController | null>(null);
  const personSeqRef = useRef(0);
  const personAbortRef = useRef<AbortController | null>(null);
  const profileOverlayRef = useRef<HTMLDivElement>(null);
  const historyDepthRef = useRef(0);

  const showToast = useCallback((text: string, err = false) => {
    setToast({ text, err });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const loadDashboard = useCallback(async (w: number, fresh = false) => {
    dashAbortRef.current?.abort();
    const ctrl = new AbortController();
    dashAbortRef.current = ctrl;
    const seq = ++dashSeqRef.current;
    try {
      const qs = `weeks_ago=${encodeURIComponent(w)}${fresh ? `&_t=${Date.now()}` : ''}`;
      const res = await fetch(`/api/dashboard?${qs}`, { signal: ctrl.signal });
      const json = await safeJson(res);
      if (seq !== dashSeqRef.current) return;
      if (!res.ok || !json) {
        setDashError((typeof json?.error === 'string' && json.error) || `Unable to refresh week data (${res.status}).`);
        return;
      }
      setDashError('');
      setData(json as unknown as DashboardData);
    } catch (err) {
      if ((err as Error)?.name === 'AbortError' || seq !== dashSeqRef.current) return;
      setDashError('Unable to reach leaderboard server.');
    }
  }, []);

  useEffect(() => {
    loadDashboard(weeksAgo);
    const t = setInterval(() => {
      if (!document.hidden) loadDashboard(weeksAgo);
    }, 60000);
    return () => {
      clearInterval(t);
      dashAbortRef.current?.abort();
    };
  }, [weeksAgo, loadDashboard]);

  useEffect(() => {
    const onScroll = () => {
      const doc = document.documentElement;
      const max = Math.max(1, doc.scrollHeight - window.innerHeight);
      setScrollPct(Math.round((window.scrollY / max) * 100));
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const pushOverlayHistory = useCallback((state: Record<string, string>, hash: string) => {
    try {
      window.history.pushState({ ...state, _cpOverlay: true }, '', hash);
      historyDepthRef.current += 1;
    } catch {
      // ignore restricted history environments
    }
  }, []);

  const closeTopOverlay = useCallback(() => {
    if (historyDepthRef.current > 0) {
      window.history.back();
      return;
    }
    setModalOpen(false);
    setSelectedPerson(null);
    setSummaryOpen(false);
    if (window.location.hash) {
      try {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      } catch {
        // ignore
      }
    }
  }, []);

  const openRegister = useCallback(() => {
    setSummaryOpen(false);
    setSelectedPerson(null);
    setModalOpen(true);
    pushOverlayHistory({ overlay: 'register' }, '#register');
  }, [pushOverlayHistory]);

  const handleSummaryOpenChange = useCallback(
    (next: boolean) => {
      if (next) {
        setSummaryOpen(true);
        pushOverlayHistory({ overlay: 'summary' }, '#summary');
      } else {
        setSummaryOpen(false);
        if (window.location.hash === '#summary' && historyDepthRef.current > 0) {
          historyDepthRef.current = Math.max(0, historyDepthRef.current - 1);
          try {
            window.history.replaceState(null, '', window.location.pathname + window.location.search);
          } catch {
            // ignore
          }
        }
      }
    },
    [pushOverlayHistory]
  );

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
        return;
      }
      if (modalOpen || selectedPerson || summaryOpen) {
        closeTopOverlay();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, selectedPerson, summaryOpen, closeTopOverlay]);

  useEffect(() => {
    if (!selectedPerson) return;
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    if (profileOverlayRef.current) profileOverlayRef.current.scrollTop = 0;
    return () => {
      document.body.style.overflow = prev;
    };
  }, [selectedPerson]);

  useEffect(() => () => personAbortRef.current?.abort(), []);

  const fetchAndShowPerson = useCallback(
    async (name: string, pushHistory: boolean) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      personAbortRef.current?.abort();
      const ctrl = new AbortController();
      personAbortRef.current = ctrl;
      const seq = ++personSeqRef.current;
      setLookupError('');
      try {
        const res = await fetch(`/api/person?name=${encodeURIComponent(trimmed)}`, { signal: ctrl.signal });
        const json = await safeJson(res);
        if (seq !== personSeqRef.current) return;
        if (!res.ok || !json) {
          const msg = (typeof json?.error === 'string' && json.error) || `ID '${trimmed}' not found.`;
          setLookupError(msg);
          showToast(msg, true);
          return;
        }
        const prof = json as unknown as PersonProfile;
        setModalOpen(false);
        setSummaryOpen(false);
        setSelectedPerson(prof);
        if (pushHistory) {
          const uid = prof.person.user_id || prof.person.name;
          pushOverlayHistory({ overlay: 'person', userId: uid }, `#profile=${encodeURIComponent(uid)}`);
        }
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || seq !== personSeqRef.current) return;
        const msg = 'Failed to fetch user data.';
        setLookupError(msg);
        showToast(msg, true);
      }
    },
    [showToast, pushOverlayHistory]
  );

  const handleOpenPerson = useCallback(
    (name: string) => fetchAndShowPerson(name, true),
    [fetchAndShowPerson]
  );

  // Sync Chrome top-left Back/Forward button (popstate) and direct hash links
  useEffect(() => {
    const syncFromHash = (isPop: boolean) => {
      if (isPop && historyDepthRef.current > 0) historyDepthRef.current -= 1;
      const h = window.location.hash || '';
      if (h === '#register') {
        setSummaryOpen(false);
        setSelectedPerson(null);
        setModalOpen(true);
      } else if (h === '#summary') {
        setModalOpen(false);
        setSelectedPerson(null);
        setSummaryOpen(true);
      } else if (h.startsWith('#profile=')) {
        const target = decodeURIComponent(h.slice('#profile='.length));
        if (target) fetchAndShowPerson(target, false);
      } else {
        setModalOpen(false);
        setSelectedPerson(null);
        setSummaryOpen(false);
      }
    };
    const onPop = () => syncFromHash(true);
    window.addEventListener('popstate', onPop);
    if (window.location.hash) syncFromHash(false);
    return () => window.removeEventListener('popstate', onPop);
  }, [fetchAndShowPerson]);

  const privateBands121: SwissBand121[] = useMemo(() => {
    if (!selectedPerson) return [];
    const entries = Object.entries(selectedPerson.platform_summary);
    const linked = entries.filter(([, s]) => s.linked || s.contests > 0);
    const chosen = linked.length ? linked : entries;
    return chosen.map(([key, s], idx) => ({
      id: `priv-${key}`,
      code: String(idx + 1).padStart(2, '0'),
      label: `${s.label.toUpperCase()} (${s.handle || 'UNLINKED'})`,
      series: {
        throughput: Math.round(s.peak_rating ?? s.latest_rating ?? 0),
        latency: s.total_solved,
        harmonic: s.contests,
      },
      unit: 'rating',
      delta: `${formatSigned(Math.round(s.net_delta))} points`,
    }));
  }, [selectedPerson]);

  const privateShaderItems239 = useMemo(() => {
    if (!selectedPerson) return [];
    const summaryEntries = Object.entries(selectedPerson.platform_summary);
    const accents = ['#38bdf8', '#fbbf24', '#fb923c', '#f472b6', '#34d399'];
    return summaryEntries.slice(0, 5).map(([key, s], idx) => {
      const wkQ = s.weekly_solved ?? 0;
      const lfQ = s.lifetime_solved ?? 0;
      return {
        id: key,
        label: s.label,
        rule: s.handle ? `${wkQ} this week · ${lfQ.toLocaleString()} all-time` : 'Not linked',
        accent: accents[idx % accents.length],
        formula: `${formatSigned(Math.round(s.net_delta))} points`,
        linked: s.linked,
        weekly_solved: wkQ,
        lifetime_solved: lfQ,
        detail: s.handle
          ? `Handle: ${s.handle} · ${s.contests} rated ${s.contests === 1 ? 'contest' : 'contests'} · ${wkQ} all problems this week (${lfQ.toLocaleString()} all-time) · Peak rating ${s.peak_rating ?? '—'} · Latest rating ${s.latest_rating ?? '—'}`
          : `No ${s.label} account linked for ${selectedPerson.person.name}.`,
        metadata: selectedPerson.api_profile?.[key],
        contests: selectedPerson.contests.filter((c) => c.platform === key),
      };
    });
  }, [selectedPerson]);

  const defaultPlatformIdx239 = useMemo(() => {
    if (!selectedPerson) return 0;
    const entries = Object.entries(selectedPerson.platform_summary).slice(0, 5);
    const withContests = entries.findIndex(([, s]) => s.contests > 0);
    if (withContests >= 0) return withContests;
    const linked = entries.findIndex(([, s]) => s.linked);
    return linked >= 0 ? linked : 0;
  }, [selectedPerson]);

  const privateDisplayName = selectedPerson
    ? (selectedPerson.person.username || selectedPerson.person.name)
    : '';
  const privateUserId = selectedPerson
    ? (selectedPerson.person.user_id || selectedPerson.person.name)
    : '';
  const privateFirstName = privateDisplayName
    ? (privateDisplayName.trim().split(/\s+/)[0] || 'USER').toUpperCase()
    : '';
  const privateLinkedinHref = safeLinkedinHref(selectedPerson?.person.linkedin);

  const summarySections: OceanSummarySection[] = useMemo(
    () => [
      { id: 'hero', code: '00', label: 'Hero Leaderboard', desc: '16 live 3D cards across platforms', targetId: 'top' },
      { id: 'story', code: '01', label: 'Weekly Highlights', desc: 'Top rating gain, contest solves & activity', targetId: 'sec-story' },
      { id: 'climbers', code: '02', label: 'Top 5 Rating Gainers', desc: 'Biggest weekly climbs across platforms', targetId: 'sec-climbers' },
      { id: 'solvers', code: '03', label: 'Top 4 Contest Solvers', desc: 'Most contest problems solved this week', targetId: 'sec-solvers' },
      { id: 'questions', code: '04', label: 'Top 10 All Problems', desc: 'Practice + contest questions weekly', targetId: 'sec-questions', group: 'NEW' },
      { id: 'highest', code: '05', label: 'Highest Rated', desc: 'Top 5 active players by peak rating', targetId: 'sec-highest' },
      { id: 'active', code: '06', label: 'Most Active Users', desc: 'Top 5 consistent competitors', targetId: 'sec-active' },
      { id: 'debuts', code: '07', label: 'First Contest Debuts', desc: 'Rookies sorted by rating gained', targetId: 'sec-debuts' },
      { id: 'cf', code: '08', label: 'Codeforces', desc: 'Terrain stats + 4 weekly leader boxes', targetId: 'sec-platform-codeforces', group: 'PLAT' },
      { id: 'lc', code: '09', label: 'LeetCode', desc: 'Orbit cards + 4 weekly leader boxes', targetId: 'sec-platform-leetcode', group: 'PLAT' },
      { id: 'cc', code: '10', label: 'CodeChef', desc: 'Cinema reel + 4 weekly leader boxes', targetId: 'sec-platform-codechef', group: 'PLAT' },
      { id: 'ac', code: '11', label: 'AtCoder', desc: 'Kinetic monolith + 4 weekly leader boxes', targetId: 'sec-platform-atcoder', group: 'PLAT' },
      { id: 'hr', code: '12', label: 'HackerRank', desc: 'Tunnel stats + 4 weekly leader boxes', targetId: 'sec-platform-hackerrank', group: 'PLAT' },
      { id: 'participation', code: '13', label: 'Participation Deck', desc: 'Active vs inactive per platform', targetId: 'sec-participation' },
      { id: 'roster', code: '14', label: 'Connected Roster', desc: 'Orbital fan of active coders', targetId: 'sec-roster-arc' },
      { id: 'all', code: '15', label: 'All Registered Users', desc: 'Searchable directory & overview', targetId: 'sec-all-users' },
      { id: 'inactive', code: '16', label: 'Inactive Users', desc: 'Weeks absent watch & search', targetId: 'sec-inactive' },
      { id: 'tiers', code: '17', label: 'Rating Tiers', desc: 'Master, Expert, Specialist & Pupil', targetId: 'sec-tiers' },
      { id: 'register', code: '+', label: 'Register / Edit ID', desc: 'New User signup or Old User PIN edit', group: 'AUTH', action: () => openRegister() },
    ],
    [openRegister]
  );

  return (
    <div className="min-h-screen bg-[#06070A] text-slate-100 overflow-x-clip">
      {/* Top scroll-progress hairline */}
      <div className="fixed top-0 left-0 right-0 h-[3px] z-50 bg-black">
        <div
          className="h-full bg-gradient-to-r from-[#6366f1] via-[#E04826] to-[#00FFA3] transition-[width] duration-150"
          style={{ width: `${scrollPct}%` }}
        />
      </div>

      {dashError && (
        <div
          role="status"
          className="fixed bottom-5 left-5 z-[70] px-3.5 py-2 rounded-xl border border-amber-400/50 bg-[#0B0E18]/95 text-xs font-mono text-amber-200"
        >
          {dashError}
        </div>
      )}

      {toast && (
        <div
          role={toast.err ? 'alert' : 'status'}
          className={`fixed bottom-5 right-5 z-[70] flex items-center gap-2.5 px-3.5 py-2 rounded-xl border bg-[#0B0E18]/95 text-xs font-mono shadow-xl ${
            toast.err ? 'border-rose-400/60 text-rose-200' : 'border-emerald-400/60 text-emerald-200'
          }`}
        >
          <span>{toast.text}</span>
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss notification"
            className="text-current cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Three.js 16-card Spatial Hero */}
      <SpatialHero
        data={data}
        weekLabel={data?.week_label || 'Loading week...'}
        weeksAgo={weeksAgo}
        onWeekChange={setWeeksAgo}
        onOpenRegister={openRegister}
        onLookupUser={handleOpenPerson}
        lookupError={lookupError}
        onClearLookupError={() => setLookupError('')}
        peopleCount={data?.people?.length ?? 0}
        contestsCount={data?.week_contests?.length ?? 0}
      />

      {/* Sticky COMP-370 top-right icon + Real Ocean Water Wave Summary */}
      <COMP_394_OceanWaveSummaryNav
        sections={summarySections}
        open={summaryOpen}
        onOpenChange={handleSummaryOpenChange}
        hideTrigger={modalOpen || Boolean(selectedPerson)}
      />

      {/* 18 sections after hero */}
      <AwwwardsShowcase
        data={data}
        onOpenRegister={openRegister}
        onSelectPerson={handleOpenPerson}
      />

      {/* Large Full-Screen COMP-026 Registration & Old-User Edit Portal */}
      {modalOpen && (
        <COMP_026_RegisterPortal
          onClose={closeTopOverlay}
          onSuccess={(msg) => {
            showToast(msg);
            closeTopOverlay();
            loadDashboard(weeksAgo, true);
          }}
        />
      )}
      {/* Private User Data Full-Screen View (2 full-screen panels) */}
      {selectedPerson && (
        <div
          ref={profileOverlayRef}
          className="fixed inset-0 z-50 overflow-y-auto overflow-x-clip bg-[#080916]"
          role="dialog"
          aria-modal="true"
          aria-labelledby="privTitle"
        >
          <div className="fixed top-3 left-3 sm:top-4 sm:left-5 z-[60]">
            <button
              type="button"
              onClick={closeTopOverlay}
              aria-label="Go back to public leaderboard"
              className="inline-flex items-center gap-1.5 px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-full bg-[#080916]/90 border border-red-500/70 text-white text-[11px] sm:text-xs font-mono font-bold shadow-lg backdrop-blur-md cursor-pointer whitespace-nowrap"
            >
              <Undo2 className="w-4 h-4 text-[#ef4444] stroke-[2.7]" />
              <span>Back</span>
            </button>
          </div>

          <div className="w-full min-h-screen bg-[#080916] overflow-x-clip">
            <h2 id="privTitle" className="sr-only">
              Private Profile · {privateDisplayName} (ID: {privateUserId})
            </h2>

            <COMP121_SwissInternationalDataViz
              aria-label={`Private Data for ${privateDisplayName}`}
              headerTag={`PRIVATE // ID: ${privateUserId.toUpperCase()}`}
              eyebrow={`PRIVATE USER TELEMETRY · ID: ${privateUserId}`}
              titleTop={privateDisplayName}
              titleMid="Private"
              titleAccent="Full Data"
              description={`Complete platform breakdown synced from live Competitive Programming platforms for ${privateDisplayName} (ID: ${privateUserId})${selectedPerson.person.college ? ` · ${selectedPerson.person.college}` : ''}. Peak rating ${Math.round(selectedPerson.totals.peak_rating)}, ${selectedPerson.totals.total_solved} contest problems solved across ${selectedPerson.totals.contests} contest entries.`}
              footerTag={`PRIVATE PROFILE · ID: ${privateUserId.toUpperCase()}`}
              bands={privateBands121}
              modeLabels={{ throughput: 'peak rating', latency: 'contest solves', harmonic: 'contests' }}
              topSlot={
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    <div className="border-2 border-[#111111] bg-[#f5f3ee]/85 px-4 py-3">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#ff3b00]">
                        All Problems This Week (Practice + Contest)
                      </div>
                      <div className="mt-0.5 text-2xl sm:text-3xl font-black tabular-nums text-[#111111]">
                        {(selectedPerson.totals.weekly_questions ?? 0).toLocaleString()}
                      </div>
                    </div>
                    <div className="border-2 border-[#111111] bg-[#f5f3ee]/85 px-4 py-3">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#111111]/70">
                        All-Time Problems Solved · All Platforms
                      </div>
                      <div className="mt-0.5 text-2xl sm:text-3xl font-black tabular-nums text-[#111111]">
                        {(selectedPerson.totals.lifetime_questions ?? 0).toLocaleString()}
                      </div>
                    </div>
                    <div className="border-2 border-[#111111] bg-[#f5f3ee]/85 px-4 py-3">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#111111]/70">
                        College
                      </div>
                      <div className="mt-0.5 text-sm sm:text-base font-black text-[#111111] truncate">
                        {selectedPerson.person.college || 'Not provided'}
                      </div>
                    </div>
                    <div className="border-2 border-[#111111] bg-[#f5f3ee]/85 px-4 py-3">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#111111]/70">
                        LinkedIn
                      </div>
                      <div className="mt-0.5 text-sm sm:text-base font-black text-[#111111] truncate">
                        {privateLinkedinHref ? (
                          <a
                            href={privateLinkedinHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="text-[#ff3b00] underline decoration-2 underline-offset-2"
                          >
                            {selectedPerson.person.linkedin}
                          </a>
                        ) : (
                          'Not provided'
                        )}
                      </div>
                    </div>
                  </div>
                  {selectedPerson.person.bio && (
                    <div className="border-2 border-[#111111] bg-[#f5f3ee]/85 px-4 py-2.5">
                      <div className="font-mono text-[10px] font-bold uppercase tracking-[0.2em] text-[#111111]/70">
                        Bio
                      </div>
                      <p className="mt-0.5 text-xs sm:text-sm text-[#111111] leading-relaxed whitespace-pre-wrap">
                        {selectedPerson.person.bio}
                      </p>
                    </div>
                  )}
                </div>
              }
            />

            <GenerativeNav239
              key={selectedPerson.person.id}
              items={privateShaderItems239}
              defaultActiveIndex={defaultPlatformIdx239}
              title={`${privateFirstName} HISTORY`}
              summary={`${selectedPerson.person.college ? `${selectedPerson.person.college} · ` : ''}${selectedPerson.totals.weekly_questions ?? 0} all problems this week · ${(selectedPerson.totals.lifetime_questions ?? 0).toLocaleString()} all-time · Peak rating ${Math.round(selectedPerson.totals.peak_rating)}`}
            />
          </div>
        </div>
      )}
    </div>
  );
}
