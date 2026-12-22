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
      {/* Warm Amber-Peach Header Card matching Worker Query tab */}
      <section
        className="w-greeting-box"
        style={{ boxShadow: '0 12px 28px rgba(184, 84, 11, 0.2), inset 0 1px 0 rgba(255,255,255,0.24)' }}
      >
        <h1 className="w-greeting-title">Inbox & Notices</h1>
        <p className="w-greeting-sub w-num">
          {openQueryCount} open {openQueryCount === 1 ? 'query' : 'queries'} · {notices.length}{' '}
          {notices.length === 1 ? 'notice' : 'notices'} · {holidays.length}{' '}
          {holidays.length === 1 ? 'holiday' : 'holidays'}
        </p>
      </section>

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
