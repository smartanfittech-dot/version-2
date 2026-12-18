/**
 * Support Centre
 *
 * Port of the portal's `dashboard/<role>/support/page.js`: stat cards, quick-help
 * links, search + status filter, ticket list, the New Ticket modal, and the
 * ticket detail modal with its chat thread and reply box.
 *
 * Tickets persist to localStorage so creating one, replying and resolving it all
 * survive a reload without a backend.
 */

'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ROLE_LABELS, type Role } from '@/config/rbac';
import { useCurrentUser } from '@/lib/auth/UserContext';
import {
  AlertCircle,
  BookOpen,
  CheckCircle,
  ChevronDown,
  Clock,
  ExternalLink,
  Filter,
  HelpCircle,
  Mail,
  MessageSquare,
  Phone,
  Plus,
  RefreshCw,
  Search,
  Send,
  TicketCheck,
  Trash2,
  X,
} from '@/components/icons';
import { TICKETS_KEY, loadJSON, saveJSON } from './program-data';

type TicketStatus = 'open' | 'in_progress' | 'resolved' | 'closed';
type TicketPriority = 'low' | 'medium' | 'high' | 'urgent';
type TicketCategory = 'general' | 'technical' | 'feature' | 'bug' | 'clinical';

interface ChatMessage {
  id: string;
  sender: string;
  senderName: string;
  message: string;
  timestamp: number;
}

interface SupportTicket {
  id: string;
  ticketId: string;
  subject: string;
  reason: string;
  category: TicketCategory;
  priority: TicketPriority;
  status: TicketStatus;
  recipient: string;
  recipientName: string;
  createdBy: string;
  createdByName: string;
  createdAt: number;
  chatHistory: ChatMessage[];
}

const RECIPIENT_LABELS: Record<string, string> = {
  support: 'Smartan Support',
  doctor: 'Admin',
  physio: 'Physiotherapist',
  all: 'Everyone (broadcast)',
};

const CATEGORY_LABELS: Record<TicketCategory, string> = {
  general: 'General',
  technical: 'Technical',
  feature: 'Feature Request',
  bug: 'Bug Report',
  clinical: 'Clinical',
};

const STATUS_BADGES: Record<TicketStatus, { label: string; cls: string }> = {
  open: { label: 'Open', cls: 'bg-amber-50 text-amber-700' },
  in_progress: { label: 'In Progress', cls: 'bg-blue-50 text-blue-700' },
  resolved: { label: 'Resolved', cls: 'bg-sr-primary-soft text-sr-primary-hover' },
  closed: { label: 'Closed', cls: 'bg-sr-page text-sr-body' },
};

const PRIORITY_BADGES: Record<TicketPriority, string> = {
  low: 'bg-sr-page text-sr-body',
  medium: 'bg-blue-50 text-blue-700',
  high: 'bg-orange-50 text-orange-700',
  urgent: 'bg-red-50 text-red-700',
};


function formatTimeAgo(ts: number, now: number): string {
  if (!now) return '';
  const diff = Math.max(0, now - ts);
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return 'just now';
  if (mins < 60) return `${mins} min ago`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `${hours} hour${hours > 1 ? 's' : ''} ago`;
  const days = Math.floor(hours / 24);
  if (days === 1) return 'yesterday';
  if (days < 30) return `${days} days ago`;
  return new Date(ts).toLocaleDateString();
}

