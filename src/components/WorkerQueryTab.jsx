import { useState, useEffect, useRef, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  Send,
  MessageCircle,
  Plus,
  X,
  Check,
  AlertTriangle,
  Play,
  CornerUpLeft,
  QrCode,
  ChevronDown,
} from 'lucide-react';
import {
  createQuery,
  isOverdueTaskQuery,
  extractOverdueTaskTitle,
  getQueryAlertSummary,
  formatCleanAlertMessage,
  isQueryReplied,
  isQueryAcknowledged,
  acknowledgeQuery,
  needsWorkerQueryAction,
} from '../lib/queries.js';
import { isLunchOverdueQuery } from '../lib/lunchBreak.js';
import { dayKeyFor } from '../lib/api.js';
import { getT, getLocaleForLang, useTextTranslator } from '../lib/i18n.js';

const CATEGORY_IDS = ['issue', 'supply', 'shift', 'question'];

const formatWhen = (iso, locale = undefined) => {
  if (!iso) return '';
  const d = new Date(iso);
  return `${d.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} · ${d.toLocaleTimeString(locale, {
    hour: 'numeric',
    minute: '2-digit',
  })}`;
};

export default function WorkerQueryTab({
  queries,
  profile,
  sops = [],
  completions = [],
  ackMap = {},
  onCreated,
  onOpenTask,
  onAckChange,
  onScanLunchQr,
  lunchReturnedToday = false,
  lang = 'en',
  t: tProp = null,
}) {
  const t = tProp || getT(lang);
  const locale = getLocaleForLang(lang);
  const categories = useMemo(
    () => CATEGORY_IDS.map((id) => ({ id, label: t(id) })),
    [t]
  );
  const [composerOpen, setComposerOpen] = useState(false);
  const [composerClosing, setComposerClosing] = useState(false);
  const [category, setCategory] = useState('issue');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sentNotice, setSentNotice] = useState('');

  // Inline response state for a specific delayed task or query
  const [replyingId, setReplyingId] = useState(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [replyBusy, setReplyBusy] = useState(false);
  const [replyError, setReplyError] = useState('');
  // Expand/collapse state for compact alert references
  const [expandedIds, setExpandedIds] = useState({});

  const toggleExpanded = (id) => {
    setExpandedIds((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const closeTimerRef = useRef(null);
  const inputRef = useRef(null);
  const noticeTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
      if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    };
  }, []);

  const showToast = (text) => {
    setSentNotice(text);
    if (noticeTimerRef.current) window.clearTimeout(noticeTimerRef.current);
    noticeTimerRef.current = window.setTimeout(() => setSentNotice(''), 2800);
  };

  const openComposer = () => {
    if (closeTimerRef.current) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setError('');
    setComposerClosing(false);
    setComposerOpen(true);
    window.setTimeout(() => inputRef.current?.focus?.(), 60);
  };

  const closeComposer = () => {
    if (closeTimerRef.current) window.clearTimeout(closeTimerRef.current);
    setComposerClosing(true);
    closeTimerRef.current = window.setTimeout(() => {
      setComposerOpen(false);
      setComposerClosing(false);
      closeTimerRef.current = null;
    }, 200);
  };

  const handleSend = async (e) => {
    e.preventDefault();
    const trimmed = message.trim();
    if (!trimmed) {
      setError(t('writeShortMsgFirst'));
      return;
    }
    setBusy(true);
    setError('');

    const { error: insertErr } = await createQuery({
      restaurantId: profile.restaurant_id,
      workerId: profile.id,
      category,
      message: trimmed,
    });

    setBusy(false);
    if (insertErr) {
      setError(insertErr.message || 'Could not send message.');
      return;
    }

    setMessage('');
    setCategory('issue');
    showToast(t('sentToManager'));
    closeComposer();
    onCreated?.();
  };

  const handleAcknowledge = (q) => {
    acknowledgeQuery(profile.id, q);
    onAckChange?.();
    showToast(t('acknowledged'));
  };

  const openInlineReply = (q) => {
    setReplyError('');
    if (replyingId === q.id) {
      setReplyingId(null);
      setReplyDraft('');
      return;
    }
    setReplyingId(q.id);
    setReplyDraft('');
  };

  const handleSendInlineReply = async (e, q, matchedTitle) => {
    e.preventDefault();
    const trimmed = replyDraft.trim();
    if (!trimmed) {
      setReplyError(t('writeShortReplyFirst'));
      return;
    }

    const isOverdue = isOverdueTaskQuery(q);
    const contextLabel = matchedTitle
      ? `Re: Delayed task "${matchedTitle}"`
      : `Re: "${String(q.message || '').slice(0, 60)}${String(q.message || '').length > 60 ? '...' : ''}"`;
    const composed = `${contextLabel} — ${trimmed}`;

    setReplyBusy(true);
    setReplyError('');
    const { error: insertErr } = await createQuery({
      restaurantId: profile.restaurant_id,
      workerId: profile.id,
      category: isOverdue ? 'issue' : q.category || 'question',
      message: composed,
    });
    setReplyBusy(false);

    if (insertErr) {
      setReplyError(insertErr.message || 'Could not send response.');
      return;
    }

    // Acknowledge the original item once the staff has responded to it
    acknowledgeQuery(profile.id, q);
    onAckChange?.();
    setReplyingId(null);
    setReplyDraft('');
    showToast(t('responseSent'));
    onCreated?.();
  };

  const enrichedQueries = useMemo(() => {
    const items = queries.map((q) => {
      const isLunchAlert = isLunchOverdueQuery(q);
      const isOverdueAlert = isOverdueTaskQuery(q);
      const isReplied = isQueryReplied(q);
      const overdueTitle = isOverdueAlert ? extractOverdueTaskTitle(q.message) : '';
      const matchedSop = overdueTitle
        ? sops.find((s) => String(s.title || '').trim().toLowerCase() === overdueTitle.toLowerCase())
        : null;
      const isTaskDone = isLunchAlert
        ? Boolean(lunchReturnedToday)
        : matchedSop
        ? matchedSop.type === 'onetime'
          ? Boolean(completions.find((c) => c.sop_id === matchedSop.id && c.completed_at))
          : Boolean(
              completions.find(
                (c) =>
                  c.sop_id === matchedSop.id &&
                  c.day_key === dayKeyFor(matchedSop.type) &&
                  c.completed_at
              )
            )
        : false;
      const isAcked = isQueryAcknowledged(q, ackMap);
      const needsAction =
        !isAcked && (isReplied || (isOverdueAlert && !isTaskDone) || (isLunchAlert && !isTaskDone));
      return {
        q,
        isLunchAlert,
        isOverdueAlert,
        isReplied,
        overdueTitle,
        matchedSop,
        isTaskDone,
        isAcked,
        needsAction,
      };
    });

    // Show items needing action (new replies / active delayed tasks / lunch alerts) first
    return items.sort((a, b) => {
      if (a.needsAction !== b.needsAction) return a.needsAction ? -1 : 1;
      return String(b.q.created_at || '').localeCompare(String(a.q.created_at || ''));
    });
  }, [queries, sops, completions, ackMap, lunchReturnedToday]);

  const actionCount = enrichedQueries.filter((i) => i.needsAction).length;
  const waitingCount = enrichedQueries.filter((i) => !i.isReplied && !i.isOverdueAlert && !i.isLunchAlert).length;

  const dynamicTexts = useMemo(() => {
    const arr = [];
    enrichedQueries.forEach((item) => {
      if (!item.isLunchAlert && !item.isOverdueAlert && item.q?.message) {
        arr.push(item.q.message);
      }
      if (item.q?.manager_reply) arr.push(item.q.manager_reply);
      if (item.overdueTitle) arr.push(item.overdueTitle);
    });
    return arr;
  }, [enrichedQueries]);
  const tr = useTextTranslator(dynamicTexts, lang);

  const floatingControls =
    typeof document !== 'undefined'
      ? createPortal(
          <div className="w-query-portal">
            <button
              type="button"
              className="w-query-fab"
              onClick={openComposer}
              aria-label={t('askReportBtn')}
            >
              <Plus size={22} strokeWidth={2.6} />
              <span>{t('askReportBtn')}</span>
            </button>

            {composerOpen && (
              <div
                className={`w-modal-backdrop ${composerClosing ? 'closing' : ''}`}
                onClick={closeComposer}
                role="dialog"
                aria-modal="true"
                aria-label={t('askReportBtn')}
              >
                <form
                  className={`w-modal-sheet ${composerClosing ? 'closing' : ''}`}
                  style={{ maxWidth: 460 }}
                  onClick={(e) => e.stopPropagation()}
                  onSubmit={handleSend}
                >
                  <div className="w-modal-head">
                    <div>
                      <h2 className="w-modal-title">{t('askReportBtn')}</h2>
                      <div className="w-modal-sub">
                        {t('askReportSub')}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="w-icon-btn"
                      onClick={closeComposer}
                      aria-label={t('cancel')}
                    >
                      <X size={22} />
                    </button>
                  </div>

                  <div className="w-cat-row" role="group" aria-label={t('messageLabel')}>
                    {categories.map((c) => (
                      <button
                        key={c.id}
                        type="button"
                        className={`w-cat-btn ${category === c.id ? 'active' : ''}`}
                        onClick={() => setCategory(c.id)}
                      >
                        {c.label}
                      </button>
                    ))}
                  </div>

                  <label className="w-label" htmlFor="query-message">
                    {t('messageLabel')}
                  </label>
                  <textarea
                    ref={inputRef}
                    id="query-message"
                    className="w-textarea"
                    rows={4}
                    value={message}
                    onChange={(e) => {
                      setMessage(e.target.value);
                      if (error) setError('');
                    }}
                    placeholder={t('tellManagerPlaceholder')}
                  />

                  {error && (
                    <div
                      role="alert"
                      style={{
                        color: '#dc2626',
                        fontSize: 14,
                        fontWeight: 800,
                        marginTop: 10,
                      }}
                    >
                      {error}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 10, marginTop: 16 }}>
                    <button
                      type="button"
                      className="w-btn w-btn-subtle"
                      style={{ flex: 1 }}
                      onClick={closeComposer}
                    >
                      {t('cancel')}
                    </button>
                    <button
                      type="submit"
                      className="w-btn w-btn-primary"
                      disabled={busy}
                      style={{ flex: 2 }}
                    >
                      <Send size={17} />
                      <span>{busy ? t('sending') : t('sendToManager')}</span>
                    </button>
                  </div>
                </form>
              </div>
            )}
          </div>,
          document.body
        )
      : null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 14, paddingBottom: 164 }}>
      <div>
        <h1
          style={{
            fontSize: 26,
            fontWeight: 900,
            letterSpacing: '-0.02em',
            margin: 0,
            color: 'var(--w-ink)',
          }}
        >
          {t('queriesTitle')}
        </h1>
        <div className="m-meta-line w-num">
          {actionCount > 0
            ? `${actionCount} ${t('toReview')} · ${queries.length} ${t('total')}`
            : waitingCount > 0
            ? `${t('allCaughtUp')} · ${waitingCount} ${t('awaitingReply')}`
            : queries.length > 0
            ? `${t('allCaughtUp')} · ${queries.length} ${t('total')}`
            : t('raiseQuestionSub')}
        </div>
      </div>

      {sentNotice && (
        <div
          role="status"
          style={{
            padding: '10px 14px',
            borderRadius: 14,
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: 14,
            fontWeight: 800,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 8,
            width: 'fit-content',
          }}
        >
          <Check size={16} strokeWidth={2.8} />
          <span>{sentNotice}</span>
        </div>
      )}

      {enrichedQueries.length === 0 ? (
        <div className="w-query-card" style={{ textAlign: 'center', alignItems: 'center', padding: '44px 20px' }}>
          <MessageCircle size={28} color="#52524e" />
          <div style={{ fontSize: 17.5, fontWeight: 800, color: '#141414' }}>{t('noQueriesYet')}</div>
          <div style={{ fontSize: 14.5, fontWeight: 600, color: '#52524e' }}>
            {t('tapAskReport')}
          </div>
        </div>
      ) : (
        <div className="w-task-list">
          {enrichedQueries.map(
            ({ q, isLunchAlert, isOverdueAlert, isReplied, overdueTitle, matchedSop, isTaskDone, isAcked, needsAction }) => {
              const isAlert = isOverdueAlert || isLunchAlert;
              const isInlineOpen = replyingId === q.id;
              const isExpanded = Boolean(expandedIds[q.id]) || isInlineOpen;
              const canDoTask = Boolean(isOverdueAlert && matchedSop && !isTaskDone && onOpenTask);
              const canScanLunch = Boolean(isLunchAlert && !isTaskDone && onScanLunchQr);
              const showAckBtn = needsAction;
              const staffName = String(profile?.full_name || '').trim();
              const summary = getQueryAlertSummary(q, staffName, {
                lateLunch: t('lateLunchTitle'),
                overdueTask: t('overdueTaskTitle'),
                issue: t('issue'),
                supply: t('supply'),
                shift: t('shift'),
                question: t('question'),
              });
              const cleanAlertBody = isAlert
                ? formatCleanAlertMessage(summary, {
                    t,
                    isDone: isTaskDone,
                    taskLabel: overdueTitle ? tr(overdueTitle) : '',
                  })
                : tr(q.message);

              const cardClass = [
                'w-query-card',
                isAlert ? 'is-compact-alert' : '',
                isExpanded ? 'is-expanded' : '',
                isAlert && !isTaskDone && !isAcked
                  ? 'is-overdue'
                  : isReplied && !isAcked
                  ? 'is-unread'
                  : isAcked
                  ? 'is-acked'
                  : '',
              ]
                .filter(Boolean)
                .join(' ');

              const statusPill = isAlert && isTaskDone ? (
                <span className="w-query-pill is-done">
                  <Check size={12} strokeWidth={3} />
                  <span>{isLunchAlert ? t('returned') : t('taskDone')}</span>
                </span>
              ) : isReplied && !isAcked ? (
                <span className="w-query-pill is-new">{t('newReply')}</span>
              ) : isAlert && !isAcked ? (
                <span className="w-query-pill is-overdue">{t('actionNeeded')}</span>
              ) : isAcked ? (
                <span className="w-query-pill is-done">
                  <Check size={12} strokeWidth={3} />
                  <span>{t('acknowledged')}</span>
                </span>
              ) : (
                <span className="w-query-pill is-wait">{t('sentWaiting')}</span>
              );

              if (isAlert) {
                return (
                  <div key={q.id} className={cardClass}>
                    <button
                      type="button"
                      className="w-query-summary-btn"
                      onClick={() => toggleExpanded(q.id)}
                      aria-expanded={isExpanded}
                    >
                      <div className="w-query-summary-left">
                        <div className="w-query-summary-title">
                          {!isTaskDone && <AlertTriangle size={14} color="#dc2626" style={{ flexShrink: 0 }} />}
                          <span>{summary.title}</span>
                        </div>
                        <div className="w-query-summary-time w-num">
                          {formatWhen(q.created_at, locale)}
                        </div>
                      </div>
                      <div className="w-query-summary-right">
                        {statusPill}
                        <ChevronDown
                          size={16}
                          className={`w-query-chevron ${isExpanded ? 'is-open' : ''}`}
                          aria-hidden="true"
                        />
                      </div>
                    </button>

                    {isExpanded && (
                      <div className="w-query-expanded-body">
                        <div className="w-query-message">{cleanAlertBody}</div>

                        {isReplied && (
                          <div className={`w-query-reply ${!isAcked ? 'is-new' : ''}`}>
                            <div className="w-query-reply-head w-num">
                              {t('managerOwnerReply')}{q.replied_at ? ` · ${formatWhen(q.replied_at, locale)}` : ''}
                            </div>
                            <div className="w-query-reply-body">{tr(q.manager_reply)}</div>
                          </div>
                        )}

                        {isInlineOpen ? (
                          <form
                            className="w-query-inline-form"
                            onSubmit={(e) => handleSendInlineReply(e, q, overdueTitle)}
                          >
                            <label className="w-label" htmlFor={`inline-reply-${q.id}`} style={{ marginBottom: 0 }}>
                              {isLunchAlert
                                ? t('explainLateLunch')
                                : t('respondDelayedTask')}
                            </label>
                            <textarea
                              id={`inline-reply-${q.id}`}
                              className="w-textarea"
                              rows={2}
                              value={replyDraft}
                              onChange={(e) => {
                                setReplyDraft(e.target.value);
                                if (replyError) setReplyError('');
                              }}
                              placeholder={t('addUpdatePlaceholder')}
                            />
                            {replyError && (
                              <div style={{ color: '#dc2626', fontSize: 13, fontWeight: 800 }}>
                                {replyError}
                              </div>
                            )}
                            <div className="w-query-actions" style={{ justifyContent: 'flex-end' }}>
                              <button
                                type="button"
                                className="w-btn w-btn-subtle w-btn-sm"
                                onClick={() => {
                                  setReplyingId(null);
                                  setReplyDraft('');
                                  setReplyError('');
                                }}
                              >
                                {t('cancel')}
                              </button>
                              <button
                                type="submit"
                                className="w-btn w-btn-primary w-btn-sm"
                                disabled={replyBusy}
                              >
                                <Send size={14} />
                                <span>{replyBusy ? t('sending') : t('send')}</span>
                              </button>
                            </div>
                          </form>
                        ) : (
                          <div className="w-query-actions">
                            {canDoTask && (
                              <button
                                type="button"
                                className="w-btn w-btn-danger w-btn-sm"
                                onClick={(e) => onOpenTask(matchedSop, e)}
                              >
                                <Play size={14} fill="currentColor" />
                                <span>{t('doTask')}</span>
                              </button>
                            )}
                            {canScanLunch && (
                              <button
                                type="button"
                                className="w-btn w-btn-danger w-btn-sm"
                                onClick={(e) => onScanLunchQr(e)}
                              >
                                <QrCode size={14} />
                                <span>{t('scanQr')}</span>
                              </button>
                            )}
                            {showAckBtn && (
                              <button
                                type="button"
                                className={`w-btn w-btn-sm ${canDoTask || canScanLunch ? 'w-btn-subtle' : 'w-btn-green'}`}
                                onClick={() => handleAcknowledge(q)}
                              >
                                <Check size={15} strokeWidth={2.8} />
                                <span>{t('acknowledge')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="w-btn w-btn-subtle w-btn-sm"
                              onClick={() => openInlineReply(q)}
                            >
                              <CornerUpLeft size={14} />
                              <span>{t('respond')}</span>
                            </button>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              }

              return (
                <div key={q.id} className={cardClass}>
                  <button
                    type="button"
                    className="w-query-summary-btn"
                    onClick={() => toggleExpanded(q.id)}
                    aria-expanded={isExpanded}
                  >
                    <div className="w-query-summary-left">
                      <div className="w-query-summary-title">
                        <span>{summary.title}</span>
                      </div>
                      <div className="w-query-summary-time w-num">
                        {formatWhen(q.created_at, locale)}
                      </div>
                    </div>
                    <div className="w-query-summary-right">
                      {statusPill}
                      <ChevronDown
                        size={16}
                        className={`w-query-chevron ${isExpanded ? 'is-open' : ''}`}
                        aria-hidden="true"
                      />
                    </div>
                  </button>

                  {isExpanded && (
                    <div className="w-query-expanded-body">
                      <div className="w-query-message">{tr(q.message)}</div>

                      {isReplied && (
                        <div className={`w-query-reply ${!isAcked ? 'is-new' : ''}`}>
                          <div className="w-query-reply-head w-num">
                            {t('managerOwnerReply')}{q.replied_at ? ` · ${formatWhen(q.replied_at, locale)}` : ''}
                          </div>
                          <div className="w-query-reply-body">{tr(q.manager_reply)}</div>
                        </div>
                      )}

                      {isInlineOpen ? (
                        <form
                          className="w-query-inline-form"
                          onSubmit={(e) => handleSendInlineReply(e, q, overdueTitle)}
                        >
                          <label className="w-label" htmlFor={`inline-reply-${q.id}`} style={{ marginBottom: 0 }}>
                            {t('sendFollowUp')}
                          </label>
                          <textarea
                            id={`inline-reply-${q.id}`}
                            className="w-textarea"
                            rows={2}
                            value={replyDraft}
                            onChange={(e) => {
                              setReplyDraft(e.target.value);
                              if (replyError) setReplyError('');
                            }}
                            placeholder={t('writeReplyPlaceholder')}
                          />
                          {replyError && (
                            <div style={{ color: '#dc2626', fontSize: 13, fontWeight: 800 }}>
                              {replyError}
                            </div>
                          )}
                          <div className="w-query-actions" style={{ justifyContent: 'flex-end' }}>
                            <button
                              type="button"
                              className="w-btn w-btn-subtle w-btn-sm"
                              onClick={() => {
                                setReplyingId(null);
                                setReplyDraft('');
                                setReplyError('');
                              }}
                            >
                              {t('cancel')}
                            </button>
                            <button
                              type="submit"
                              className="w-btn w-btn-primary w-btn-sm"
                              disabled={replyBusy}
                            >
                              <Send size={14} />
                              <span>{replyBusy ? t('sending') : t('send')}</span>
                            </button>
                          </div>
                        </form>
                      ) : (
                        (showAckBtn || isReplied) && (
                          <div className="w-query-actions">
                            {showAckBtn && (
                              <button
                                type="button"
                                className="w-btn w-btn-sm w-btn-green"
                                onClick={() => handleAcknowledge(q)}
                              >
                                <Check size={15} strokeWidth={2.8} />
                                <span>{t('acknowledge')}</span>
                              </button>
                            )}
                            <button
                              type="button"
                              className="w-btn w-btn-subtle w-btn-sm"
                              onClick={() => openInlineReply(q)}
                            >
                              <CornerUpLeft size={14} />
                              <span>{t('respond')}</span>
                            </button>
                          </div>
                        )
                      )}
                    </div>
                  )}
                </div>
              );
            }
          )}
        </div>
      )}

      {floatingControls}
    </div>
  );
}
