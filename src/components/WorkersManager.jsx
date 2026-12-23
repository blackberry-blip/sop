import { useState, useMemo, useRef, useEffect } from 'react';
import { Plus, Trash2, X, Check, Edit3, QrCode } from 'lucide-react';
import { supabase } from '../lib/supabase.js';
import { createWorker } from '../lib/api.js';
import {
  DEFAULT_DEPARTMENTS,
  getWorkerDepartment,
  saveWorkerDepartmentFallback,
  deleteWorkerDepartmentFallback,
  addCustomDepartment,
  getKnownDepartments,
} from '../lib/departments.js';
import { getEntityOutletId, saveEntityOutletFallback } from '../lib/outlets.js';
import {
  getWorkerWorkHours,
  saveWorkerWorkHoursFallback,
  deleteWorkerWorkHoursFallback,
  isMissingWorkHoursColumnError,
  evaluateEarlyCheckOut,
} from '../lib/attendance.js';
import { todayKey } from '../lib/api.js';
import {
  getWorkerLunchSchedule,
  saveWorkerLunchSchedule,
  deleteWorkerLunchScheduleFallback,
  normalizeLunchSchedule,
  addMinutesToHHMM,
  computeLunchDurationMinutes,
  formatLunchWindowLabel,
} from '../lib/lunchBreak.js';
import InAppSelect from './InAppSelect.jsx';
import StaffDetailsModal from './StaffDetailsModal.jsx';

const EMPTY_LUNCH_FIELDS = {
  enabled: false,
  mode: 'range', // 'range' | 'duration'
  startTime: '13:00',
  endTime: '13:45',
  durationMinutes: '45',
};

