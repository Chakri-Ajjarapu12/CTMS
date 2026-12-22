import Badge from '../common/Badge';

const STATUS_TONE_MAP = {
  // Bus / vehicle statuses
  'ON TIME': 'success',
  AVAILABLE: 'success',
  COMPLETED: 'success',
  APPROVED: 'success',
  CONFIRMED: 'success',
  ACTIVE: 'success',
  VERIFIED: 'success',

  'ON TRIP': 'info',
  IN_PROGRESS: 'info',
  'IN PROGRESS': 'info',
  SCHEDULED: 'info',
  RESERVED: 'info',
  SUBMITTED: 'info',
  'UNDER REVIEW': 'info',
  DRAFT: 'neutral',
  REPLACED: 'neutral',

  DELAYED: 'warning',
  PENDING: 'warning',
  WAITLISTED: 'warning',
  MAINTENANCE: 'warning',

  'NOT AVAILABLE': 'danger',
  CANCELLED: 'danger',
  REJECTED: 'danger',
  INACTIVE: 'danger',
  DEACTIVATED: 'danger',
  FAILED: 'danger',
  EXPIRED: 'danger',
  SUSPENDED: 'warning',
  REVOKED: 'danger',

  // Live GPS tracking statuses
  'NOT STARTED': 'neutral',
  PAUSED: 'warning',
  STALE: 'warning',
  'CONNECTION LOST': 'danger',

  // Attendance & Operational issue statuses
  EXPECTED: 'info',
  BOARDED: 'success',
  'DROPPED OFF': 'success',
  ABSENT: 'danger',
  'MISSED PICKUP': 'warning',
  OPEN: 'danger',
  ACKNOWLEDGED: 'warning',
  RESOLVED: 'success',
  PUBLISHED: 'success',
  LOW: 'info',
  MEDIUM: 'warning',
  HIGH: 'danger',
  CRITICAL: 'danger',
};

export function StatusBadge({ status, className = '' }) {
  const normalized = String(status || 'UNKNOWN')
    .replace(/_/g, ' ')
    .trim()
    .toUpperCase();
  const tone = STATUS_TONE_MAP[normalized] || STATUS_TONE_MAP[String(status || '').toUpperCase()] || 'info';

  return (
    <Badge tone={tone} className={className}>
      {normalized}
    </Badge>
  );
}

export default StatusBadge;
