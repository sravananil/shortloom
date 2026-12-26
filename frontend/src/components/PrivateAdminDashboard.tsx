import React, { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CheckCircle2,
  Cpu,
  Crown,
  Database,
  Film,
  Gauge,
  HardDrive,
  Headphones,
  LayoutDashboard,
  Loader2,
  RefreshCw,
  Save,
  Search,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Star,
  Trash2,
  Users,
  Wrench,
} from 'lucide-react';
import { API_BASE_URL, makeAuthenticatedRequest } from '../auth';
import PrivateSupportManager from './PrivateSupportManager';

type AdminSectionId =
  | 'overview'
  | 'analytics'
  | 'users'
  | 'jobs'
  | 'quotas'
  | 'support'
  | 'waitlist'
  | 'ratings'
  | 'database'
  | 'health'
  | 'settings';

const NAV_ITEMS: Array<{ id: AdminSectionId; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'overview', label: 'Overview', icon: LayoutDashboard },
  { id: 'analytics', label: 'Analytics', icon: BarChart3 },
  { id: 'users', label: 'Users', icon: Users },
  { id: 'jobs', label: 'Video Generation', icon: Film },
  { id: 'quotas', label: 'Usage & Quotas', icon: Gauge },
  { id: 'support', label: 'Support & Complaints', icon: Headphones },
  { id: 'waitlist', label: 'Pro Waitlist', icon: Crown },
  { id: 'ratings', label: 'Feedback & Ratings', icon: Star },
  { id: 'database', label: 'Database Management', icon: Database },
  { id: 'health', label: 'System Health', icon: Cpu },
  { id: 'settings', label: 'Application Settings', icon: Settings },
];

interface PrivateAdminDashboardProps {
  isDark?: boolean;
  onBackToWorkspace: () => void;
}

