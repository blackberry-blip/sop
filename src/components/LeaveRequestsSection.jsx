import { useState, useMemo } from 'react';
import { Check, XCircle, CalendarDays, ArrowRightLeft } from 'lucide-react';
import { approveLeaveRequest, rejectLeaveRequest } from '../lib/leaves.js';
import { formatDateRangeShort } from '../lib/handovers.js';
import { todayKey } from '../lib/api.js';

function rangesOverlap(startA, endA, startB, endB) {
  const sA = String(startA || '').slice(0, 10);
  const eA = String(endA || sA).slice(0, 10);
  const sB = String(startB || '').slice(0, 10);
  const eB = String(endB || sB).slice(0, 10);
  if (!sA || !sB) return false;
  return sA <= eB && sB <= eA;
}

export default function LeaveRequestsSection({
  leaves = [],
  workers = [],
  sops = [],
  attendanceLogs = [],
  managerId,
  syncNotice = '',
  onChange,
}) {
  const [rejectingId, setRejectingId] = useState(null);
  const [rejectReason, setRejectReason] = useState('');
  const [handoverOverrides, setHandoverOverrides] = useState({});
  const [busyId, setBusyId] = useState(null);
  const [errorMsg, setErrorMsg] = useState('');

  const workerMap = useMemo(() => {
    const m = new Map();
    workers.forEach((w) => m.set(w.id, w));
    return m;
  }, [workers]);

  const sortedLeaves = useMemo(() => {
    const rank = { pending: 0, approved: 1, rejected: 2 };
    return [...leaves].sort((a, b) => {
      const ra = rank[a.status] ?? 9;
      const rb = rank[b.status] ?? 9;
      if (ra !== rb) return ra - rb;
      return String(b.created_at || '').localeCompare(String(a.created_at || ''));
    });
  }, [leaves]);

  const todayStr = todayKey();
  const presentTodayIds = useMemo(() => {
    const ids = new Set();
    attendanceLogs.forEach((l) => {
      if (l?.day_key === todayStr && l.worker_id && l.checked_in_at && !l.checked_out_at) {
        ids.add(l.worker_id);
      }
    });
    return ids;
  }, [attendanceLogs, todayStr]);

  const getEligibleWorkersForLeave = (leave) => {
    const lStart = String(leave.start_date || '').slice(0, 10);
    const lEnd = String(leave.end_date || lStart).slice(0, 10);
    const coversToday = Boolean(lStart && lStart <= todayStr && todayStr <= lEnd);
    return workers.filter((w) => {
      if (w.id === leave.worker_id) return false;
      const onApprovedLeave = leaves.some(
        (lv) =>
          lv.id !== leave.id &&
          lv.worker_id === w.id &&
          lv.status === 'approved' &&
          rangesOverlap(lv.start_date, lv.end_date, lStart, lEnd)
      );
      if (onApprovedLeave) return false;
      if (coversToday && !presentTodayIds.has(w.id)) return false;
      return true;
    });
  };

  const getSelectedTargets = (leave) => {
    const eligibleIds = new Set(getEligibleWorkersForLeave(leave).map((w) => w.id));
    const raw = Array.isArray(handoverOverrides[leave.id])
      ? handoverOverrides[leave.id]
      : Array.isArray(leave.handover_to_worker_ids)
      ? leave.handover_to_worker_ids
      : [];
    return raw.filter((id) => eligibleIds.has(id));
  };

  const toggleTarget = (leave, targetId) => {
    const current = getSelectedTargets(leave);
    const next = current.includes(targetId)
      ? current.filter((id) => id !== targetId)
      : [...current, targetId];
    setHandoverOverrides((prev) => ({ ...prev, [leave.id]: next }));
  };

  const handleApprove = async (leave) => {
    setBusyId(leave.id);
    setErrorMsg('');
    const targets = getSelectedTargets(leave);
    const { error } = await approveLeaveRequest({
      leave,
      managerId,
      sops,
      handoverToWorkerIds: targets,
    });
    setBusyId(null);
    if (error) {
      setErrorMsg(error.message || 'Could not approve leave request.');
      return;
    }
    if (onChange) onChange();
  };

  const handleReject = async (leave) => {
    const clean = rejectReason.trim();
    if (!clean) {
      setErrorMsg('Please enter a reason for rejecting this leave request.');
      return;
    }
    setBusyId(leave.id);
    setErrorMsg('');
    const { error } = await rejectLeaveRequest({
      leave,
      managerId,
      reason: clean,
    });
    setBusyId(null);
    if (error) {
      setErrorMsg(error.message || 'Could not reject leave request.');
      return;
    }
    setRejectingId(null);
    setRejectReason('');
    if (onChange) onChange();
  };

  if (sortedLeaves.length === 0) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {syncNotice && (
          <div className="w-card" style={{ padding: '10px 14px', borderColor: '#f59e0b', color: '#92400e', background: '#fffbeb', fontSize: 12.5, fontWeight: 700 }}>
            {syncNotice}
          </div>
        )}
        <div className="w-card" style={{ textAlign: 'center', padding: '40px 20px' }}>
          <div style={{ fontSize: 17, fontWeight: 800, marginBottom: 4 }}>No leave requests</div>
          <div style={{ fontSize: 14, color: 'var(--w-muted)', fontWeight: 600 }}>
            Staff requests appear here for approval &amp; handover.
          </div>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
      {syncNotice && (
        <div className="w-card" style={{ padding: '10px 14px', borderColor: '#f59e0b', color: '#92400e', background: '#fffbeb', fontSize: 12.5, fontWeight: 700 }}>
          {syncNotice}
        </div>
      )}
      {errorMsg && (
        <div className="w-card" style={{ padding: '10px 14px', borderColor: '#dc2626', color: '#b91c1c', fontSize: 13, fontWeight: 700 }}>
          {errorMsg}
        </div>
      )}

      {sortedLeaves.map((leave) => {
        const staff = workerMap.get(leave.worker_id);
        const staffName = staff?.full_name || 'Staff';
        const isPending = leave.status === 'pending';
        const isApproved = leave.status === 'approved';
        const isRejecting = rejectingId === leave.id;
        const targets = getSelectedTargets(leave);
        const otherWorkers = getEligibleWorkersForLeave(leave);
        const assignedCount = sops.filter((s) => (s.assigned_to || []).includes(leave.worker_id)).length;
        const rawApprovedTargets = Array.isArray(leave.handover_to_worker_ids) ? leave.handover_to_worker_ids : [];
        const targetNames = (isApproved ? rawApprovedTargets : targets)
          .map((id) => workerMap.get(id)?.full_name)
          .filter(Boolean);
        const cardBg = isApproved ? '#16a34a' : isPending ? '#f1522a' : '#dc2626';

        return (
          <div
            key={leave.id}
            className="w-card dept-solid-card"
            style={{ background: cardBg, padding: '16px 16px' }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 16.5, fontWeight: 900, color: '#ffffff' }}>
                  {staffName}
                </div>
                <div
                  className="w-num"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                    marginTop: 3,
                    fontSize: 12.5,
                    fontWeight: 700,
                    color: 'rgba(255, 255, 255, 0.92)',
                  }}
                >
                  <CalendarDays size={13} />
                  <span>{formatDateRangeShort(leave.start_date, leave.end_date)}</span>
                  {assignedCount > 0 && <span>· {assignedCount} {assignedCount === 1 ? 'task' : 'tasks'}</span>}
                </div>
              </div>
              <span className="logs-solid-when">
                {isApproved ? 'Approved' : isPending ? 'Pending' : 'Rejected'}
              </span>
            </div>

            {leave.reason && (
              <div
                style={{
                  marginTop: 9,
                  padding: '8px 11px',
                  borderRadius: 12,
                  background: 'rgba(255, 255, 255, 0.16)',
                  fontSize: 13,
                  fontWeight: 700,
                  color: '#ffffff',
                }}
              >
                {leave.reason}
              </div>
            )}

            {isPending && !isRejecting && (
              <div style={{ marginTop: 11 }}>
                <div
                  style={{
                    fontSize: 11.5,
                    fontWeight: 800,
                    color: 'rgba(255, 255, 255, 0.9)',
                    marginBottom: 6,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 5,
                  }}
                >
                  <ArrowRightLeft size={13} />
                  <span>Hand over to (present staff):</span>
                </div>
                {otherWorkers.length === 0 ? (
                  <div
                    style={{
                      fontSize: 12,
                      fontWeight: 700,
                      color: 'rgba(255, 255, 255, 0.88)',
                      background: 'rgba(17, 19, 23, 0.18)',
                      padding: '6px 10px',
                      borderRadius: 10,
                    }}
                  >
                    No eligible present staff available to cover these dates.
                  </div>
                ) : (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {otherWorkers.map((ow) => {
                      const active = targets.includes(ow.id);
                      return (
                        <button
                          key={ow.id}
                          type="button"
                          onClick={() => toggleTarget(leave, ow.id)}
                          style={{
                            border: active ? '1.5px solid #ffffff' : '1px solid rgba(255,255,255,0.34)',
                            background: active ? '#ffffff' : 'rgba(255,255,255,0.16)',
                            color: active ? '#111317' : '#ffffff',
                            borderRadius: 999,
                            padding: '5px 11px',
                            fontSize: 12,
                            fontWeight: 800,
                            fontFamily: 'inherit',
                            cursor: 'pointer',
                          }}
                        >
                          {active ? '✓ ' : ''}
                          {ow.full_name}
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}

            {!isPending && targetNames.length > 0 && isApproved && (
              <div
                style={{
                  marginTop: 8,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: 'rgba(255, 255, 255, 0.92)',
                }}
              >
                <ArrowRightLeft size={13} />
                <span>Handed to {targetNames.join(', ')}</span>
              </div>
            )}

            {!isPending && leave.status === 'rejected' && leave.manager_reason && (
              <div
                style={{
                  marginTop: 8,
                  fontSize: 12.5,
                  fontWeight: 700,
                  color: 'rgba(255, 255, 255, 0.92)',
                }}
              >
                Note: {leave.manager_reason}
              </div>
            )}

            {isPending && (
              <div style={{ marginTop: 12 }}>
                {isRejecting ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input
                      className="w-input"
                      style={{ minHeight: 40, fontSize: 13.5, background: '#ffffff', color: '#111317', border: 0 }}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Short reason..."
                      aria-label="Rejection reason"
                    />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="w-btn w-btn-sm"
                        style={{ flex: 1, background: 'rgba(255,255,255,0.2)', color: '#ffffff', border: 0 }}
                        disabled={busyId === leave.id}
                        onClick={() => {
                          setRejectingId(null);
                          setRejectReason('');
                          setErrorMsg('');
                        }}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="w-btn w-btn-sm"
                        style={{ flex: 2, background: '#111317', color: '#ffffff', border: 0 }}
                        disabled={busyId === leave.id}
                        onClick={() => handleReject(leave)}
                      >
                        <XCircle size={15} />
                        <span>{busyId === leave.id ? '...' : 'Reject'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="w-btn w-btn-sm"
                      style={{ flex: 1, background: 'rgba(17,19,23,0.28)', color: '#ffffff', border: 0 }}
                      disabled={busyId === leave.id}
                      onClick={() => {
                        setRejectingId(leave.id);
                        setRejectReason('');
                        setErrorMsg('');
                      }}
                    >
                      <XCircle size={15} />
                      <span>Reject</span>
                    </button>
                    <button
                      type="button"
                      className="w-btn w-btn-sm"
                      style={{ flex: 1.5, background: '#ffffff', color: '#111317', border: 0 }}
                      disabled={busyId === leave.id}
                      onClick={() => handleApprove(leave)}
                    >
                      <Check size={15} strokeWidth={2.8} />
                      <span>{busyId === leave.id ? '...' : 'Approve'}</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
