import StatusBadge from '../dashboard/StatusBadge';

export default function TransportStatusBadge({ status, className = '' }) {
  return <StatusBadge status={status} className={className} />;
}
