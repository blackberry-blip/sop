import { useState } from 'react';
import ManagerInbox from './ManagerInbox.jsx';
import { NoticesSection, HolidaysSection } from './ManagerNotices.jsx';

export default function ManagerUpdatesTab({
  queries,
  notices,
  acks,
  holidays,
  workers,
  restaurantId,
  managerId,
  onQueriesChange,
  onNoticesChange,
  onHolidaysChange,
}) {
  const [section, setSection] = useState('queries'); // 'queries' | 'notices' | 'holidays'
  const openQueryCount = queries.filter((q) => q.status === 'open').length;

  return (
    <div>
      {/* Clean Header without colored box */}
      <div style={{ marginBottom: 14 }}>
        <h1 style={{ fontSize: 26, fontWeight: 900, letterSpacing: '-0.02em', margin: 0, color: 'var(--w-ink)' }}>
          Inbox & Notices
        </h1>
        <div className="m-meta-line w-num">
          {openQueryCount} open {openQueryCount === 1 ? 'query' : 'queries'} · {notices.length}{' '}
          {notices.length === 1 ? 'notice' : 'notices'} · {holidays.length}{' '}
          {holidays.length === 1 ? 'holiday' : 'holidays'}
        </div>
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
            managerId={managerId}
            onChange={onQueriesChange}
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
    </div>
  );
}
