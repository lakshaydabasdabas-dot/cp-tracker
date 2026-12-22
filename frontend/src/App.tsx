import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { SpatialHero } from './components/SpatialHero';
import { AwwwardsShowcase } from './components/AwwwardsShowcase';
import { SpatialFluxButton } from './components/SpatialFluxButton';
import { formatSigned } from './lib/analytics';
import { COMP121_SwissInternationalDataViz, type SwissBand121 } from './lab/COMP-121-SwissInternationalDataViz';
import GenerativeNav239 from './lab/COMP-239-GenerativeNav';
import type { DashboardData, PersonProfile } from './types';

const HANDLE_FIELDS = ['codeforces', 'leetcode', 'codechef', 'atcoder', 'hackerrank'] as const;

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
  const [submitting, setSubmitting] = useState(false);
  const [regStatus, setRegStatus] = useState<{ text: string; err?: boolean }>({ text: '' });
  const [toast, setToast] = useState<{ text: string; err?: boolean } | null>(null);
  const [selectedPerson, setSelectedPerson] = useState<PersonProfile | null>(null);
  const [lookupError, setLookupError] = useState('');

  const dashSeqRef = useRef(0);
  const dashAbortRef = useRef<AbortController | null>(null);
  const personSeqRef = useRef(0);
  const personAbortRef = useRef<AbortController | null>(null);
  const profileOverlayRef = useRef<HTMLDivElement>(null);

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      const t = e.target as HTMLElement | null;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) {
        return;
      }
      if (modalOpen) {
        if (!submitting) setModalOpen(false);
      } else if (selectedPerson) {
        setSelectedPerson(null);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [modalOpen, selectedPerson, submitting]);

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

  const handleOpenPerson = useCallback(
    async (name: string) => {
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
          const msg = (typeof json?.error === 'string' && json.error) || `User '${trimmed}' not found.`;
          setLookupError(msg);
          showToast(msg, true);
          return;
        }
        setSelectedPerson(json as unknown as PersonProfile);
      } catch (err) {
        if ((err as Error)?.name === 'AbortError' || seq !== personSeqRef.current) return;
        const msg = 'Failed to fetch user data.';
        setLookupError(msg);
        showToast(msg, true);
      }
    },
    [showToast]
  );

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

  const handleRegister = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (submitting) return;
    const form = e.currentTarget;
    const raw = new FormData(form);
    const body: Record<string, string> = {};
    for (const [k, v] of raw.entries()) {
      body[k] = typeof v === 'string' ? v.trim() : '';
    }
    if (!body.name) {
      setRegStatus({ text: 'Display name is required.', err: true });
      return;
    }
    if (!/^\d{8}$/.test(body.pin || '')) {
      setRegStatus({ text: 'Enter an 8-digit numeric PIN (0-9 only).', err: true });
      return;
    }
    if (!HANDLE_FIELDS.some((k) => body[k]) && !body.college) {
      setRegStatus({ text: 'Enter at least one platform handle (or College Name for an existing account).', err: true });
      return;
    }
    setSubmitting(true);
    setRegStatus({ text: 'Verifying PIN and handles against live platforms...' });
    try {
      const res = await fetch('/api/register', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const out = await safeJson(res);
      if (!res.ok) {
        setRegStatus({
          text: (typeof out?.error === 'string' && out.error) || `Registration rejected (${res.status}).`,
          err: true,
        });
        return;
      }
      form.reset();
      setRegStatus({ text: '' });
      setModalOpen(false);
      if (out?.action === 'updated') {
        const added = Array.isArray(out.added) && out.added.length ? out.added.join(', ') : 'new platform';
        showToast(`Added ${added} to ${body.name}. Syncing leaderboard...`);
      } else if (out?.action === 'unchanged') {
        showToast(`Those handles are already linked to ${body.name}.`);
      } else {
        showToast(`Registered ${body.name}. Syncing leaderboard...`);
      }
      loadDashboard(weeksAgo, true);
    } catch {
      setRegStatus({ text: 'Network error while verifying handles. Please try again.', err: true });
    } finally {
      setSubmitting(false);
    }
  };

  const privateFirstName = selectedPerson
    ? (selectedPerson.person.name.trim().split(/\s+/)[0] || 'USER').toUpperCase()
    : '';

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
        onOpenRegister={() => {
          setRegStatus({ text: '' });
          setModalOpen(true);
        }}
        onLookupUser={handleOpenPerson}
        lookupError={lookupError}
        onClearLookupError={() => setLookupError('')}
        peopleCount={data?.people?.length ?? 0}
        contestsCount={data?.week_contests?.length ?? 0}
      />

      {/* 17 sections after hero (18 total) */}
      <AwwwardsShowcase
        data={data}
        onOpenRegister={() => {
          setRegStatus({ text: '' });
          setModalOpen(true);
        }}
        onSelectPerson={handleOpenPerson}
      />

      {/* Public Registration Modal */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md"
          role="dialog"
          aria-modal="true"
          aria-labelledby="regTitle"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) setModalOpen(false);
          }}
        >
          <div className="w-full max-w-md rounded-2xl bg-[#0B0E18] border border-indigo-500/40 p-6 shadow-2xl">
            <div className="flex items-center justify-between mb-1">
              <h2 id="regTitle" className="text-lg font-bold text-white">
                Register for Public Leaderboard
              </h2>
              <button
                type="button"
                disabled={submitting}
                onClick={() => setModalOpen(false)}
                aria-label="Close registration modal"
                className="p-1.5 rounded-lg text-slate-400 cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-400 mb-4">
              Choose a <strong>unique Display Name</strong> (search it in the top-right bar anytime to open your full private profile) and at least one valid platform handle.
            </p>
            <form onSubmit={handleRegister} aria-describedby={regStatus.text ? 'reg-status' : undefined} className="space-y-2.5">
              <label htmlFor="reg-name" className="sr-only">Unique Username or Display Name</label>
              <input id="reg-name" name="name" placeholder="Unique Username / Display Name *" required maxLength={80} className="w-full px-3 py-2.5 rounded-xl bg-[#06070A] border border-slate-800 text-sm text-white" />
              <div>
                <label htmlFor="reg-pin" className="sr-only">8-Digit Edit PIN</label>
                <input
                  id="reg-pin"
                  name="pin"
                  type="password"
                  inputMode="numeric"
                  pattern="[0-9]{8}"
                  minLength={8}
                  maxLength={8}
                  autoComplete="new-password"
                  required
                  placeholder="8-Digit PIN (remember to add platforms later) *"
                  onInput={(e) => {
                    e.currentTarget.value = e.currentTarget.value.replace(/\D/g, '').slice(0, 8);
                  }}
                  className="w-full px-3 py-2.5 rounded-xl bg-[#06070A] border border-slate-800 text-sm font-mono tracking-[0.2em] text-white"
                />
                <p className="mt-1 text-[11px] text-slate-400">
                  8 digits. Enter your existing username + same PIN later to link more platforms safely.
                </p>
              </div>
              <label htmlFor="reg-college" className="sr-only">College Name (optional)</label>
              <input id="reg-college" name="college" placeholder="College Name (optional)" maxLength={100} className="w-full px-3 py-2.5 rounded-xl bg-[#06070A] border border-slate-800 text-sm text-white" />
              <label htmlFor="reg-codeforces" className="sr-only">Codeforces handle</label>
              <input id="reg-codeforces" name="codeforces" placeholder="Codeforces handle" maxLength={80} className="w-full px-3 py-2.5 rounded-xl bg-[#06070A] border border-slate-800 text-sm text-white" />
              <label htmlFor="reg-leetcode" className="sr-only">LeetCode username</label>
              <input id="reg-leetcode" name="leetcode" placeholder="LeetCode username" maxLength={80} className="w-full px-3 py-2.5 rounded-xl bg-[#06070A] border border-slate-800 text-sm text-white" />
              <label htmlFor="reg-codechef" className="sr-only">CodeChef handle</label>
              <input id="reg-codechef" name="codechef" placeholder="CodeChef handle" maxLength={80} className="w-full px-3 py-2.5 rounded-xl bg-[#06070A] border border-slate-800 text-sm text-white" />
              <label htmlFor="reg-atcoder" className="sr-only">AtCoder handle</label>
              <input id="reg-atcoder" name="atcoder" placeholder="AtCoder handle" maxLength={80} className="w-full px-3 py-2.5 rounded-xl bg-[#06070A] border border-slate-800 text-sm text-white" />
              <label htmlFor="reg-hackerrank" className="sr-only">HackerRank handle</label>
              <input id="reg-hackerrank" name="hackerrank" placeholder="HackerRank handle" maxLength={80} className="w-full px-3 py-2.5 rounded-xl bg-[#06070A] border border-slate-800 text-sm text-white" />
              {regStatus.text && (
                <div id="reg-status" role={regStatus.err ? 'alert' : 'status'} className={`text-xs ${regStatus.err ? 'text-rose-400' : 'text-indigo-300'}`}>
                  {regStatus.text}
                </div>
              )}
              <div className="flex justify-end gap-2 pt-2">
                <SpatialFluxButton
                  tone="ghost"
                  disabled={submitting}
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 text-xs"
                >
                  Cancel
                </SpatialFluxButton>
                <SpatialFluxButton
                  type="submit"
                  tone="mercury"
                  disabled={submitting}
                  className="px-5 py-2 text-xs"
                >
                  {submitting ? 'Verifying...' : 'Register and Sync'}
                </SpatialFluxButton>
              </div>
            </form>
          </div>
        </div>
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
          <div className="fixed top-3 right-3 sm:top-4 sm:right-5 z-[60]">
            <SpatialFluxButton
              tone="dark"
              onClick={() => setSelectedPerson(null)}
              className="px-2.5 py-1.5 sm:px-3.5 sm:py-2 text-[11px] sm:text-xs shrink-0 whitespace-nowrap"
            >
              <X className="w-4 h-4" />
              <span>Back to Public</span>
            </SpatialFluxButton>
          </div>

          <div className="w-full min-h-screen bg-[#080916] overflow-x-clip">
            <h2 id="privTitle" className="sr-only">
              Private Profile · {selectedPerson.person.name}
            </h2>

            <COMP121_SwissInternationalDataViz
              aria-label={`Private Data for ${selectedPerson.person.name}`}
              headerTag={`PRIVATE // ${selectedPerson.person.name.toUpperCase()}`}
              eyebrow={`PRIVATE USER TELEMETRY · ACCOUNT #${selectedPerson.person.id}`}
              titleTop={selectedPerson.person.name}
              titleMid="Private"
              titleAccent="Full Data"
              description={`Complete platform breakdown synced from live Competitive Programming platforms for ${selectedPerson.person.name}${selectedPerson.person.college ? ` (${selectedPerson.person.college})` : ''}. Peak rating ${Math.round(selectedPerson.totals.peak_rating)}, ${selectedPerson.totals.total_solved} contest problems solved across ${selectedPerson.totals.contests} contest entries.`}
              footerTag={`PRIVATE PROFILE · ${selectedPerson.person.name.toUpperCase()}`}
              bands={privateBands121}
              modeLabels={{ throughput: 'peak rating', latency: 'contest solves', harmonic: 'contests' }}
              topSlot={
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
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
