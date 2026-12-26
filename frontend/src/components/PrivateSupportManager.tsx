import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Calendar,
  Check,
  Download,
  ExternalLink,
  FileSpreadsheet,
  FileText,
  Filter,
  Loader2,
  MessageSquare,
  Paperclip,
  RefreshCw,
  Save,
  Search,
  ShieldCheck,
  Star,
  Ticket,
} from 'lucide-react';
import { API_BASE_URL, getPrivateWorkspaceToken, makeAuthenticatedRequest } from '../auth';
import StarRating from './StarRating';

export interface SupportTicketRecord {
  ticket_id: string;
  user_email?: string;
  name: string;
  email: string;
  category: string;
  subject: string;
  message: string;
  rating: number | null;
  attachment_path: string | null;
  status: string;
  internal_notes: string;
  created_at: string;
  updated_at: string;
}

export interface PlatformRatingRecord {
  feedback_id: string;
  user_email?: string;
  name: string | null;
  email: string | null;
  rating: number;
  feedback_text: string;
  source: string;
  created_at: string;
}

const CATEGORIES = [
  'All',
  'Report a Bug',
  'Caption Synchronization Issue',
  'Incomplete Captions',
  'Regeneration Problem',
  'Video Upload Problem',
  'Language or Transliteration Issue',
  'Feature Request',
  'General Feedback',
  'Other',
];

const STATUSES = ['All', 'New', 'In Progress', 'Awaiting Information', 'Resolved', 'Closed'];
const EDITABLE_STATUSES = ['New', 'In Progress', 'Awaiting Information', 'Resolved', 'Closed'];

const STATUS_BADGE: Record<string, string> = {
  New: 'bg-sky-500/20 text-sky-300 border-sky-500/40',
  'In Progress': 'bg-amber-500/20 text-amber-300 border-amber-500/40',
  'Awaiting Information': 'bg-purple-500/20 text-purple-300 border-purple-500/40',
  Resolved: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40',
  Closed: 'bg-gray-600/30 text-gray-300 border-gray-500/40',
};

interface PrivateSupportManagerProps {
  isDark?: boolean;
  initialTab?: 'tickets' | 'ratings' | 'waitlist';
}

