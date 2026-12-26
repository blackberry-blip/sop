import { useState } from 'react';
import { Bell } from 'lucide-react';
import ManagerInbox from './ManagerInbox.jsx';
import { NoticesSection, HolidaysSection } from './ManagerNotices.jsx';
import LeaveRequestsSection from './LeaveRequestsSection.jsx';
import PushNotificationsModal from './PushNotificationsModal.jsx';

export default function ManagerUpdatesTab({
  queries,
  notices,
  acks,
  holidays,
  leaves = [],
  sops = [],
  completions = [],
  attendanceLogs = [],
  workers,
  restaurantId,
  managerId,
  leavesSyncNotice = '',
  initialSection = 'queries',
  onQueriesChange,
  onNoticesChange,
  onHolidaysChange,
  onLeavesChange,
}) {
  const [section, setSection] = useState(initialSection || 'queries'); // 'queries' | 'leave' | 'notices' | 'holidays'
  const [showAlerts, setShowAlerts] = useState(false);
  const openQueryCount = queries.filter((q) => q.status === 'open').length;
  const pendingLeaveCount = leaves.filter((l) => l.status === 'pending').length;

  return (
    <div>
      {/* Clean Header without colored box */}
      <div
        style={{
          marginBottom: 14,
          display: 'flex',
          alignItems: 'flex-start',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ minWidth: 0 }}>
          <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: '-0.02em', margin: 0, color: 'var(--w-ink)' }}>
            Inbox & Notices
          </h1>
          <div className="m-meta-line w-num">
            {openQueryCount} open {openQueryCount === 1 ? 'query' : 'queries'} · {pendingLeaveCount} leave · {notices.length}{' '}
            {notices.length === 1 ? 'notice' : 'notices'} · {holidays.length}{' '}
            {holidays.length === 1 ? 'holiday' : 'holidays'}
          </div>
        </div>
        <button
          type="button"
          className="w-btn w-btn-subtle w-btn-sm"
          onClick={() => setShowAlerts(true)}
          aria-label="Push alert settings"
          style={{ flexShrink: 0 }}
        >
          <Bell size={15} />
          <span>Alerts</span>
        </button>
      </div>

      {/* Unified Management Sub-tabs */}
      <div className="w-filter-row" role="tablist" aria-label="Manage inbox and announcements">
        <button
          type="button"
          role="tab"
          aria-selected={section === 'queries'}
          className={`w-filter-btn w-num ${section === 'queries' ? 'active' : ''}`}
          onClick={() => setSection('queries')}
        >
          Queries ({openQueryCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'leave'}
          className={`w-filter-btn w-num ${section === 'leave' ? 'active' : ''}`}
          onClick={() => setSection('leave')}
        >
          Leave ({pendingLeaveCount})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'notices'}
          className={`w-filter-btn w-num ${section === 'notices' ? 'active' : ''}`}
          onClick={() => setSection('notices')}
        >
          Notices ({notices.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={section === 'holidays'}
          className={`w-filter-btn w-num ${section === 'holidays' ? 'active' : ''}`}
          onClick={() => setSection('holidays')}
        >
          Holidays ({holidays.length})
        </button>
      </div>

      <div key={section} className="w-tab-panel">
        {section === 'queries' && (
          <ManagerInbox
            queries={queries}
            workers={workers}
            sops={sops}
            completions={completions}
            managerId={managerId}
            onChange={onQueriesChange}
          />
        )}
        {section === 'leave' && (
          <LeaveRequestsSection
            leaves={leaves}
            workers={workers}
            sops={sops}
            attendanceLogs={attendanceLogs}
            managerId={managerId}
            syncNotice={leavesSyncNotice}
            onChange={onLeavesChange}
          />
        )}
        {section === 'notices' && (
          <NoticesSection
            notices={notices}
            acks={acks}
            workers={workers}
            restaurantId={restaurantId}
            managerId={managerId}
            onChange={onNoticesChange}
          />
        )}
        {section === 'holidays' && (
          <HolidaysSection
            holidays={holidays}
            restaurantId={restaurantId}
            managerId={managerId}
            onHolidaysChange={onHolidaysChange}
          />
        )}
      </div>

      <PushNotificationsModal
        open={showAlerts}
        onClose={() => setShowAlerts(false)}
        userId={managerId}
        restaurantId={restaurantId}
        role="manager"
      />
    </div>
  );
}
