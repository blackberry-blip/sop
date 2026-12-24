import { useState, useMemo } from 'react';
import { Check, XCircle, CalendarDays, ArrowRightLeft } from 'lucide-react';
import { approveLeaveRequest, rejectLeaveRequest } from '../lib/leaves.js';
import { formatDateRangeShort } from '../lib/handovers.js';

export default function LeaveRequestsSection({
  leaves = [],
  workers = [],
  sops = [],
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

  const getSelectedTargets = (leave) => {
    if (Array.isArray(handoverOverrides[leave.id])) {
      return handoverOverrides[leave.id];
    }
    return Array.isArray(leave.handover_to_worker_ids) ? leave.handover_to_worker_ids : [];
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
        const staffName = staff?.full_name || 'Staff member';
        const isPending = leave.status === 'pending';
        const isApproved = leave.status === 'approved';
        const isRejecting = rejectingId === leave.id;
        const targets = getSelectedTargets(leave);
        const otherWorkers = workers.filter((w) => w.id !== leave.worker_id);
        const assignedCount = sops.filter((s) => (s.assigned_to || []).includes(leave.worker_id)).length;
        const targetNames = targets.map((id) => workerMap.get(id)?.full_name).filter(Boolean);

        return (
          <div key={leave.id} className="w-card m-leave-card">
            <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: 16.5, fontWeight: 900, color: 'var(--w-ink)' }}>
                  {staffName}
                </div>
                <div className="m-meta-line w-num" style={{ display: 'inline-flex', alignItems: 'center', gap: 5, marginTop: 3 }}>
                  <CalendarDays size={13} />
                  <span>{formatDateRangeShort(leave.start_date, leave.end_date)}</span>
                  {assignedCount > 0 && <span>· {assignedCount} {assignedCount === 1 ? 'task' : 'tasks'}</span>}
                </div>
              </div>
              <span
                className={`m-status-tag ${
                  isApproved ? 'is-duty' : isPending ? 'is-lunch' : 'is-absent'
                }`}
              >
                {isApproved ? 'Approved' : isPending ? 'Pending' : 'Rejected'}
              </span>
            </div>

            {leave.reason && (
              <div className="m-leave-reason">
                &ldquo;{leave.reason}&rdquo;
              </div>
            )}

            {isPending && otherWorkers.length > 0 && !isRejecting && (
              <div style={{ marginTop: 10 }}>
                <div className="w-label" style={{ fontSize: 12, marginBottom: 6, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                  <ArrowRightLeft size={13} />
                  <span>Hand over tasks during leave to:</span>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {otherWorkers.map((ow) => {
                    const active = targets.includes(ow.id);
                    return (
                      <button
                        key={ow.id}
                        type="button"
                        className={`m-chip-btn ${active ? 'active' : ''}`}
                        style={{ padding: '5px 11px', fontSize: 12.5 }}
                        onClick={() => toggleTarget(leave, ow.id)}
                      >
                        {active ? '✓ ' : ''}
                        {ow.full_name}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {!isPending && targetNames.length > 0 && isApproved && (
              <div className="m-meta-line" style={{ marginTop: 8, display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                <ArrowRightLeft size={13} />
                <span>Tasks handed over to {targetNames.join(', ')}</span>
              </div>
            )}

            {!isPending && leave.status === 'rejected' && leave.manager_reason && (
              <div className="m-leave-reject-note">
                Reason: {leave.manager_reason}
              </div>
            )}

            {isPending && (
              <div style={{ marginTop: 12 }}>
                {isRejecting ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                    <input
                      className="w-input"
                      style={{ minHeight: 40, fontSize: 13.5, background: '#f8fafc' }}
                      value={rejectReason}
                      onChange={(e) => setRejectReason(e.target.value)}
                      placeholder="Write reason for rejecting leave..."
                      aria-label="Rejection reason"
                    />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <button
                        type="button"
                        className="w-btn w-btn-subtle w-btn-sm"
                        style={{ flex: 1 }}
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
                        className="w-btn w-btn-danger w-btn-sm"
                        style={{ flex: 2, background: '#dc2626', color: '#fff', borderColor: '#dc2626' }}
                        disabled={busyId === leave.id}
                        onClick={() => handleReject(leave)}
                      >
                        <XCircle size={15} />
                        <span>{busyId === leave.id ? 'Rejecting...' : 'Confirm reject'}</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <div style={{ display: 'flex', gap: 8 }}>
                    <button
                      type="button"
                      className="w-btn w-btn-danger w-btn-sm"
                      style={{ flex: 1 }}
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
                      className="w-btn w-btn-green w-btn-sm"
                      style={{ flex: 1.5 }}
                      disabled={busyId === leave.id}
                      onClick={() => handleApprove(leave)}
                    >
                      <Check size={15} strokeWidth={2.6} />
                      <span>{busyId === leave.id ? 'Approving...' : 'Approve leave'}</span>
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