const PrivateSupportManager: React.FC<PrivateSupportManagerProps> = ({
  isDark = true,
  initialTab = 'tickets',
}) => {
  const [subTab, setSubTab] = useState<'tickets' | 'ratings' | 'waitlist'>(initialTab);
  const [tickets, setTickets] = useState<SupportTicketRecord[]>([]);
  const [ratings, setRatings] = useState<PlatformRatingRecord[]>([]);
  const [waitlistEntries, setWaitlistEntries] = useState<any[]>([]);
  const [waitlistSummary, setWaitlistSummary] = useState<{
    total: number;
    status_counts: Record<string, number>;
  }>({ total: 0, status_counts: {} });
  const [selectedWaitlist, setSelectedWaitlist] = useState<any | null>(null);
  const [wlStatusFilter, setWlStatusFilter] = useState('All');
  const [editWlStatus, setEditWlStatus] = useState('Waiting');
  const [editWlNotes, setEditWlNotes] = useState('');
  const [savingWlUpdate, setSavingWlUpdate] = useState(false);
  const [saveWlSuccess, setSaveWlSuccess] = useState(false);
  const [summary, setSummary] = useState<{
    total_tickets: number;
    total_ratings: number;
    avg_rating: number | null;
    status_counts: Record<string, number>;
  }>({ total_tickets: 0, total_ratings: 0, avg_rating: null, status_counts: {} });

  const [searchQ, setSearchQ] = useState('');
  const [filterCat, setFilterCat] = useState('All');
  const [filterStatus, setFilterStatus] = useState('All');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicketRecord | null>(null);
  const [editStatus, setEditStatus] = useState('New');
  const [editNotes, setEditNotes] = useState('');
  const [savingUpdate, setSavingUpdate] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [exportingFmt, setExportingFmt] = useState<'csv' | 'xlsx' | null>(null);

  const buildQueryParams = useCallback(() => {
    const p = new URLSearchParams();
    if (searchQ.trim()) p.set('q', searchQ.trim());
    if (filterCat && filterCat !== 'All') p.set('category', filterCat);
    if (filterStatus && filterStatus !== 'All') p.set('status', filterStatus);
    if (dateFrom) p.set('date_from', dateFrom);
    if (dateTo) p.set('date_to', dateTo);
    return p.toString();
  }, [searchQ, filterCat, filterStatus, dateFrom, dateTo]);

  const buildWaitlistQueryParams = useCallback(() => {
    const p = new URLSearchParams();
    if (searchQ.trim()) p.set('q', searchQ.trim());
    if (wlStatusFilter && wlStatusFilter !== 'All') p.set('status', wlStatusFilter);
    if (dateFrom) p.set('date_from', dateFrom);
    if (dateTo) p.set('date_to', dateTo);
    return p.toString();
  }, [searchQ, wlStatusFilter, dateFrom, dateTo]);

  const fetchTickets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const qs = buildQueryParams();
      const wlQs = buildWaitlistQueryParams();
      const [res, wlRes] = await Promise.all([
        makeAuthenticatedRequest(`${API_BASE_URL}/support/admin/tickets${qs ? `?${qs}` : ''}`),
        makeAuthenticatedRequest(`${API_BASE_URL}/support/admin/waitlist${wlQs ? `?${wlQs}` : ''}`),
      ]);
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(data.error || 'Unable to load support records');
      }
      setTickets(data.tickets || []);
      setRatings(data.ratings || []);
      if (data.summary) setSummary(data.summary);

      const wlData = await wlRes.json().catch(() => ({}));
      if (wlRes.ok && wlData.success) {
        setWaitlistEntries(wlData.entries || []);
        if (wlData.summary) setWaitlistSummary(wlData.summary);
        if (selectedWaitlist) {
          const matchedWl = (wlData.entries || []).find(
            (w: any) => w.waitlist_id === selectedWaitlist.waitlist_id
          );
          if (matchedWl) setSelectedWaitlist(matchedWl);
        }
      }

      if (selectedTicket) {
        const updatedMatch = (data.tickets || []).find(
          (t: SupportTicketRecord) => t.ticket_id === selectedTicket.ticket_id
        );
        if (updatedMatch) {
          setSelectedTicket(updatedMatch);
        }
      }
    } catch (err: any) {
      setError(err?.message || 'Failed to load support tickets');
    } finally {
      setLoading(false);
    }
  }, [buildQueryParams, buildWaitlistQueryParams]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      fetchTickets();
    }, 180);
    return () => window.clearTimeout(timer);
  }, [fetchTickets]);

  const openTicketDetail = (t: SupportTicketRecord) => {
    setSelectedTicket(t);
    setEditStatus(t.status || 'New');
    setEditNotes(t.internal_notes || '');
    setSaveSuccess(false);
  };

  const handleSaveTicketUpdate = async () => {
    if (!selectedTicket || savingUpdate) return;
    setSavingUpdate(true);
    setSaveSuccess(false);
    setError(null);
    try {
      const res = await makeAuthenticatedRequest(
        `${API_BASE_URL}/support/admin/tickets/${encodeURIComponent(selectedTicket.ticket_id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: editStatus,
            internal_notes: editNotes,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.ticket) {
        throw new Error(data.error || 'Failed to update ticket');
      }
      setSelectedTicket(data.ticket);
      setTickets((prev) =>
        prev.map((row) => (row.ticket_id === data.ticket.ticket_id ? data.ticket : row))
      );
      setSaveSuccess(true);
      window.setTimeout(() => setSaveSuccess(false), 2500);
    } catch (err: any) {
      setError(err?.message || 'Failed saving update');
    } finally {
      setSavingUpdate(false);
    }
  };

  const handleSaveWaitlistUpdate = async () => {
    if (!selectedWaitlist || savingWlUpdate) return;
    setSavingWlUpdate(true);
    setSaveWlSuccess(false);
    setError(null);
    try {
      const res = await makeAuthenticatedRequest(
        `${API_BASE_URL}/support/admin/waitlist/${encodeURIComponent(selectedWaitlist.waitlist_id)}`,
        {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            status: editWlStatus,
            admin_notes: editWlNotes,
          }),
        }
      );
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data.entry) {
        throw new Error(data.error || 'Failed to update waitlist entry');
      }
      setSelectedWaitlist(data.entry);
      setWaitlistEntries((prev) =>
        prev.map((row) => (row.waitlist_id === data.entry.waitlist_id ? data.entry : row))
      );
      setSaveWlSuccess(true);
      window.setTimeout(() => setSaveWlSuccess(false), 2500);
    } catch (err: any) {
      setError(err?.message || 'Failed saving waitlist update');
    } finally {
      setSavingWlUpdate(false);
    }
  };

  const handleExport = async (fmt: 'csv' | 'xlsx') => {
    setExportingFmt(fmt);
    setError(null);
    try {
      const isWaitlist = subTab === 'waitlist';
      const qs = isWaitlist ? buildWaitlistQueryParams() : buildQueryParams();
      const basePath = isWaitlist ? '/support/admin/waitlist/export' : '/support/admin/export';
      const url = `${API_BASE_URL}${basePath}?format=${fmt}${qs ? `&${qs}` : ''}`;
      const res = await makeAuthenticatedRequest(url);
      if (!res.ok) {
        const d = await res.json().catch(() => ({}));
        throw new Error(d.error || 'Export failed');
      }
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = `${isWaitlist ? 'editorshall_pro_waitlist' : 'editorshall_support'}_${new Date().toISOString().slice(0, 10)}.${fmt}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
    } catch (err: any) {
      setError(err?.message || 'Failed to export records');
    } finally {
      setExportingFmt(null);
    }
  };

  const handleDownloadAttachment = async (filename: string) => {
    try {
      const res = await makeAuthenticatedRequest(
        `${API_BASE_URL}/support/admin/attachment/${encodeURIComponent(filename)}`,
        {
          headers: getPrivateWorkspaceToken() ? { 'X-Private-Token': getPrivateWorkspaceToken()! } : undefined,
        }
      );
      if (!res.ok) throw new Error('Unable to download attachment');
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = objUrl;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.setTimeout(() => URL.revokeObjectURL(objUrl), 2500);
    } catch (err: any) {
      setError(err?.message || 'Attachment download failed');
    }
  };

  const cardBg = isDark
    ? 'bg-gray-900/80 border-gray-800 text-white'
    : 'bg-white border-gray-200 text-gray-900 shadow-sm';
  const panelBg = isDark ? 'bg-gray-800/70 border-gray-700/80' : 'bg-gray-50 border-gray-200';
  const inputCls = isDark
    ? 'bg-gray-900 border-gray-700 text-white placeholder-gray-500'
    : 'bg-white border-gray-300 text-gray-900 placeholder-gray-400';

  return (
    <div className="space-y-5">
      {/* Admin Header & Exports */}
      <div className={`rounded-2xl border p-5 ${cardBg}`}>
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/35 text-emerald-400 text-xs font-semibold">
              <ShieldCheck className="w-3.5 h-3.5" />
              <span>Private Admin Support Management</span>
            </div>
            <h2 className="text-xl sm:text-2xl font-extrabold">
              User Complaints, Feedback &amp; Ratings
            </h2>
            <p className={`text-xs ${isDark ? 'text-gray-400' : 'text-gray-600'}`}>
              Review persistent support tickets, inspect ratings, update resolution statuses, add internal notes, and export filtered reports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={fetchTickets}
              disabled={loading}
              className={`inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border text-xs font-semibold transition ${panelBg} hover:border-purple-500/50`}
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Refresh</span>
            </button>
            <button
              type="button"
              disabled={exportingFmt !== null}
              onClick={() => handleExport('xlsx')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow transition"
            >
              {exportingFmt === 'xlsx' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <FileSpreadsheet className="w-3.5 h-3.5" />
              )}
              <span>Export Excel (.xlsx)</span>
            </button>
            <button
              type="button"
              disabled={exportingFmt !== null}
              onClick={() => handleExport('csv')}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-purple-600 hover:bg-purple-500 text-white text-xs font-bold shadow transition"
            >
              {exportingFmt === 'csv' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              <span>Export CSV</span>
            </button>
          </div>
        </div>

        {/* Summary KPI Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 mt-4">
          <div className={`p-3 rounded-xl border ${panelBg}`}>
            <div className="text-[11px] text-gray-400">Filtered Tickets</div>
            <div className="text-xl font-extrabold mt-0.5">{summary.total_tickets}</div>
          </div>
          <div className={`p-3 rounded-xl border ${panelBg}`}>
            <div className="text-[11px] text-gray-400">New / Open</div>
            <div className="text-xl font-extrabold text-sky-400 mt-0.5">
              {(summary.status_counts?.New || 0) + (summary.status_counts?.['In Progress'] || 0)}
            </div>
          </div>
          <div className={`p-3 rounded-xl border ${panelBg}`}>
            <div className="text-[11px] text-gray-400">Resolved / Closed</div>
            <div className="text-xl font-extrabold text-emerald-400 mt-0.5">
              {(summary.status_counts?.Resolved || 0) + (summary.status_counts?.Closed || 0)}
            </div>
          </div>
          <div className={`p-3 rounded-xl border ${panelBg}`}>
            <div className="text-[11px] text-gray-400">Avg User Rating</div>
            <div className="text-xl font-extrabold text-amber-400 mt-0.5 flex items-center gap-1.5">
              <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
              <span>{summary.avg_rating !== null ? `${summary.avg_rating} / 5` : '—'}</span>
              <span className="text-[11px] font-normal text-gray-400">({summary.total_ratings})</span>
            </div>
          </div>
        </div>
      </div>

      {/* Filters & Search Bar */}
      <div className={`rounded-2xl border p-4 space-y-3 ${cardBg}`}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="inline-flex rounded-xl border border-white/10 p-1 bg-black/20">
            <button
              type="button"
              onClick={() => setSubTab('tickets')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                subTab === 'tickets' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              Support Tickets ({tickets.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('ratings')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                subTab === 'ratings' ? 'bg-purple-600 text-white' : 'text-gray-400 hover:text-white'
              }`}
            >
              Standalone Ratings ({ratings.length})
            </button>
            <button
              type="button"
              onClick={() => setSubTab('waitlist')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                subTab === 'waitlist' ? 'bg-amber-600 text-white' : 'text-gray-400 hover:text-amber-300'
              }`}
            >
              Pro Waitlist ({waitlistSummary.total || waitlistEntries.length})
            </button>
          </div>
          <div className="text-[11px] text-gray-400 inline-flex items-center gap-1">
            <Filter className="w-3.5 h-3.5 text-purple-400" />
            <span>Search by ticket ID, name, or email</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5">
          <div className="relative lg:col-span-2">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQ}
              onChange={(e) => setSearchQ(e.target.value)}
              placeholder="Search EH-..., name, email, subject..."
              className={`w-full pl-9 pr-3 py-2 rounded-xl border text-xs ${inputCls}`}
            />
          </div>

          {subTab === 'waitlist' ? (
            <select
              value={wlStatusFilter}
              onChange={(e) => setWlStatusFilter(e.target.value)}
              className={`px-3 py-2 rounded-xl border text-xs ${inputCls} lg:col-span-2`}
            >
              {['All', 'Waiting', 'Contacted', 'Invited', 'Converted', 'Archived'].map((s) => (
                <option key={s} value={s}>
                  Waitlist Status: {s}
                </option>
              ))}
            </select>
          ) : (
            <>
              <select
                value={filterCat}
                onChange={(e) => setFilterCat(e.target.value)}
                className={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    Category: {c}
                  </option>
                ))}
              </select>

              <select
                value={filterStatus}
                onChange={(e) => setFilterStatus(e.target.value)}
                className={`px-3 py-2 rounded-xl border text-xs ${inputCls}`}
              >
                {STATUSES.map((s) => (
                  <option key={s} value={s}>
                    Status: {s}
                  </option>
                ))}
              </select>
            </>
          )}

          <div className="flex items-center gap-1.5">
            <Calendar className="w-3.5 h-3.5 text-gray-400 shrink-0" />
            <input
              type="date"
              value={dateFrom}
              onChange={(e) => setDateFrom(e.target.value)}
              title="From date"
              className={`w-full px-2 py-2 rounded-xl border text-[11px] ${inputCls}`}
            />
            <input
              type="date"
              value={dateTo}
              onChange={(e) => setDateTo(e.target.value)}
              title="To date"
              className={`w-full px-2 py-2 rounded-xl border text-[11px] ${inputCls}`}
            />
          </div>
        </div>
      </div>

      {error && (
        <div className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-300 text-xs flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {/* Main Content */}
      {subTab === 'tickets' ? (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Left: Tickets List */}
          <div className={`lg:col-span-7 rounded-2xl border overflow-hidden ${cardBg}`}>
            {loading && tickets.length === 0 ? (
              <div className="p-10 text-center text-xs text-gray-400 flex items-center justify-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-purple-400" />
                <span>Loading support tickets...</span>
              </div>
            ) : tickets.length === 0 ? (
              <div className="p-10 text-center space-y-2">
                <Ticket className="w-8 h-8 mx-auto text-gray-500" />
                <p className="text-sm font-semibold">No support tickets match your filters</p>
              </div>
            ) : (
              <div className="divide-y divide-white/10 max-h-[600px] overflow-y-auto studio-scroll">
                {tickets.map((t) => {
                  const isSel = selectedTicket?.ticket_id === t.ticket_id;
                  const badgeCls = STATUS_BADGE[t.status] || STATUS_BADGE.New;
                  return (
                    <button
                      key={t.ticket_id}
                      type="button"
                      onClick={() => openTicketDetail(t)}
                      className={`w-full text-left p-4 transition space-y-1.5 ${
                        isSel
                          ? 'bg-purple-600/15 border-l-4 border-l-purple-500'
                          : isDark
                          ? 'hover:bg-white/[0.03]'
                          : 'hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-purple-400">
                            {t.ticket_id}
                          </span>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-semibold ${badgeCls}`}>
                            {t.status}
                          </span>
                          {t.attachment_path && (
                            <span className="text-[10px] text-sky-400 inline-flex items-center gap-0.5">
                              <Paperclip className="w-3 h-3" />
                              File
                            </span>
                          )}
                        </div>
                        <span className="text-[10px] text-gray-400">
                          {t.created_at.replace('T', ' ').slice(0, 16)} UTC
                        </span>
                      </div>

                      <div className="font-bold text-sm truncate">{t.subject}</div>
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-gray-400">
                        <span>
                          {t.name} ({t.email}) • <span className="text-purple-300">{t.category}</span>
                        </span>
                        {t.rating ? (
                          <StarRating value={t.rating} readOnly size="sm" showLabel={false} isDark={isDark} />
                        ) : null}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          {/* Right: Ticket Inspector & Workflow Controls */}
          <div className={`lg:col-span-5 rounded-2xl border p-5 ${cardBg}`}>
            {!selectedTicket ? (
              <div className="py-16 text-center space-y-2 text-gray-400">
                <MessageSquare className="w-10 h-10 mx-auto opacity-50" />
                <p className="text-xs font-semibold">Select a ticket to inspect full details &amp; update status</p>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono text-xs font-bold text-purple-400">
                      {selectedTicket.ticket_id}
                    </div>
                    <h3 className="text-base font-extrabold mt-0.5">{selectedTicket.subject}</h3>
                  </div>
                  <span
                    className={`text-[10px] px-2.5 py-0.5 rounded-full border font-semibold shrink-0 ${
                      STATUS_BADGE[selectedTicket.status] || STATUS_BADGE.New
                    }`}
                  >
                    {selectedTicket.status}
                  </span>
                </div>

                <div className={`p-3 rounded-xl border space-y-1.5 ${panelBg}`}>
                  <div>
                    <span className="text-gray-400">From:</span>{' '}
                    <strong>{selectedTicket.name}</strong> ({selectedTicket.email})
                  </div>
                  <div>
                    <span className="text-gray-400">Category:</span>{' '}
                    <span className="text-purple-300 font-semibold">{selectedTicket.category}</span>
                  </div>
                  <div>
                    <span className="text-gray-400">Submitted:</span>{' '}
                    {selectedTicket.created_at.replace('T', ' ').slice(0, 19)} UTC
                  </div>
                  {selectedTicket.rating && (
                    <div className="pt-1 flex items-center gap-2">
                      <span className="text-gray-400">User Rating:</span>
                      <StarRating value={selectedTicket.rating} readOnly size="sm" isDark={isDark} />
                    </div>
                  )}
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                    Full Description
                  </div>
                  <div
                    className={`p-3 rounded-xl border whitespace-pre-wrap leading-relaxed max-h-48 overflow-y-auto studio-scroll ${panelBg}`}
                  >
                    {selectedTicket.message}
                  </div>
                </div>

                {selectedTicket.attachment_path && (
                  <button
                    type="button"
                    onClick={() => handleDownloadAttachment(selectedTicket.attachment_path!)}
                    className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-500/15 border border-sky-500/40 text-sky-300 hover:bg-sky-500/25 font-semibold"
                  >
                    <Paperclip className="w-3.5 h-3.5" />
                    <span>Download Attachment ({selectedTicket.attachment_path})</span>
                    <ExternalLink className="w-3 h-3" />
                  </button>
                )}

                <div className="pt-2 border-t border-white/10 space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-400 mb-1">
                      Ticket Status
                    </label>
                    <select
                      value={editStatus}
                      onChange={(e) => setEditStatus(e.target.value)}
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${inputCls}`}
                    >
                      {EDITABLE_STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-400 mb-1">
                      Internal Developer Notes
                    </label>
                    <textarea
                      rows={3}
                      value={editNotes}
                      onChange={(e) => setEditNotes(e.target.value)}
                      placeholder="Add investigation notes, fix commit, or resolution summary..."
                      className={`w-full px-3 py-2 rounded-xl border text-xs resize-none ${inputCls}`}
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={savingUpdate}
                      onClick={handleSaveTicketUpdate}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:from-purple-500 hover:to-pink-500 text-white font-bold shadow transition"
                    >
                      {savingUpdate ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Save className="w-3.5 h-3.5" />
                      )}
                      <span>Save Update</span>
                    </button>
                    {saveSuccess && (
                      <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" />
                        Saved
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : subTab === 'waitlist' ? (
        /* Pro Waitlist Admin View */
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          <div className={`lg:col-span-7 rounded-2xl border overflow-hidden ${cardBg}`}>
            {waitlistEntries.length === 0 ? (
              <div className="p-10 text-center text-xs text-gray-400">
                No Pro waitlist registrations match your filters.
              </div>
            ) : (
              <div className="divide-y divide-white/10 max-h-[600px] overflow-y-auto studio-scroll">
                {waitlistEntries.map((w) => {
                  const isSel = selectedWaitlist?.waitlist_id === w.waitlist_id;
                  return (
                    <button
                      key={w.waitlist_id}
                      type="button"
                      onClick={() => {
                        setSelectedWaitlist(w);
                        setEditWlStatus(w.status || 'Waiting');
                        setEditWlNotes(w.admin_notes || '');
                        setSaveWlSuccess(false);
                      }}
                      className={`w-full text-left p-4 transition space-y-1.5 ${
                        isSel
                          ? 'bg-amber-600/15 border-l-4 border-l-amber-500'
                          : isDark
                          ? 'hover:bg-white/[0.03]'
                          : 'hover:bg-gray-50'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-bold text-amber-400">
                            {w.waitlist_id}
                          </span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full border border-purple-500/40 bg-purple-500/15 text-purple-300 font-semibold">
                            {w.status}
                          </span>
                        </div>
                        <span className="text-[10px] text-gray-400">
                          {String(w.created_at || '').replace('T', ' ').slice(0, 16)} UTC
                        </span>
                      </div>
                      <div className="text-sm font-bold truncate">
                        {w.email} {w.name ? `(${w.name})` : ''}
                      </div>
                      <div className="flex flex-wrap gap-1">
                        {(w.requested_features || []).map((f: string) => (
                          <span
                            key={f}
                            className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-gray-300"
                          >
                            {f}
                          </span>
                        ))}
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className={`lg:col-span-5 rounded-2xl border p-5 ${cardBg}`}>
            {!selectedWaitlist ? (
              <div className="py-16 text-center space-y-2 text-gray-400 text-xs">
                <p className="font-semibold">Select a waitlist entry to inspect feature preferences &amp; update status</p>
              </div>
            ) : (
              <div className="space-y-4 text-xs">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="font-mono font-bold text-amber-400">{selectedWaitlist.waitlist_id}</div>
                    <h3 className="text-base font-extrabold mt-0.5">{selectedWaitlist.email}</h3>
                  </div>
                  <span className="text-[10px] px-2.5 py-0.5 rounded-full border border-purple-500/40 bg-purple-500/15 text-purple-300 font-semibold">
                    {selectedWaitlist.status}
                  </span>
                </div>

                <div className={`p-3 rounded-xl border space-y-1.5 ${panelBg}`}>
                  <div><span className="text-gray-400">Name:</span> <strong>{selectedWaitlist.name || '—'}</strong></div>
                  <div><span className="text-gray-400">User ID:</span> <span className="font-mono">{selectedWaitlist.user_id || '—'}</span></div>
                  <div><span className="text-gray-400">Source:</span> {selectedWaitlist.source}</div>
                  <div><span className="text-gray-400">Consent:</span> {selectedWaitlist.consent_given ? 'Granted' : 'No'}</div>
                  <div><span className="text-gray-400">Registered:</span> {String(selectedWaitlist.created_at || '').replace('T', ' ').slice(0, 19)} UTC</div>
                </div>

                <div>
                  <div className="text-[11px] font-bold uppercase tracking-wider text-gray-400 mb-1.5">
                    Requested Features
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {(selectedWaitlist.requested_features || []).length > 0 ? (
                      selectedWaitlist.requested_features.map((f: string) => (
                        <span key={f} className="px-2.5 py-1 rounded-lg bg-purple-500/20 border border-purple-500/35 text-purple-200 font-semibold">
                          {f}
                        </span>
                      ))
                    ) : (
                      <span className="text-gray-400">None selected</span>
                    )}
                  </div>
                </div>

                {selectedWaitlist.feature_notes && (
                  <div className={`p-3 rounded-xl border ${panelBg}`}>
                    <div className="text-[11px] font-bold text-gray-400 mb-1">Feature Notes</div>
                    <p className="whitespace-pre-wrap">{selectedWaitlist.feature_notes}</p>
                  </div>
                )}

                <div className="pt-2 border-t border-white/10 space-y-3">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-400 mb-1">Waitlist Status</label>
                    <select
                      value={editWlStatus}
                      onChange={(e) => setEditWlStatus(e.target.value)}
                      className={`w-full px-3 py-2 rounded-xl border text-xs font-semibold ${inputCls}`}
                    >
                      {['Waiting', 'Contacted', 'Invited', 'Converted', 'Archived'].map((s) => (
                        <option key={s} value={s}>{s}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-400 mb-1">Admin Notes</label>
                    <textarea
                      rows={3}
                      value={editWlNotes}
                      onChange={(e) => setEditWlNotes(e.target.value)}
                      placeholder="Outreach notes or beta cohort notes..."
                      className={`w-full px-3 py-2 rounded-xl border text-xs resize-none ${inputCls}`}
                    />
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      disabled={savingWlUpdate}
                      onClick={handleSaveWaitlistUpdate}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-purple-600 text-white font-bold shadow transition"
                    >
                      {savingWlUpdate ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                      <span>Save Update</span>
                    </button>
                    {saveWlSuccess && (
                      <span className="text-emerald-400 font-semibold inline-flex items-center gap-1">
                        <Check className="w-3.5 h-3.5" /> Saved
                      </span>
                    )}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      ) : (
        /* Standalone User Ratings View */
        <div className={`rounded-2xl border overflow-hidden ${cardBg}`}>
          {ratings.length === 0 ? (
            <div className="p-10 text-center text-xs text-gray-400">
              No standalone user ratings submitted yet.
            </div>
          ) : (
            <div className="divide-y divide-white/10 max-h-[540px] overflow-y-auto studio-scroll">
              {ratings.map((r) => (
                <div key={r.feedback_id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="space-y-1">
                    <div className="flex items-center gap-2.5">
                      <span className="font-mono text-[11px] font-bold text-amber-400">{r.feedback_id}</span>
                      <StarRating value={r.rating} readOnly size="sm" isDark={isDark} />
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-white/10 text-gray-300">
                        {r.source === 'welcome_popup' ? 'Welcome Popup' : 'Support Center'}
                      </span>
                    </div>
                    {r.feedback_text && (
                      <p className={`text-xs ${isDark ? 'text-gray-200' : 'text-gray-800'}`}>
                        "{r.feedback_text}"
                      </p>
                    )}
                    <div className="text-[11px] text-gray-400">
                      {r.name || 'Creator'} {r.email ? `(${r.email})` : ''}
                    </div>
                  </div>
                  <div className="text-[11px] text-gray-400 shrink-0">
                    {r.created_at.replace('T', ' ').slice(0, 16)} UTC
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
};

export default PrivateSupportManager;