function getOriginFromEvent(e) {
  const rect = e?.currentTarget?.getBoundingClientRect?.();
  if (!rect) return null;
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

export default function WorkersManager({
  workers,
  sops = [],
  completions = [],
  attendanceLogs = [],
  outlets = [],
  activeOutletId = 'all',
  onOpenAttendanceQr,
  onChange,
}) {
  const [selectedDept, setSelectedDept] = useState('All');
  const [deptTick, setDeptTick] = useState(0);
  const [showAdd, setShowAdd] = useState(false);
  const [addOrigin, setAddOrigin] = useState(null);
  const [addClosing, setAddClosing] = useState(false);

  const [viewingWorker, setViewingWorker] = useState(null);
  const [viewOrigin, setViewOrigin] = useState(null);
  const [viewClosing, setViewClosing] = useState(false);

  const [editingWorker, setEditingWorker] = useState(null);
  const [editOrigin, setEditOrigin] = useState(null);
  const [editClosing, setEditClosing] = useState(false);

  const [form, setForm] = useState({
    name: '',
    phone: '',
    password: '',
    workerRole: '',
    department: 'Kitchen',
    outletId: '',
    workHours: '',
    lunch: { ...EMPTY_LUNCH_FIELDS },
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const addTimerRef = useRef(null);
  const viewTimerRef = useRef(null);
  const editTimerRef = useRef(null);

  useEffect(() => {
    return () => {
      if (addTimerRef.current) window.clearTimeout(addTimerRef.current);
      if (viewTimerRef.current) window.clearTimeout(viewTimerRef.current);
      if (editTimerRef.current) window.clearTimeout(editTimerRef.current);
    };
  }, []);

  const todayStr = todayKey();
  const checkedInTodayMap = useMemo(() => {
    const map = new Map();
    attendanceLogs.forEach((l) => {
      if (l.day_key === todayStr && l.worker_id && !map.has(l.worker_id)) {
        map.set(l.worker_id, l);
      }
    });
    return map;
  }, [attendanceLogs, todayStr]);

  const activeCheckedInCount = useMemo(
    () => workers.filter((w) => {
      const log = checkedInTodayMap.get(w.id);
      return Boolean(log && !log.checked_out_at);
    }).length,
    [workers, checkedInTodayMap]
  );

  const checkedOutCount = useMemo(
    () => workers.filter((w) => Boolean(checkedInTodayMap.get(w.id)?.checked_out_at)).length,
    [workers, checkedInTodayMap]
  );

  const knownDepartments = useMemo(() => {
    const set = new Set([...DEFAULT_DEPARTMENTS, ...getKnownDepartments(sops)]);
    workers.forEach((w) => set.add(getWorkerDepartment(w)));
    return Array.from(set);
  }, [workers, sops, deptTick]);

  const handleAddCustomDept = (deptName) => {
    const clean = String(deptName || '').trim();
    if (!clean) return;
    addCustomDepartment(clean);
    setDeptTick((t) => t + 1);
  };

  const activeDepartments = useMemo(() => {
    const set = new Set();
    workers.forEach((w) => set.add(getWorkerDepartment(w)));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [workers]);

  const filteredWorkers = useMemo(() => {
    if (selectedDept === 'All') return workers;
    return workers.filter((w) => getWorkerDepartment(w) === selectedDept);
  }, [workers, selectedDept]);

  const groupedByDept = useMemo(() => {
    const map = new Map();
    filteredWorkers.forEach((w) => {
      const dept = getWorkerDepartment(w);
      if (!map.has(dept)) map.set(dept, []);
      map.get(dept).push(w);
    });
    return Array.from(map.entries()).sort((a, b) => a[0].localeCompare(b[0]));
  }, [filteredWorkers]);

  const openAdd = (e) => {
    if (addTimerRef.current) window.clearTimeout(addTimerRef.current);
    setError('');
    setForm({
      name: '',
      phone: '',
      password: '',
      workerRole: '',
      department: selectedDept !== 'All' ? selectedDept : 'Kitchen',
      outletId: activeOutletId !== 'all' ? activeOutletId : outlets[0]?.id || '',
      workHours: '',
      lunch: { ...EMPTY_LUNCH_FIELDS },
    });
    setAddOrigin(getOriginFromEvent(e));
    setAddClosing(false);
    setShowAdd(true);
  };

  const closeAdd = () => {
    if (addTimerRef.current) window.clearTimeout(addTimerRef.current);
    setAddClosing(true);
    addTimerRef.current = window.setTimeout(() => {
      setShowAdd(false);
      setAddClosing(false);
      setError('');
      addTimerRef.current = null;
    }, 220);
  };

  const openView = (worker, e) => {
    if (viewTimerRef.current) window.clearTimeout(viewTimerRef.current);
    setViewOrigin(getOriginFromEvent(e));
    setViewClosing(false);
    setViewingWorker(worker);
  };

  const closeView = () => {
    if (viewTimerRef.current) window.clearTimeout(viewTimerRef.current);
    setViewClosing(true);
    viewTimerRef.current = window.setTimeout(() => {
      setViewingWorker(null);
      setViewClosing(false);
      viewTimerRef.current = null;
    }, 220);
  };

  const openEdit = (worker, e) => {
    if (editTimerRef.current) window.clearTimeout(editTimerRef.current);
    setError('');
    setEditOrigin(e ? getOriginFromEvent(e) : viewOrigin);
    setEditClosing(false);
    const existingHours = getWorkerWorkHours(worker);
    const existingLunch = getWorkerLunchSchedule(worker);
    setEditingWorker({
      id: worker.id,
      full_name: worker.full_name || '',
      phone: worker.phone || '',
      worker_role: worker.worker_role || '',
      department: getWorkerDepartment(worker),
      outlet_id: getEntityOutletId('worker', worker, outlets[0]?.id || ''),
      work_hours: existingHours ? String(existingHours) : '',
      lunch: existingLunch
        ? {
            enabled: true,
            mode: 'range',
            startTime: existingLunch.startTime,
            endTime: existingLunch.endTime,
            durationMinutes: String(existingLunch.durationMinutes),
          }
        : { ...EMPTY_LUNCH_FIELDS },
    });
  };

  const closeEdit = () => {
    if (editTimerRef.current) window.clearTimeout(editTimerRef.current);
    setEditClosing(true);
    editTimerRef.current = window.setTimeout(() => {
      setEditingWorker(null);
      setEditClosing(false);
      setError('');
      editTimerRef.current = null;
    }, 220);
  };

  const add = async (e) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim() || !form.password) {
      setError('Name, phone, and password are required.');
      return;
    }
    if (form.password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    const normalizedLunch = normalizeLunchSchedule(form.lunch);
    if (form.lunch?.enabled && !normalizedLunch) {
      setError('Enter a valid lunch break time (1 to 240 minutes).');
      return;
    }
    setBusy(true);
    setError('');
    const cleanPhone = form.phone.trim();
    const createRes = await createWorker({
      name: form.name.trim(),
      phone: cleanPhone,
      password: form.password,
      workerRole: form.workerRole.trim(),
    });
    setBusy(false);
    if (createRes?.error) {
      setError(createRes.error.message || 'Could not add staff member.');
      return;
    }
    const newId = createRes?.workerId || createRes?.data?.workerId;
    if (newId && form.department) {
      addCustomDepartment(form.department);
      saveWorkerDepartmentFallback(newId, form.department);
    }
    if (newId && form.outletId) {
      saveEntityOutletFallback('worker', newId, form.outletId);
    }
    const parsedHours = Number(form.workHours);
    if (newId && form.workHours !== '' && Number.isFinite(parsedHours) && parsedHours > 0) {
      saveWorkerWorkHoursFallback(newId, parsedHours);
      await supabase.from('profiles').update({ work_hours: parsedHours }).eq('id', newId);
    }
    if (newId && normalizedLunch) {
      await saveWorkerLunchSchedule(newId, normalizedLunch);
    }
    closeAdd();
    onChange();
  };

  const saveEdit = async (updated) => {
    if (!updated.full_name.trim() || !updated.phone.trim()) {
      setError('Name and phone are required.');
      return;
    }
    const rawHours = String(updated.work_hours ?? '').trim();
    const parsedHours = rawHours === '' ? null : Number(rawHours);
    if (parsedHours !== null && (!Number.isFinite(parsedHours) || parsedHours <= 0 || parsedHours > 24)) {
      setError('Work hours must be between 0.5 and 24.');
      return;
    }
    setBusy(true);
    setError('');
    const basePayload = {
      full_name: updated.full_name.trim(),
      phone: updated.phone.trim(),
      worker_role: updated.worker_role.trim() || null,
    };
    let { error: updErr } = await supabase
      .from('profiles')
      .update({ ...basePayload, work_hours: parsedHours })
      .eq('id', updated.id);
    if (updErr && isMissingWorkHoursColumnError(updErr)) {
      ({ error: updErr } = await supabase
        .from('profiles')
        .update(basePayload)
        .eq('id', updated.id));
    }
    setBusy(false);
    if (updErr) {
      setError(updErr.message || 'Could not update staff details.');
      return;
    }
    const normalizedLunch = normalizeLunchSchedule(updated.lunch);
    if (updated.lunch?.enabled && !normalizedLunch) {
      setError('Enter a valid lunch break time (1 to 240 minutes).');
      return;
    }
    const dept = (updated.department || 'General').trim() || 'General';
    addCustomDepartment(dept);
    saveWorkerDepartmentFallback(updated.id, dept);
    saveEntityOutletFallback('worker', updated.id, updated.outlet_id || null);
    saveWorkerWorkHoursFallback(updated.id, parsedHours);
    await saveWorkerLunchSchedule(updated.id, normalizedLunch);
    closeEdit();
    onChange();
  };

  const remove = async (id) => {
    setBusy(true);
    setError('');
    const { error: delErr } = await supabase.from('profiles').delete().eq('id', id);
    setBusy(false);
    if (delErr) {
      setError(delErr.message || 'Could not remove staff member.');
      return;
    }
    deleteWorkerDepartmentFallback(id);
    deleteWorkerWorkHoursFallback(id);
    deleteWorkerLunchScheduleFallback(id);
    saveEntityOutletFallback('worker', id, null);
    closeEdit();
    onChange();
  };

  return (
    <div>
      {/* Clean Header without colored box */}
      <div className="m-toolbar" style={{ marginBottom: 16 }}>
        <div>
          <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: '-0.02em', margin: 0, color: 'var(--w-ink)' }}>
            Team
          </h1>
          <div className="m-meta-line w-num">
            {workers.length} {workers.length === 1 ? 'staff member' : 'staff members'}
            {workers.length > 0
              ? checkedOutCount > 0
                ? ` · ${activeCheckedInCount} in · ${checkedOutCount} out`
                : ` · ${activeCheckedInCount}/${workers.length} checked in today`
              : ''}
          </div>
        </div>
        <div className="m-toolbar-actions">
          {onOpenAttendanceQr && (
            <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={onOpenAttendanceQr}>
              <QrCode size={16} />
              <span>Attendance QR</span>
            </button>
          )}
          <button type="button" className="w-btn w-btn-primary w-btn-sm" onClick={openAdd}>
            <Plus size={16} />
            <span>Add staff</span>
          </button>
        </div>
      </div>

      {/* Department Filter Pills */}
      {activeDepartments.length > 0 && (
        <div className="m-filter-scroll" role="tablist" aria-label="Filter team by department">
          <button
            type="button"
            className={`m-chip-btn w-num ${selectedDept === 'All' ? 'active' : ''}`}
            onClick={() => setSelectedDept('All')}
          >
            All ({workers.length})
          </button>
          {activeDepartments.map((dept) => {
            const count = workers.filter((w) => getWorkerDepartment(w) === dept).length;
            return (
              <button
                key={dept}
                type="button"
                className={`m-chip-btn w-num ${selectedDept === dept ? 'active' : ''}`}
                onClick={() => setSelectedDept(dept)}
              >
                {dept} ({count})
              </button>
            );
          })}
        </div>
      )}

      {workers.length === 0 ? (
        <div className="w-card" style={{ textAlign: 'center', padding: '44px 20px' }}>
          <div style={{ fontSize: 18, fontWeight: 800, marginBottom: 4 }}>No staff yet</div>
          <div style={{ fontSize: 15, color: 'var(--w-muted)', fontWeight: 600 }}>
            Tap Add staff to create their login credentials.
          </div>
        </div>
      ) : (
        groupedByDept.map(([deptName, members]) => (
          <div key={deptName}>
            <div className="m-dept-heading w-num">
              <span>{deptName}</span>
              <span>
                {members.length} {members.length === 1 ? 'member' : 'members'}
              </span>
            </div>
            <div className="w-task-list">
              {members.map((w) => {
                const todayLog = checkedInTodayMap.get(w.id);
                const earlyOut = todayLog?.checked_out_at
                  ? evaluateEarlyCheckOut(todayLog, getWorkerWorkHours(w))
                  : null;
                return (
                  <div
                    key={w.id}
                    className="w-card"
                    role="button"
                    tabIndex={0}
                    style={{ display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer' }}
                    onClick={(e) => openView(w, e)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openView(w, e);
                      }
                    }}
                  >
                    <div className="m-avatar-wrap">
                      <div className="m-avatar-circle">
                        {w.full_name?.[0] || 'E'}
                      </div>
                      {todayLog && (
                        <span
                          className={`m-avatar-tick ${todayLog.checked_out_at ? 'is-out' : ''}`}
                          title={
                            todayLog.checked_out_at
                              ? `In ${new Date(todayLog.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} · Out ${new Date(todayLog.checked_out_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${earlyOut?.isEarly ? ` · Early ${earlyOut.earlyLabel}` : ''}`
                              : `Checked in today at ${new Date(todayLog.checked_in_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                          }
                          aria-label={todayLog.checked_out_at ? 'Checked out today' : 'Checked in today'}
                        >
                          <Check size={11} strokeWidth={3.5} />
                        </span>
                      )}
                    </div>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <div style={{ fontSize: 16.5, fontWeight: 900, color: 'var(--w-ink)' }}>
                        {w.full_name}
                      </div>
                      <div className="m-meta-line w-num">
                        {w.worker_role || 'Staff'} · {w.phone}
                        {todayLog?.checked_out_at
                          ? ` · Out ${new Date(todayLog.checked_out_at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
                          : ''}
                        {earlyOut?.isEarly ? (
                          <span style={{ color: '#dc2626', fontWeight: 800 }}>
                            {` · Early ${earlyOut.earlyLabel}`}
                          </span>
                        ) : null}
                        {(() => {
                          const ls = getWorkerLunchSchedule(w);
                          return ls ? ` · Lunch ${formatLunchWindowLabel(ls)}` : '';
                        })()}
                      </div>
                    </div>
                    <button
                      type="button"
                      className="w-btn w-btn-subtle w-btn-sm"
                      onClick={(e) => {
                        e.stopPropagation();
                        openEdit(w, e);
                      }}
                      aria-label={`Edit ${w.full_name}`}
                    >
                      <Edit3 size={14} />
                      <span>Edit</span>
                    </button>
                  </div>
                );
              })}
            </div>
          </div>
        ))
      )}

      {/* Staff Details, Attendance & Work Rating Modal */}
      {viewingWorker && (
        <StaffDetailsModal
          worker={viewingWorker}
          sops={sops}
          completions={completions}
          attendanceLogs={attendanceLogs}
          outletName={
            outlets.length > 1
              ? outlets.find((o) => o.id === getEntityOutletId('worker', viewingWorker, outlets[0]?.id || ''))?.name || ''
              : ''
          }
          origin={viewOrigin}
          closing={viewClosing}
          onEdit={() => {
            const target = viewingWorker;
            setViewingWorker(null);
            setViewClosing(false);
            openEdit(target, null);
          }}
          onClose={closeView}
        />
      )}

      {/* Add Staff Modal */}
      {showAdd && (
        <AddStaffModal
          form={form}
          setForm={setForm}
          departments={knownDepartments}
          onAddCustomDept={handleAddCustomDept}
          outlets={outlets}
          origin={addOrigin}
          closing={addClosing}
          busy={busy}
          error={error}
          onSubmit={add}
          onClose={closeAdd}
        />
      )}

      {/* Edit Staff Modal (Delete button lives inside here) */}
      {editingWorker && (
        <EditStaffModal
          worker={editingWorker}
          setWorker={setEditingWorker}
          departments={knownDepartments}
          onAddCustomDept={handleAddCustomDept}
          outlets={outlets}
          origin={editOrigin}
          closing={editClosing}
          busy={busy}
          error={error}
          onSave={saveEdit}
          onDelete={remove}
          onClose={closeEdit}
        />
      )}
    </div>
  );
}

function AddStaffModal({ form, setForm, departments, onAddCustomDept, outlets = [], origin, closing, busy, error, onSubmit, onClose }) {
  const deptOptions = Array.from(new Set([...departments, form.department].filter(Boolean)));
  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Add staff member"
    >
      <form
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onSubmit={onSubmit}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Add staff</h2>
            <div className="w-modal-sub">Create a phone login for your team member</div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        <label className="w-label" htmlFor="add-name">Full name</label>
        <input
          id="add-name"
          className="w-input"
          value={form.name}
          onChange={(e) => setForm({ ...form, name: e.target.value })}
          placeholder="e.g. Priya Sharma"
        />

        <div style={{ height: 12 }} />
        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="add-phone">Phone (login ID)</label>
            <input
              id="add-phone"
              className="w-input"
              value={form.phone}
              onChange={(e) => setForm({ ...form, phone: e.target.value })}
              placeholder="9876543210"
            />
          </div>
          <div>
            <label className="w-label" htmlFor="add-password">Password (min 6)</label>
            <input
              id="add-password"
              type="password"
              className="w-input"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              placeholder="••••••"
            />
          </div>
        </div>

        <div style={{ height: 12 }} />
        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="add-dept">Department</label>
            <InAppSelect
              id="add-dept"
              ariaLabel="Department"
              value={form.department}
              options={deptOptions}
              onChange={(dept) => setForm({ ...form, department: dept })}
              allowCustom
              customLabel="Add your own"
              customPlaceholder="Department name"
              onAddCustom={onAddCustomDept}
            />
          </div>
          <div>
            <label className="w-label" htmlFor="add-role">Role (optional)</label>
            <input
              id="add-role"
              className="w-input"
              value={form.workerRole}
              onChange={(e) => setForm({ ...form, workerRole: e.target.value })}
              placeholder="e.g. Line cook"
            />
          </div>
        </div>

        <div style={{ height: 12 }} />
        <div className={outlets.length > 1 ? 'm-grid-2' : undefined}>
          <div>
            <label className="w-label" htmlFor="add-work-hours">Work hours / shift (optional)</label>
            <input
              id="add-work-hours"
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              inputMode="decimal"
              className="w-input w-num"
              value={form.workHours}
              onChange={(e) => setForm({ ...form, workHours: e.target.value })}
              placeholder="e.g. 8"
            />
          </div>
          {outlets.length > 1 && (
            <div>
              <label className="w-label" htmlFor="add-outlet">Outlet</label>
              <select
                id="add-outlet"
                className="m-select"
                value={form.outletId || ''}
                onChange={(e) => setForm({ ...form, outletId: e.target.value })}
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ height: 12 }} />
        <LunchBreakFields
          idPrefix="add"
          value={form.lunch || EMPTY_LUNCH_FIELDS}
          onChange={(lunch) => setForm({ ...form, lunch })}
        />

        {error && (
          <div style={{ color: 'var(--w-red)', fontSize: 13.5, fontWeight: 700, marginTop: 10 }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', gap: 10, marginTop: 20, justifyContent: 'flex-end' }}>
          <button type="button" className="w-btn w-btn-subtle" onClick={onClose} disabled={busy}>
            Cancel
          </button>
          <button type="submit" className="w-btn w-btn-primary" disabled={busy}>
            <Check size={16} />
            <span>{busy ? 'Creating...' : 'Add staff'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}

function EditStaffModal({
  worker,
  setWorker,
  departments,
  onAddCustomDept,
  outlets = [],
  origin,
  closing,
  busy,
  error,
  onSave,
  onDelete,
  onClose,
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);

  const vw = typeof window !== 'undefined' ? window.innerWidth : 400;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 800;
  const sheetStyle = {
    '--pop-dx': `${origin ? Math.round(origin.x - vw / 2) : 0}px`,
    '--pop-dy': `${origin ? Math.round(origin.y - vh / 2) : 40}px`,
  };

  const deptOptions = Array.from(new Set([...departments, worker.department].filter(Boolean)));

  return (
    <div
      className={`w-modal-backdrop ${closing ? 'closing' : ''}`}
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Edit staff member"
    >
      <form
        className={`w-modal-sheet ${closing ? 'closing' : ''}`}
        style={sheetStyle}
        onSubmit={(e) => {
          e.preventDefault();
          onSave(worker);
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="w-modal-head">
          <div>
            <h2 className="w-modal-title">Edit staff</h2>
            <div className="w-modal-sub">Update details, department, or remove access</div>
          </div>
          <button type="button" className="w-icon-btn" onClick={onClose} aria-label="Close">
            <X size={22} />
          </button>
        </div>

        <label className="w-label" htmlFor="edit-name">Full name</label>
        <input
          id="edit-name"
          className="w-input"
          value={worker.full_name}
          onChange={(e) => setWorker({ ...worker, full_name: e.target.value })}
        />

        <div style={{ height: 12 }} />
        <label className="w-label" htmlFor="edit-phone">Phone (login ID)</label>
        <input
          id="edit-phone"
          className="w-input"
          value={worker.phone}
          onChange={(e) => setWorker({ ...worker, phone: e.target.value })}
        />

        <div style={{ height: 12 }} />
        <div className="m-grid-2">
          <div>
            <label className="w-label" htmlFor="edit-dept">Department</label>
            <InAppSelect
              id="edit-dept"
              ariaLabel="Department"
              value={worker.department}
              options={deptOptions}
              onChange={(dept) => setWorker({ ...worker, department: dept })}
              allowCustom
              customLabel="Add your own"
              customPlaceholder="Department name"
              onAddCustom={onAddCustomDept}
            />
          </div>
          <div>
            <label className="w-label" htmlFor="edit-role">Role (optional)</label>
            <input
              id="edit-role"
              className="w-input"
              value={worker.worker_role}
              onChange={(e) => setWorker({ ...worker, worker_role: e.target.value })}
              placeholder="e.g. Line cook"
            />
          </div>
        </div>

        <div style={{ height: 12 }} />
        <div className={outlets.length > 1 ? 'm-grid-2' : undefined}>
          <div>
            <label className="w-label" htmlFor="edit-work-hours">Work hours / shift (optional)</label>
            <input
              id="edit-work-hours"
              type="number"
              min="0.5"
              max="24"
              step="0.5"
              inputMode="decimal"
              className="w-input w-num"
              value={worker.work_hours ?? ''}
              onChange={(e) => setWorker({ ...worker, work_hours: e.target.value })}
              placeholder="e.g. 8"
            />
          </div>
          {outlets.length > 1 && (
            <div>
              <label className="w-label" htmlFor="edit-outlet">Outlet</label>
              <select
                id="edit-outlet"
                className="m-select"
                value={worker.outlet_id || ''}
                onChange={(e) => setWorker({ ...worker, outlet_id: e.target.value })}
              >
                {outlets.map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div style={{ height: 12 }} />
        <LunchBreakFields
          idPrefix="edit"
          value={worker.lunch || EMPTY_LUNCH_FIELDS}
          onChange={(lunch) => setWorker({ ...worker, lunch })}
        />

        {error && (
          <div style={{ color: 'var(--w-red)', fontSize: 13.5, fontWeight: 700, marginTop: 10 }}>
            {error}
          </div>
        )}

        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: 10,
            marginTop: 22,
            paddingTop: 14,
            borderTop: '1px solid rgba(15, 28, 24, 0.08)',
          }}
        >
          {confirmDelete ? (
            <div className="m-confirm-bar">
              <button
                type="button"
                className="w-btn w-btn-danger w-btn-sm"
                disabled={busy}
                onClick={() => onDelete(worker.id)}
              >
                Confirm delete
              </button>
              <button
                type="button"
                className="w-btn w-btn-subtle w-btn-sm"
                disabled={busy}
                onClick={() => setConfirmDelete(false)}
              >
                Cancel
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="w-btn w-btn-danger w-btn-sm"
              disabled={busy}
              onClick={() => setConfirmDelete(true)}
            >
              <Trash2 size={15} />
              <span>Delete staff</span>
            </button>
          )}

          <div style={{ display: 'flex', gap: 8 }}>
            <button type="button" className="w-btn w-btn-subtle w-btn-sm" onClick={onClose} disabled={busy}>
              Cancel
            </button>
            <button type="submit" className="w-btn w-btn-primary w-btn-sm" disabled={busy}>
              <Check size={15} />
              <span>{busy ? 'Saving...' : 'Save changes'}</span>
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

function LunchBreakFields({ idPrefix, value, onChange }) {
  const safe = value || EMPTY_LUNCH_FIELDS;
  const preview = normalizeLunchSchedule(safe);

  const setMode = (mode) => {
    if (mode === 'duration') {
      const dur = computeLunchDurationMinutes(safe.startTime, safe.endTime) || Number(safe.durationMinutes) || 45;
      onChange({ ...safe, mode, durationMinutes: String(dur) });
    } else {
      const end = addMinutesToHHMM(safe.startTime, Number(safe.durationMinutes) || 45) || safe.endTime || '13:45';
      onChange({ ...safe, mode, endTime: end });
    }
  };

  const handleStartChange = (startTime) => {
    if (safe.mode === 'duration') {
      const endTime = addMinutesToHHMM(startTime, Number(safe.durationMinutes) || 45);
      onChange({ ...safe, startTime, endTime: endTime || safe.endTime });
    } else {
      const dur = computeLunchDurationMinutes(startTime, safe.endTime);
      onChange({ ...safe, startTime, durationMinutes: dur ? String(dur) : safe.durationMinutes });
    }
  };

  const handleEndChange = (endTime) => {
    const dur = computeLunchDurationMinutes(safe.startTime, endTime);
    onChange({ ...safe, endTime, durationMinutes: dur ? String(dur) : safe.durationMinutes });
  };

  const handleDurationChange = (durationMinutes) => {
    const num = Number(durationMinutes);
    const endTime = Number.isFinite(num) && num > 0 ? addMinutesToHHMM(safe.startTime, num) : safe.endTime;
    onChange({ ...safe, durationMinutes, endTime: endTime || safe.endTime });
  };

  return (
    <div className="w-lunch-editor">
      <div className="w-lunch-editor-top">
        <div>
          <div className="w-label" style={{ marginBottom: 1 }}>Lunch break (optional)</div>
          <div style={{ fontSize: 12.5, fontWeight: 600, color: 'var(--w-muted)' }}>
            Starts a live countdown & requires outlet QR scan to return
          </div>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={Boolean(safe.enabled)}
          className={`w-lunch-toggle ${safe.enabled ? 'is-on' : ''}`}
          onClick={() => onChange({ ...safe, enabled: !safe.enabled })}
        >
          <span className="w-lunch-toggle-knob" />
        </button>
      </div>

      {safe.enabled && (
        <div style={{ marginTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
          <div className="w-lunch-mode-toggle" role="group" aria-label="Lunch schedule input mode">
            <button
              type="button"
              className={`w-lunch-mode-btn ${safe.mode !== 'duration' ? 'active' : ''}`}
              onClick={() => setMode('range')}
            >
              From – To
            </button>
            <button
              type="button"
              className={`w-lunch-mode-btn ${safe.mode === 'duration' ? 'active' : ''}`}
              onClick={() => setMode('duration')}
            >
              Start + Minutes
            </button>
          </div>

          <div className="m-grid-2">
            <div>
              <label className="w-label" htmlFor={`${idPrefix}-lunch-start`}>Start time</label>
              <input
                id={`${idPrefix}-lunch-start`}
                type="time"
                className="w-input w-num"
                value={safe.startTime || '13:00'}
                onChange={(e) => handleStartChange(e.target.value)}
              />
            </div>

            {safe.mode === 'duration' ? (
              <div>
                <label className="w-label" htmlFor={`${idPrefix}-lunch-duration`}>Minutes</label>
                <input
                  id={`${idPrefix}-lunch-duration`}
                  type="number"
                  min="1"
                  max="240"
                  step="1"
                  inputMode="numeric"
                  className="w-input w-num"
                  value={safe.durationMinutes ?? '45'}
                  onChange={(e) => handleDurationChange(e.target.value)}
                  placeholder="45"
                />
              </div>
            ) : (
              <div>
                <label className="w-label" htmlFor={`${idPrefix}-lunch-end`}>End time</label>
                <input
                  id={`${idPrefix}-lunch-end`}
                  type="time"
                  className="w-input w-num"
                  value={safe.endTime || '13:45'}
                  onChange={(e) => handleEndChange(e.target.value)}
                />
              </div>
            )}
          </div>

          {preview && (
            <div className="w-lunch-preview w-num">
              {formatLunchWindowLabel(preview)} · {preview.durationMinutes} min daily
            </div>
          )}
        </div>
      )}
    </div>
  );
}
