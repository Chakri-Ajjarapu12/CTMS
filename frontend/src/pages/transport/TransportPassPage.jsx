import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowLeft, RefreshCw } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import Button from '../../components/ui/Button';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import EmptyState from '../../components/common/EmptyState';
import DigitalPassCard from '../../components/transport/DigitalPassCard';
import { getMyTransportApplications, getMyTransportPasses } from '../../services/transportService';
import '../../components/transport/transport.css';

export default function TransportPassPage({ role = 'STUDENT' }) {
  const basePath = role === 'STAFF' ? '/staff/transport' : '/student/transport';
  const [passes, setPasses] = useState([]);
  const [approvedAppId, setApprovedAppId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = () => {
    setLoading(true);
    setError('');
    Promise.all([getMyTransportPasses(), getMyTransportApplications({ status: 'APPROVED', limit: 1 })])
      .then(([passList, appData]) => {
        setPasses(passList || []);
        setApprovedAppId(appData?.items?.[0]?.id || null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading ctms-no-print">
          <div>
            <Link to={basePath} className="ctms-tp-back" style={{ textDecoration: 'none' }}>
              <ArrowLeft size={16} /> Back to Transport Portal
            </Link>
            <h1>My Digital Transport Pass</h1>
            <p>Present your QR pass when boarding the college bus or during verification.</p>
          </div>
          {approvedAppId && (
            <div className="ctms-tp-actions">
              <Button to={`${basePath}/apply?renew=${approvedAppId}`} variant="outline">
                <RefreshCw size={16} /> Renew Pass
              </Button>
            </div>
          )}
        </div>

        {loading ? (
          <LoadingSpinner label="Loading your digital transport pass..." />
        ) : error ? (
          <ErrorState message={error} onRetry={load} />
        ) : !passes.length ? (
          <Card>
            <EmptyState
              title="No transport pass issued yet"
              description="Once your transport application is approved by the administrator, your digital pass and QR code will appear here."
              action={<Button to={`${basePath}/apply`}>Apply for Transport</Button>}
            />
          </Card>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {passes.map((pass) => (
              <DigitalPassCard key={pass.id} pass={pass} showActions />
            ))}
          </div>
        )}
      </section>
    </DashboardLayout>
  );
}