export default function SupportCenter({
  role,
  initialTickets,
}: {
  role: Role;
  /** Read from Firestore server-side; locally raised tickets layer on top. */
  initialTickets: SupportTicket[];
}) {
  const [tickets, setTickets] = useState<SupportTicket[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | TicketStatus>('all');
  const [scope, setScope] = useState<'all' | 'inbox' | 'sent'>('all');
  const [priorityFilter, setPriorityFilter] = useState<'all' | TicketPriority>('all');
  const [showNewTicketModal, setShowNewTicketModal] = useState(false);
  const [selectedTicket, setSelectedTicket] = useState<SupportTicket | null>(null);
  const [saving, setSaving] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [now, setNow] = useState(0);

  const [ticketForm, setTicketForm] = useState({
    recipient: 'support',
    subject: '',
    category: 'general' as TicketCategory,
    priority: 'medium' as TicketPriority,
    description: '',
  });

  const chatBottomRef = useRef<HTMLDivElement | null>(null);

  // From the server-verified session, so tickets are always attributed to the
  // account that actually raised them.
  const me = useCurrentUser();
  const myEmail = me.email;
  const myName = me.name || ROLE_LABELS[role];

  useEffect(() => {
    setTickets(loadJSON<SupportTicket[]>(TICKETS_KEY, initialTickets));
    setNow(Date.now());
  }, [initialTickets]);

  useEffect(() => {
    chatBottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [selectedTicket?.chatHistory.length]);

  const persist = (next: SupportTicket[]) => {
    setTickets(next);
    saveJSON(TICKETS_KEY, next);
  };

  /**
   * Who may see a ticket. Without this every role saw every ticket and the
   * "Send to" field was decorative.
   *   - anything I raised (my Sent items)
   *   - anything addressed to my role
   *   - broadcasts
   * Tickets raised to Smartan Support stay private to their author.
   */
  const canSee = (t: SupportTicket) =>
    t.createdBy === myEmail || t.recipient === role || t.recipient === 'all';

  const visibleTickets = useMemo(
    () => tickets.filter(canSee),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [tickets, myEmail, role]
  );

  const scopedTickets = useMemo(() => {
    if (scope === 'inbox') return visibleTickets.filter((t) => t.createdBy !== myEmail);
    if (scope === 'sent') return visibleTickets.filter((t) => t.createdBy === myEmail);
    return visibleTickets;
  }, [visibleTickets, scope, myEmail]);

  const stats = useMemo(
    () => ({
      total: visibleTickets.length,
      open: visibleTickets.filter((t) => t.status === 'open').length,
      inProgress: visibleTickets.filter((t) => t.status === 'in_progress').length,
      resolved: visibleTickets.filter((t) => t.status === 'resolved' || t.status === 'closed').length,
    }),
    [visibleTickets]
  );

  const filteredTickets = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return scopedTickets
      .filter((t) => statusFilter === 'all' || t.status === statusFilter)
      .filter((t) => priorityFilter === 'all' || t.priority === priorityFilter)
      .filter(
        (t) =>
          !q ||
          t.subject.toLowerCase().includes(q) ||
          t.reason.toLowerCase().includes(q) ||
          t.ticketId.toLowerCase().includes(q)
      )
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [scopedTickets, statusFilter, priorityFilter, searchQuery]);

  const handleSubmitTicket = (e: React.SyntheticEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!ticketForm.subject.trim() || !ticketForm.description.trim()) return;

    setSaving(true);
    const stamp = Date.now();
    const created: SupportTicket = {
      id: `t_${stamp}`,
      ticketId: `TKT-${String(1043 + tickets.length)}`,
      subject: ticketForm.subject.trim(),
      reason: ticketForm.description.trim(),
      category: ticketForm.category,
      priority: ticketForm.priority,
      status: 'open',
      recipient: ticketForm.recipient,
      recipientName: RECIPIENT_LABELS[ticketForm.recipient] || ticketForm.recipient,
      createdBy: myEmail,
      createdByName: myName,
      createdAt: stamp,
      chatHistory: [
        {
          id: `m_${stamp}`,
          sender: myEmail,
          senderName: myName,
          message: ticketForm.description.trim(),
          timestamp: stamp,
        },
      ],
    };

    persist([created, ...tickets]);
    setTicketForm({ recipient: 'support', subject: '', category: 'general', priority: 'medium', description: '' });
    setSaving(false);
    setShowNewTicketModal(false);
    setSelectedTicket(created);
  };

  const handleDeleteTicket = (id: string) => {
    persist(tickets.filter((t) => t.id !== id));
    if (selectedTicket?.id === id) setSelectedTicket(null);
  };

  const handleSendReply = () => {
    if (!selectedTicket || !replyText.trim()) return;
    const stamp = Date.now();
    const message: ChatMessage = {
      id: `m_${stamp}`,
      sender: myEmail,
      senderName: myName,
      message: replyText.trim(),
      timestamp: stamp,
    };
    const updated: SupportTicket = {
      ...selectedTicket,
      status: selectedTicket.status === 'open' ? 'in_progress' : selectedTicket.status,
      chatHistory: [...selectedTicket.chatHistory, message],
    };
    persist(tickets.map((t) => (t.id === updated.id ? updated : t)));
    setSelectedTicket(updated);
    setReplyText('');
  };

  const handleReplyKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendReply();
    }
  };

  const setTicketStatus = (status: TicketStatus) => {
    if (!selectedTicket) return;
    const updated = { ...selectedTicket, status };
    persist(tickets.map((t) => (t.id === updated.id ? updated : t)));
    setSelectedTicket(updated);
  };

  const StatusBadge = ({ status }: { status: TicketStatus }) => (
    <span className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${STATUS_BADGES[status].cls}`}>
      {STATUS_BADGES[status].label}
    </span>
  );

  const PriorityBadge = ({ priority }: { priority: TicketPriority }) => (
    <span className={`inline-flex items-center text-xs px-2 py-0.5 rounded-full font-medium ${PRIORITY_BADGES[priority]}`}>
      {priority.charAt(0).toUpperCase() + priority.slice(1)}
    </span>
  );

  const recipientOptions =
    role === 'doctor' ? ['support', 'physio', 'all'] : ['support', 'doctor', 'all'];

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-sr-ink">Support</h1>
          <p className="text-sr-muted mt-1">Get help and manage support tickets</p>
        </div>
        <button
          onClick={() => setShowNewTicketModal(true)}
          className="inline-flex items-center gap-2 px-4 py-2 bg-sr-primary text-white rounded-lg hover:bg-sr-primary-hover transition"
        >
          <Plus size={20} />
          New Ticket
        </button>
      </div>

      {/* Stats */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total', value: stats.total, tint: 'bg-blue-100 text-blue-600', Icon: TicketCheck },
          { label: 'Open', value: stats.open, tint: 'bg-amber-100 text-amber-600', Icon: AlertCircle },
          { label: 'In Progress', value: stats.inProgress, tint: 'bg-blue-100 text-blue-600', Icon: Clock },
          { label: 'Resolved', value: stats.resolved, tint: 'bg-sr-primary-soft text-sr-primary', Icon: CheckCircle },
        ].map((s) => (
          <div key={s.label} className="bg-white rounded-xl shadow-sm border border-sr-line p-4">
            <div className="flex items-center gap-3">
              <div className={`w-10 h-10 rounded-lg flex items-center justify-center ${s.tint}`}>
                <s.Icon size={20} />
              </div>
              <div>
                <p className="text-sm text-sr-muted">{s.label}</p>
                <p className="text-xl font-bold text-sr-ink">{s.value}</p>
              </div>
            </div>
          </div>
        ))}
      </div>

      {/* Quick help */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <a href="#" className="bg-white rounded-xl shadow-sm border border-sr-line p-5 hover:shadow-md transition group">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-blue-100 text-blue-600 rounded-xl flex items-center justify-center group-hover:bg-blue-200 transition">
              <BookOpen size={24} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-sr-ink">Documentation</h3>
              <p className="text-sm text-sr-muted">Browse help articles</p>
            </div>
            <span className="text-gray-400 ml-auto">
              <ExternalLink size={20} />
            </span>
          </div>
        </a>
        <a
          href="mailto:support@smartan.ai"
          className="bg-white rounded-xl shadow-sm border border-sr-line p-5 hover:shadow-md transition group"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-sr-primary-soft text-sr-primary rounded-xl flex items-center justify-center group-hover:bg-sr-primary/15 transition">
              <Mail size={24} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-sr-ink">Email Support</h3>
              <p className="text-sm text-sr-muted">support@smartan.ai</p>
            </div>
            <span className="text-gray-400 ml-auto">
              <ExternalLink size={20} />
            </span>
          </div>
        </a>
        <a
          href="tel:+919791166986"
          className="bg-white rounded-xl shadow-sm border border-sr-line p-5 hover:shadow-md transition group"
        >
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 bg-purple-100 text-purple-600 rounded-xl flex items-center justify-center group-hover:bg-purple-200 transition">
              <Phone size={24} />
            </div>
            <div>
              <h3 className="text-base font-semibold text-sr-ink">Phone Support</h3>
              <p className="text-sm text-sr-muted">+91 9791166986</p>
            </div>
            <span className="text-gray-400 ml-auto">
              <ExternalLink size={20} />
            </span>
          </div>
        </a>
      </div>

      {/* Filters */}
      <div className="bg-white rounded-xl shadow-sm border border-sr-line p-4">
        <div className="flex flex-col md:flex-row gap-4">
          <div className="flex-1 relative">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400">
              <Search size={20} />
            </span>
            <input
              type="text"
              placeholder="Search tickets..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="text-sr-ink w-full pl-10 pr-4 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
            />
          </div>
          <div className="flex items-center gap-1 bg-sr-page rounded-lg p-1">
            {(['all', 'inbox', 'sent'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setScope(s)}
                className={`px-3 py-1.5 rounded-md text-sm font-semibold capitalize transition-colors ${
                  scope === s ? 'bg-white text-sr-primary-hover shadow-sm' : 'text-sr-muted hover:text-gray-700'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-2">
            <span className="text-gray-400">
              <Filter size={20} />
            </span>
            <select
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | TicketStatus)}
              className="text-sr-ink px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
            >
              <option value="all">All Status</option>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
            </select>
            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value as 'all' | TicketPriority)}
              className="text-sr-ink px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
            >
              <option value="all">All Priority</option>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="urgent">Urgent</option>
            </select>
          </div>
          <button
            onClick={() => setNow(Date.now())}
            className="p-2 text-gray-400 hover:text-gray-600 hover:bg-sr-shelf rounded-lg"
            title="Refresh"
          >
            <RefreshCw size={20} />
          </button>
        </div>
      </div>

      {/* Ticket list */}
      <div className="bg-white rounded-xl shadow-sm border border-sr-line overflow-hidden">
        {filteredTickets.length === 0 ? (
          <div className="p-12 text-center">
            <span className="inline-block text-gray-300 mb-4">
              <HelpCircle size={48} />
            </span>
            <h3 className="text-lg font-medium text-sr-ink mb-2">No tickets found</h3>
            <p className="text-sr-muted mb-4">
              {searchQuery || statusFilter !== 'all'
                ? 'Try adjusting your search or filters'
                : "You haven't created any support tickets yet"}
            </p>
            {!searchQuery && (
              <button
                onClick={() => setShowNewTicketModal(true)}
                className="inline-flex items-center gap-2 px-4 py-2 bg-sr-primary text-white rounded-lg hover:bg-sr-primary-hover transition"
              >
                <Plus size={20} />
                Create Ticket
              </button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-sr-line">
            {filteredTickets.map((ticket) => (
              <div
                key={ticket.id}
                className="p-4 hover:bg-sr-shelf transition cursor-pointer"
                onClick={() => setSelectedTicket(ticket)}
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-xs text-gray-400 font-mono">{ticket.ticketId}</span>
                      <h3 className="text-sm font-semibold text-sr-ink truncate">{ticket.subject}</h3>
                      <StatusBadge status={ticket.status} />
                      <PriorityBadge priority={ticket.priority} />
                      <span className="inline-flex items-center text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                        From: {ticket.createdByName}
                      </span>
                      <span className="inline-flex items-center text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600">
                        To: {ticket.recipientName}
                      </span>
                    </div>
                    <p className="text-sm text-sr-muted mt-1 truncate">{ticket.reason}</p>
                    <div className="flex items-center gap-4 mt-2 text-xs text-gray-400">
                      <span>{CATEGORY_LABELS[ticket.category]}</span>
                      <span>Created {formatTimeAgo(ticket.createdAt, now)}</span>
                      <span>
                        {ticket.chatHistory.length} message{ticket.chatHistory.length === 1 ? '' : 's'}
                      </span>
                    </div>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    {ticket.createdBy === myEmail && (
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDeleteTicket(ticket.id);
                        }}
                        className="p-1.5 text-gray-300 hover:text-red-500 hover:bg-red-50 rounded-lg"
                        title="Delete ticket"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                    <span className="text-gray-400 -rotate-90">
                      <ChevronDown size={20} />
                    </span>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* New ticket modal */}
      {showNewTicketModal && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-lg w-full p-6 max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg font-semibold text-sr-ink">New Support Ticket</h2>
              <button onClick={() => setShowNewTicketModal(false)} className="p-1 hover:bg-sr-shelf rounded text-sr-muted">
                <X size={20} />
              </button>
            </div>

            <form onSubmit={handleSubmitTicket} className="space-y-4">
              <div>
                <label className="block text-sm font-medium text-sr-body mb-1">Send to</label>
                <select
                  value={ticketForm.recipient}
                  onChange={(e) => setTicketForm({ ...ticketForm, recipient: e.target.value })}
                  className="w-full px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30 text-sr-ink"
                >
                  {recipientOptions.map((r) => (
                    <option key={r} value={r}>
                      {RECIPIENT_LABELS[r]}
                    </option>
                  ))}
                </select>
                <p className="text-xs text-gray-400 mt-1">
                  {ticketForm.recipient === 'all'
                    ? 'Broadcast — visible to everyone in your organization.'
                    : `Visible to ${RECIPIENT_LABELS[ticketForm.recipient]} and you.`}
                </p>
              </div>

              <div>
                <label className="block text-sm font-medium text-sr-body mb-1">Subject *</label>
                <input
                  type="text"
                  value={ticketForm.subject}
                  onChange={(e) => setTicketForm({ ...ticketForm, subject: e.target.value })}
                  placeholder="Brief summary of your issue"
                  required
                  className="w-full px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30 text-sr-ink"
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-medium text-sr-body mb-1">Category</label>
                  <select
                    value={ticketForm.category}
                    onChange={(e) => setTicketForm({ ...ticketForm, category: e.target.value as TicketCategory })}
                    className="w-full px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30 text-sr-ink"
                  >
                    <option value="general">General</option>
                    <option value="technical">Technical</option>
                    <option value="clinical">Clinical</option>
                    <option value="feature">Feature Request</option>
                    <option value="bug">Bug Report</option>
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-medium text-sr-body mb-1">Priority</label>
                  <select
                    value={ticketForm.priority}
                    onChange={(e) => setTicketForm({ ...ticketForm, priority: e.target.value as TicketPriority })}
                    className="w-full px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30 text-sr-ink"
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-sm font-medium text-sr-body mb-1">Description *</label>
                <textarea
                  value={ticketForm.description}
                  onChange={(e) => setTicketForm({ ...ticketForm, description: e.target.value })}
                  placeholder="Please describe your issue..."
                  required
                  rows={5}
                  className="w-full px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30 resize-none text-sr-ink"
                />
              </div>

              <div className="flex gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowNewTicketModal(false)}
                  disabled={saving}
                  className="flex-1 px-4 py-2 border border-sr-line text-sr-body rounded-lg hover:bg-sr-shelf transition disabled:opacity-50"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 px-4 py-2 bg-sr-primary text-white rounded-lg hover:bg-sr-primary-hover transition disabled:opacity-50 flex items-center justify-center gap-2"
                >
                  <Send size={16} />
                  {saving ? 'Submitting...' : 'Submit Ticket'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Ticket detail modal */}
      {selectedTicket && (
        <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
          <div className="bg-white rounded-xl max-w-2xl w-full flex flex-col max-h-[90vh]">
            <div className="p-6 border-b border-sr-line flex-shrink-0">
              <div className="flex items-start justify-between gap-4">
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-gray-400 font-mono">{selectedTicket.ticketId}</span>
                    <h2 className="text-lg font-semibold text-sr-ink">{selectedTicket.subject}</h2>
                  </div>
                  <div className="flex items-center gap-2 mt-1 flex-wrap">
                    <StatusBadge status={selectedTicket.status} />
                    <PriorityBadge priority={selectedTicket.priority} />
                    <span className="inline-flex items-center text-xs px-2 py-0.5 rounded-full bg-slate-100 text-slate-600">
                      From: {selectedTicket.createdByName}
                    </span>
                    <span className="inline-flex items-center text-xs px-2 py-0.5 rounded-full bg-indigo-50 text-indigo-600">
                      To: {selectedTicket.recipientName}
                    </span>
                    <span className="text-xs text-gray-400">{CATEGORY_LABELS[selectedTicket.category]}</span>
                  </div>
                </div>
                <button
                  onClick={() => {
                    setSelectedTicket(null);
                    setReplyText('');
                  }}
                  className="p-1 hover:bg-sr-shelf rounded flex-shrink-0 text-sr-muted"
                >
                  <X size={20} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-y-auto p-6 space-y-3">
              {selectedTicket.chatHistory.length === 0 ? (
                <div className="text-center py-8 text-gray-400">
                  <span className="inline-block opacity-40 mb-2">
                    <MessageSquare size={32} />
                  </span>
                  <p className="text-sm">No messages yet</p>
                </div>
              ) : (
                <>
                  {selectedTicket.chatHistory.map((msg) => {
                    const isMe = msg.sender === myEmail;
                    return (
                      <div key={msg.id} className={`flex ${isMe ? 'justify-end' : 'justify-start'}`}>
                        <div
                          className={`max-w-[75%] px-4 py-2.5 rounded-2xl ${
                            isMe ? 'bg-sr-primary text-white rounded-br-sm' : 'bg-sr-page text-sr-ink rounded-bl-sm'
                          }`}
                        >
                          {!isMe && <p className="text-xs font-medium mb-1 text-sr-muted">{msg.senderName}</p>}
                          <p className="text-sm">{msg.message}</p>
                          <p className={`text-xs mt-1 ${isMe ? 'text-white/80' : 'text-gray-400'}`}>
                            {formatTimeAgo(msg.timestamp, now)}
                          </p>
                        </div>
                      </div>
                    );
                  })}
                  <div ref={chatBottomRef} />
                </>
              )}
            </div>

            {selectedTicket.status !== 'closed' && selectedTicket.status !== 'resolved' ? (
              <div className="p-4 border-t border-sr-line flex-shrink-0 space-y-3">
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={replyText}
                    onChange={(e) => setReplyText(e.target.value)}
                    onKeyDown={handleReplyKeyDown}
                    placeholder="Type your reply... (Enter to send)"
                    className="text-sr-ink flex-1 px-3 py-2 border border-sr-line rounded-lg focus:outline-none focus:ring-2 focus:ring-sr-primary/30"
                  />
                  <button
                    onClick={handleSendReply}
                    disabled={!replyText.trim()}
                    className="px-4 py-2 bg-sr-primary text-white rounded-lg hover:bg-sr-primary-hover transition disabled:opacity-50 flex items-center gap-1"
                  >
                    <Send size={16} />
                  </button>
                </div>
                <button
                  onClick={() => setTicketStatus('resolved')}
                  className="text-sm font-medium text-sr-primary hover:text-sr-primary-hover"
                >
                  Mark as resolved
                </button>
              </div>
            ) : (
              <div className="p-4 border-t border-sr-line flex-shrink-0 flex items-center justify-between">
                <p className="text-sm text-sr-muted">This ticket is {STATUS_BADGES[selectedTicket.status].label.toLowerCase()}.</p>
                <button
                  onClick={() => setTicketStatus('open')}
                  className="text-sm font-medium text-sr-primary hover:text-sr-primary-hover"
                >
                  Reopen ticket
                </button>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