function fmtBytes(bytes: number): string {
  if (!bytes || bytes < 1024) return `${bytes || 0} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

const PrivateAdminDashboard: React.FC<PrivateAdminDashboardProps> = ({
  isDark = true,
  onBackToWorkspace,
}) => {
  const [section, setSection] = useState<AdminSectionId>('overview');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionMsg, setActionMsg] = useState<string | null>(null);

  // Overview state
  const [overview, setOverview] = useState<Record<string, any> | null>(null);
  const [todayIst, setTodayIst] = useState('');

  // Analytics state
  const [analyticsDays, setAnalyticsDays] = useState<number>(14);
  const [analytics, setAnalytics] = useState<Record<string, any> | null>(null);

  // Users state
  const [usersList, setUsersList] = useState<any[]>([]);
  const [userSearch, setUserSearch] = useState('');
  const [userStatusFilter, setUserStatusFilter] = useState('All');
  const [updatingUserId, setUpdatingUserId] = useState<string | null>(null);

  // Jobs state
  const [jobsList, setJobsList] = useState<any[]>([]);
  const [jobSearch, setJobSearch] = useState('');
  const [jobStatusFilter, setJobStatusFilter] = useState('All');

  // Quotas state
  const [userQuotas, setUserQuotas] = useState<any[]>([]);
  const [reservations, setReservations] = useState<any[]>([]);

  // Database state
  const [dbInfo, setDbInfo] = useState<Record<string, any> | null>(null);
  const [cleaningDb, setCleaningDb] = useState(false);

  // System Health state
  const [health, setHealth] = useState<Record<string, any> | null>(null);

  // Settings state
  const [settingsRows, setSettingsRows] = useState<any[]>([]);
  const [draftSettings, setDraftSettings] = useState<Record<string, string>>({});
  const [savingSettings, setSavingSettings] = useState(false);

  const loadSectionData = useCallback(async () => {
    if (section === 'support' || section === 'waitlist' || section === 'ratings') return;
    setLoading(true);
    setError(null);
    try {
      if (section === 'overview') {
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/overview`);
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Failed to load overview');
        setOverview(d.overview);
        setTodayIst(d.today_ist || '');
      } else if (section === 'analytics') {
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/analytics?days=${analyticsDays}`);
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Failed to load analytics');
        setAnalytics(d);
      } else if (section === 'users') {
        const p = new URLSearchParams();
        if (userSearch.trim()) p.set('q', userSearch.trim());
        if (userStatusFilter !== 'All') p.set('status', userStatusFilter);
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/users?${p.toString()}`);
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Failed to load users');
        setUsersList(d.users || []);
      } else if (section === 'jobs') {
        const p = new URLSearchParams();
        if (jobSearch.trim()) p.set('q', jobSearch.trim());
        if (jobStatusFilter !== 'All') p.set('status', jobStatusFilter);
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/jobs?${p.toString()}`);
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Failed to load jobs');
        setJobsList(d.jobs || []);
      } else if (section === 'quotas') {
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/quotas`);
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Failed to load quotas');
        setUserQuotas(d.user_quotas || []);
        setReservations(d.reservations || []);
        setTodayIst(d.today_ist || '');
      } else if (section === 'database') {
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/database`);
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Failed to load database stats');
        setDbInfo(d);
      } else if (section === 'health') {
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/system-health`);
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Failed to load system health');
        setHealth(d.health || null);
      } else if (section === 'settings') {
        const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/settings`);
        const d = await res.json().catch(() => ({}));
        if (!res.ok) throw new Error(d.error || 'Failed to load settings');
        const rows = d.settings || [];
        setSettingsRows(rows);
        const drafts: Record<string, string> = {};
        rows.forEach((r: any) => {
          drafts[r.setting_key] = String(r.setting_value ?? '');
        });
        setDraftSettings(drafts);
      }
    } catch (err: any) {
      setError(err?.message || 'Unable to load admin section');
    } finally {
      setLoading(false);
    }
  }, [section, analyticsDays, userSearch, userStatusFilter, jobSearch, jobStatusFilter]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadSectionData();
    }, 120);
    return () => window.clearTimeout(timer);
  }, [loadSectionData]);

  const handleToggleUserStatus = async (u: any) => {
    if (!u.user_id || updatingUserId) return;
    const nextStatus = (u.account_status || 'Active').toLowerCase() === 'suspended' ? 'Active' : 'Suspended';
    setUpdatingUserId(u.user_id);
    setError(null);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/users/${encodeURIComponent(u.user_id)}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ account_status: nextStatus }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok || !d.user) throw new Error(d.error || 'Failed to update account status');
      setUsersList((prev) => prev.map((row) => (row.user_id === u.user_id ? d.user : row)));
      setActionMsg(`${u.email} marked ${nextStatus}.`);
      window.setTimeout(() => setActionMsg(null), 3000);
    } catch (err: any) {
      setError(err?.message || 'Failed to update user');
    } finally {
      setUpdatingUserId(null);
    }
  };

  const handleRecoverJob = async (jobId: string) => {
    setError(null);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/jobs/${encodeURIComponent(jobId)}/recover`, {
        method: 'POST',
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Failed to recover job');
      setActionMsg(`Job ${jobId} marked failed and quota reservation released.`);
      window.setTimeout(() => setActionMsg(null), 3000);
      loadSectionData();
    } catch (err: any) {
      setError(err?.message || 'Job recovery failed');
    }
  };

  const handleCleanupDatabase = async () => {
    if (cleaningDb) return;
    setCleaningDb(true);
    setError(null);
    try {
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/database/cleanup`, { method: 'POST' });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Cleanup failed');
      const p = d.purged || {};
      setActionMsg(
        `Cleaned ${p.expired_revoked_tokens || 0} revoked tokens, ${p.expired_upload_locks || 0} expired locks, ${p.old_password_resets || 0} resets.`
      );
      window.setTimeout(() => setActionMsg(null), 4000);
      loadSectionData();
    } catch (err: any) {
      setError(err?.message || 'Cleanup failed');
    } finally {
      setCleaningDb(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (savingSettings) return;
    setSavingSettings(true);
    setError(null);
    try {
      const editablePayload: Record<string, string> = {};
      settingsRows.forEach((r: any) => {
        if (r.editable !== false && r.setting_key in draftSettings) {
          editablePayload[r.setting_key] = draftSettings[r.setting_key];
        }
      });
      const res = await makeAuthenticatedRequest(`${API_BASE_URL}/admin/settings`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ settings: editablePayload }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || 'Failed to update settings');
      setSettingsRows(d.settings || []);
      setActionMsg('Application settings saved to SQLite.');
      window.setTimeout(() => setActionMsg(null), 3000);
    } catch (err: any) {
      setError(err?.message || 'Could not save settings');
    } finally {
      setSavingSettings(false);
    }
  };

  const cardBg = isDark ? 'bg-gray-900/85 border-gray-800 text-white' : 'bg-white border-gray-200 text-gray-900 shadow-sm';
  const subBg = isDark ? 'bg-gray-800/65 border-gray-700/80' : 'bg-gray-50 border-gray-200';
  const inputCls = isDark ? 'bg-gray-950/75 border-gray-700 text-white placeholder-gray-500' : 'bg-white border-gray-300 text-gray-900';

  return (
    <div className="pt-24 pb-16 px-4 sm:px-6 lg:px-8 max-w-[1440px] mx-auto space-y-5">
      {/* Top Admin Header */}
      <div className={`rounded-2xl border p-5 flex flex-wrap items-center justify-between gap-4 ${cardBg}`}>
        <div className="space-y-1">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-xs font-semibold">
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Private Developer &amp; Administrator Control Room</span>
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">
            EditorsHall Admin Dashboard
          </h1>
          <p className="text-xs text-gray-400">
            Protected by server-side session authorization. All metrics are queried directly from SQLite.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadSectionData}
            disabled={loading}
            className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold ${subBg} hover:border-purple-500/50`}
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            <span>Refresh</span>
          </button>
          <button
            type="button"
            onClick={onBackToWorkspace}
            className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold ${subBg} hover:border-purple-500/50`}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Back to Workspace</span>
          </button>
        </div>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {actionMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-xs flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{actionMsg}</span>
        </div>
      )}

      {/* Main Split Layout: Sidebar + Section Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <aside className={`lg:col-span-3 rounded-2xl border p-3 space-y-1 ${cardBg}`}>
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-xs font-bold text-left transition ${
                  active
                    ? 'bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow'
                    : isDark
                    ? 'text-gray-300 hover:bg-white/[0.05]'
                    : 'text-gray-700 hover:bg-gray-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </aside>

        <main className="lg:col-span-9 space-y-5">
          {section === 'overview' && (
            <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold">Platform Overview</h2>
                {todayIst && <span className="text-xs text-gray-400 font-mono">IST Date: {todayIst}</span>}
              </div>
              {loading && !overview ? (
                <div className="py-12 flex items-center justify-center gap-2 text-xs text-gray-400">
                  <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
                  <span>Loading live metrics...</span>
                </div>
              ) : overview ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3.5">
                  {[
                    { label: 'Total Registered Users', val: overview.total_users, color: 'text-white' },
                    { label: 'New Registrations Today', val: overview.new_registrations_today, color: 'text-sky-400' },
                    { label: 'Active Users Today', val: overview.active_users_today, color: 'text-emerald-400' },
                    { label: 'Suspended Accounts', val: overview.suspended_users, color: 'text-rose-400' },
                    { label: 'Total Video Jobs', val: overview.total_jobs, color: 'text-white' },
                    { label: 'Jobs Today (IST)', val: overview.jobs_today, color: 'text-purple-400' },
                    { label: 'Successful Generations', val: overview.completed_jobs, color: 'text-emerald-400' },
                    { label: 'Failed / Processing', val: `${overview.failed_jobs} / ${overview.processing_jobs}`, color: 'text-amber-400' },
                    { label: 'Support Tickets (Open)', val: `${overview.total_support_tickets} (${overview.unresolved_support_tickets})`, color: 'text-sky-300' },
                    { label: 'Pro Waitlist Signups', val: `${overview.total_waitlist} (${overview.waiting_waitlist} waiting)`, color: 'text-amber-300' },
                    { label: 'Average User Rating', val: overview.avg_user_rating !== null ? `${overview.avg_user_rating} / 5` : '—', color: 'text-amber-400' },
                    { label: 'Avg Job Duration', val: overview.avg_processing_duration_sec !== null ? `${overview.avg_processing_duration_sec}s` : '—', color: 'text-gray-200' },
                  ].map((kpi) => (
                    <div key={kpi.label} className={`p-3.5 rounded-xl border ${subBg}`}>
                      <div className="text-[11px] text-gray-400">{kpi.label}</div>
                      <div className={`text-xl font-extrabold mt-1 ${kpi.color}`}>{kpi.val}</div>
                    </div>
                  ))}
                </div>
              ) : null}
            </div>
          )}

          {section === 'analytics' && (
            <div className="space-y-5">
              <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-lg font-extrabold">Usage &amp; Trend Analytics</h2>
                  <div className="flex gap-1.5 text-xs">
                    {[7, 14, 30, 90].map((d) => (
                      <button
                        key={d}
                        type="button"
                        onClick={() => setAnalyticsDays(d)}
                        className={`px-3 py-1.5 rounded-lg font-bold border ${
                          analyticsDays === d ? 'bg-purple-600 text-white border-purple-500' : `${subBg} text-gray-300`
                        }`}
                      >
                        {d}D
                      </button>
                    ))}
                  </div>
                </div>

                {analytics && (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {/* Daily Registrations */}
                    <div className={`p-4 rounded-xl border space-y-2 ${subBg}`}>
                      <div className="text-xs font-bold text-gray-300">Daily Registrations ({analyticsDays}d)</div>
                      <div className="flex items-end gap-1 h-28 pt-2">
                        {(() => {
                          const arr = analytics.daily_registrations || [];
                          const maxV = Math.max(1, ...arr.map((x: any) => x.count));
                          return arr.slice(-14).map((x: any) => (
                            <div key={x.date} title={`${x.date}: ${x.count}`} className="flex-1 flex flex-col items-center justify-end h-full">
                              <div
                                className="w-full rounded-t bg-sky-500/80 min-h-[2px]"
                                style={{ height: `${Math.max(4, Math.round((x.count / maxV) * 100))}%` }}
                              />
                              <span className="text-[9px] text-gray-500 mt-1">{x.date.slice(5)}</span>
                            </div>
                          ));
                        })()}
                      </div>
                    </div>

                    {/* Daily Video Generations */}
                    <div className={`p-4 rounded-xl border space-y-2 ${subBg}`}>
                      <div className="text-xs font-bold text-gray-300">Daily Video Jobs ({analyticsDays}d)</div>
                      <div className="flex items-end gap-1 h-28 pt-2">
                        {(() => {
                          const arr = analytics.daily_generations || [];
                          const maxV = Math.max(1, ...arr.map((x: any) => x.total));
                          return arr.slice(-14).map((x: any) => (
                            <div key={x.date} title={`${x.date}: ${x.completed} ok, ${x.failed} failed`} className="flex-1 flex flex-col items-center justify-end h-full">
                              <div
                                className="w-full rounded-t bg-purple-500/85 min-h-[2px]"
                                style={{ height: `${Math.max(4, Math.round((x.total / maxV) * 100))}%` }}
                              />
                              <span className="text-[9px] text-gray-500 mt-1">{x.date.slice(5)}</span>
                            </div>
                          ));
                        })()}
                      </div>
                    </div>

                    {/* Rating Distribution */}
                    <div className={`p-4 rounded-xl border space-y-2 ${subBg}`}>
                      <div className="text-xs font-bold text-gray-300">Rating Distribution</div>
                      <div className="space-y-1.5">
                        {(analytics.rating_distribution || []).map((r: any) => (
                          <div key={r.rating} className="flex items-center gap-2 text-xs">
                            <span className="w-10 font-mono text-amber-400">{r.rating} ★</span>
                            <div className="flex-1 h-2 rounded-full bg-gray-700 overflow-hidden">
                              <div className="h-full bg-amber-400" style={{ width: `${Math.min(100, r.count * 20)}%` }} />
                            </div>
                            <span className="w-8 text-right font-mono text-gray-300">{r.count}</span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Top Active Users */}
                    <div className={`p-4 rounded-xl border space-y-2 ${subBg}`}>
                      <div className="text-xs font-bold text-gray-300">Most Active Accounts</div>
                      <div className="space-y-1.5 text-xs max-h-40 overflow-y-auto studio-scroll">
                        {(analytics.top_active_users || []).map((u: any) => (
                          <div key={u.user_id || u.email} className="flex items-center justify-between gap-2">
                            <span className="truncate">{u.email}</span>
                            <span className="font-mono font-bold text-purple-300 shrink-0">{u.clips_generated} gens</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}

          {section === 'users' && (
            <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-extrabold">Users Management ({usersList.length})</h2>
                <div className="flex flex-wrap gap-2">
                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={userSearch}
                      onChange={(e) => setUserSearch(e.target.value)}
                      placeholder="Search email, user_id, name..."
                      className={`pl-8 pr-3 py-1.5 rounded-xl border text-xs ${inputCls}`}
                    />
                  </div>
                  <select
                    value={userStatusFilter}
                    onChange={(e) => setUserStatusFilter(e.target.value)}
                    className={`px-3 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="All">Status: All</option>
                    <option value="Active">Active</option>
                    <option value="Suspended">Suspended</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-[11px] uppercase text-gray-400 border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-3">Account</th>
                      <th className="py-2 pr-3">Status</th>
                      <th className="py-2 pr-3">Email Verified</th>
                      <th className="py-2 pr-3">Today Quota</th>
                      <th className="py-2 pr-3">Lifetime</th>
                      <th className="py-2 pr-3">Last Activity</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {usersList.map((u) => {
                      const isSusp = (u.account_status || 'Active').toLowerCase() === 'suspended';
                      return (
                        <tr key={u.user_id || u.email}>
                          <td className="py-2.5 pr-3">
                            <div className="font-semibold">{u.email}</div>
                            <div className="font-mono text-[10px] text-gray-400">{u.user_id}</div>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                                isSusp
                                  ? 'bg-rose-500/20 text-rose-300 border-rose-500/40'
                                  : 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                              }`}
                            >
                              {u.account_status}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3">
                            <span className={u.email_verified ? 'text-emerald-400 font-semibold' : 'text-amber-300'}>
                              {u.email_verified ? 'Verified' : 'Unverified'}
                            </span>
                          </td>
                          <td className="py-2.5 pr-3 font-mono">
                            Day {u.day_number}: {u.daily_used}/{u.daily_limit}
                          </td>
                          <td className="py-2.5 pr-3 font-mono">{u.lifetime_generations}</td>
                          <td className="py-2.5 pr-3 text-[11px] text-gray-400">
                            {u.last_activity_at || u.last_login_at || u.created_at || '—'}
                          </td>
                          <td className="py-2.5">
                            <button
                              type="button"
                              disabled={updatingUserId === u.user_id}
                              onClick={() => handleToggleUserStatus(u)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition ${
                                isSusp
                                  ? 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300 hover:bg-emerald-600/35'
                                  : 'bg-rose-600/20 border-rose-500/40 text-rose-300 hover:bg-rose-600/35'
                              }`}
                            >
                              {isSusp ? 'Activate' : 'Suspend'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'jobs' && (
            <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h2 className="text-lg font-extrabold">Video Generation Jobs ({jobsList.length})</h2>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={jobSearch}
                    onChange={(e) => setJobSearch(e.target.value)}
                    placeholder="Search job ID, email, file..."
                    className={`px-3 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  />
                  <select
                    value={jobStatusFilter}
                    onChange={(e) => setJobStatusFilter(e.target.value)}
                    className={`px-3 py-1.5 rounded-xl border text-xs ${inputCls}`}
                  >
                    <option value="All">Status: All</option>
                    <option value="queued">Queued</option>
                    <option value="processing">Processing</option>
                    <option value="completed">Completed</option>
                    <option value="failed">Failed</option>
                    <option value="cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-[11px] uppercase text-gray-400 border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-3">Job ID</th>
                      <th className="py-2 pr-3">Account</th>
                      <th className="py-2 pr-3">Media</th>
                      <th className="py-2 pr-3">Status / Stage</th>
                      <th className="py-2 pr-3">Duration</th>
                      <th className="py-2">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {jobsList.map((j) => (
                      <tr key={j.job_id}>
                        <td className="py-2.5 pr-3 font-mono text-[11px] text-purple-300">{j.job_id.slice(0, 12)}…</td>
                        <td className="py-2.5 pr-3">{j.user_email}</td>
                        <td className="py-2.5 pr-3">
                          <div className="truncate max-w-[180px]">{j.source_filename}</div>
                          <div className="text-[10px] text-gray-400">{Number(j.video_duration || 0).toFixed(1)}s</div>
                        </td>
                        <td className="py-2.5 pr-3">
                          <span className="font-bold">{j.status}</span>
                          {j.error_message && (
                            <div className="text-[10px] text-rose-400 max-w-[240px] truncate">{j.error_message}</div>
                          )}
                        </td>
                        <td className="py-2.5 pr-3 font-mono">
                          {j.processing_duration_sec !== null ? `${j.processing_duration_sec}s` : `${j.progress}%`}
                        </td>
                        <td className="py-2.5">
                          {(j.status === 'processing' || j.status === 'queued') && (
                            <button
                              type="button"
                              onClick={() => handleRecoverJob(j.job_id)}
                              className="px-2.5 py-1 rounded-lg bg-amber-500/20 border border-amber-500/40 text-amber-300 text-[11px] font-bold"
                            >
                              Recover
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'quotas' && (
            <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-extrabold">Usage &amp; Quotas (IST Ledger)</h2>
                {todayIst && <span className="text-xs font-mono text-gray-400">{todayIst}</span>}
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs text-left">
                  <thead className="text-[11px] uppercase text-gray-400 border-b border-white/10">
                    <tr>
                      <th className="py-2 pr-3">Email</th>
                      <th className="py-2 pr-3">Day</th>
                      <th className="py-2 pr-3">Consumed</th>
                      <th className="py-2 pr-3">Reserved</th>
                      <th className="py-2 pr-3">Remaining / Limit</th>
                      <th className="py-2">Lifetime</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-white/10">
                    {userQuotas.map((q) => (
                      <tr key={q.email}>
                        <td className="py-2 pr-3 font-medium">{q.email}</td>
                        <td className="py-2 pr-3 font-mono">Day {q.day_number}</td>
                        <td className="py-2 pr-3 font-mono">{q.daily_consumed}</td>
                        <td className="py-2 pr-3 font-mono">{q.daily_reserved}</td>
                        <td className="py-2 pr-3 font-mono font-bold text-emerald-400">
                          {q.daily_remaining} / {q.daily_limit}
                        </td>
                        <td className="py-2 font-mono">{q.clips_generated}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {section === 'support' && <PrivateSupportManager key="admin-support" initialTab="tickets" isDark={isDark} />}
          {section === 'waitlist' && <PrivateSupportManager key="admin-waitlist" initialTab="waitlist" isDark={isDark} />}
          {section === 'ratings' && <PrivateSupportManager key="admin-ratings" initialTab="ratings" isDark={isDark} />}

          {section === 'database' && dbInfo && (
            <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-lg font-extrabold">Database &amp; Storage Management</h2>
                  <p className="text-xs text-gray-400">
                    {dbInfo.database?.path_basename} ({dbInfo.database?.journal_mode}) • DB: {fmtBytes(dbInfo.database?.db_size_bytes)} • WAL: {fmtBytes(dbInfo.database?.wal_size_bytes)}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={cleaningDb}
                  onClick={handleCleanupDatabase}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 text-xs font-bold"
                >
                  {cleaningDb ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Trash2 className="w-3.5 h-3.5" />}
                  <span>Prune Expired Tokens &amp; Locks</span>
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {Object.entries(dbInfo.database?.table_counts || {}).map(([tbl, cnt]) => (
                  <div key={tbl} className={`p-3 rounded-xl border ${subBg}`}>
                    <div className="font-mono text-[11px] text-gray-400">{tbl}</div>
                    <div className="text-lg font-extrabold mt-0.5">{String(cnt)}</div>
                  </div>
                ))}
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2">
                {Object.entries(dbInfo.storage || {}).map(([k, v]: any) => (
                  <div key={k} className={`p-3.5 rounded-xl border ${subBg}`}>
                    <div className="flex items-center gap-1.5 text-xs font-bold">
                      <HardDrive className="w-3.5 h-3.5 text-purple-400" />
                      <span>{k}</span>
                    </div>
                    <div className="text-xs text-gray-400 mt-1">
                      {v.files} files • {fmtBytes(v.bytes)}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'health' && health && (
            <div className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
              <h2 className="text-lg font-extrabold flex items-center gap-2">
                <Activity className="w-5 h-5 text-emerald-400" />
                <span>System Health &amp; AI Runtime</span>
              </h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {[
                  { label: 'Python Version', val: health.python_version },
                  { label: 'SQLite Journal', val: health.sqlite_journal_mode },
                  { label: 'CUDA GPU', val: health.cuda_available ? `${health.gpu_name} (${health.vram_total_gb} GB)` : 'CPU Only' },
                  { label: 'FFmpeg Binary', val: health.ffmpeg_available ? health.ffmpeg_binary : 'Unavailable' },
                  { label: 'Whisper small.pt Cache', val: health.whisper_small_cached ? 'Cached Locally' : 'Not Cached' },
                  { label: 'Disk Free / Total', val: `${health.disk_free_gb} GB / ${health.disk_total_gb} GB` },
                  { label: 'Active Jobs', val: String(health.active_jobs) },
                  { label: 'Active Upload Locks', val: String(health.active_upload_locks) },
                  { label: 'ALLOW_CLOUD_ASR', val: health.allow_cloud_asr ? 'True' : 'False (Offline Whisper)' },
                ].map((item) => (
                  <div key={item.label} className={`p-3.5 rounded-xl border ${subBg}`}>
                    <div className="text-[11px] text-gray-400">{item.label}</div>
                    <div className="text-xs font-bold mt-1">{item.val}</div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {section === 'settings' && (
            <form onSubmit={handleSaveSettings} className={`rounded-2xl border p-5 space-y-4 ${cardBg}`}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-lg font-extrabold flex items-center gap-2">
                    <Wrench className="w-4 h-4 text-purple-400" />
                    <span>Application Settings</span>
                  </h2>
                  <p className="text-xs text-gray-400">
                    Validated operational parameters stored in SQLite (secrets &amp; API keys stay strictly in server environment).
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={savingSettings}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white text-xs font-bold shadow"
                >
                  {savingSettings ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                  <span>Save Settings</span>
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {settingsRows.map((s) => {
                  const isLocked = s.editable === false || s.enforcement_mode === 'locked_policy';
                  return (
                    <div key={s.setting_key} className={`p-3.5 rounded-xl border space-y-1.5 ${subBg}`}>
                      <div className="flex items-center justify-between gap-2">
                        <label className="block font-mono text-xs font-bold text-purple-300">{s.setting_key}</label>
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-bold border ${
                            isLocked
                              ? 'bg-amber-500/15 border-amber-500/40 text-amber-300'
                              : 'bg-emerald-500/15 border-emerald-500/40 text-emerald-300'
                          }`}
                        >
                          {isLocked ? 'Locked Launch Policy' : 'Enforced Live'}
                        </span>
                      </div>
                      <p className="text-[11px] text-gray-400">{s.description}</p>
                      {s.value_type === 'boolean' ? (
                        <select
                          disabled={isLocked}
                          value={draftSettings[s.setting_key] || 'false'}
                          onChange={(e) =>
                            setDraftSettings((prev) => ({ ...prev, [s.setting_key]: e.target.value }))
                          }
                          className={`w-full px-3 py-1.5 rounded-lg border text-xs disabled:opacity-60 disabled:cursor-not-allowed ${inputCls}`}
                        >
                          <option value="false">false</option>
                          <option value="true">true</option>
                        </select>
                      ) : (
                        <input
                          type="number"
                          disabled={isLocked}
                          value={draftSettings[s.setting_key] ?? ''}
                          onChange={(e) =>
                            setDraftSettings((prev) => ({ ...prev, [s.setting_key]: e.target.value }))
                          }
                          className={`w-full px-3 py-1.5 rounded-lg border text-xs font-mono disabled:opacity-60 disabled:cursor-not-allowed ${inputCls}`}
                        />
                      )}
                    </div>
                  );
                })}
              </div>

              <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-200 flex items-center gap-2">
                <ShieldAlert className="w-4 h-4 shrink-0" />
                <span>
                  Locked Launch Policies (`90s` max duration and `3` / `1` alternating IST quotas) cannot be altered dynamically. Editable toggles take effect immediately on live endpoints.
                </span>
              </div>
            </form>
          )}
        </main>
      </div>
    </div>
  );
};

export default PrivateAdminDashboard;
