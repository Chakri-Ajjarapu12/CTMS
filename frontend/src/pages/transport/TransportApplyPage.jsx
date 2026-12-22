import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { ArrowLeft } from 'lucide-react';
import DashboardLayout from '../../components/layout/DashboardLayout';
import Card from '../../components/ui/Card';
import LoadingSpinner from '../../components/common/LoadingSpinner';
import ErrorState from '../../components/common/ErrorState';
import TransportApplicationForm from '../../components/transport/TransportApplicationForm';
import {
  createTransportApplication,
  getTransportApplication,
  renewTransportApplication,
  submitTransportApplication,
  updateTransportApplication,
} from '../../services/transportService';
import '../../components/transport/transport.css';

export default function TransportApplyPage({ role = 'STUDENT' }) {
  const basePath = role === 'STAFF' ? '/staff/transport' : '/student/transport';
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const draftId = searchParams.get('draft');
  const renewId = searchParams.get('renew');

  const [initialValues, setInitialValues] = useState(null);
  const [loading, setLoading] = useState(Boolean(draftId || renewId));
  const [error, setError] = useState('');

  useEffect(() => {
    const sourceId = draftId || renewId;
    if (!sourceId) return undefined;
    let active = true;
    setLoading(true);
    getTransportApplication(sourceId)
      .then((app) => {
        if (!active) return;
        if (renewId) {
          setInitialValues({
            academic_period: '',
            route_id: app.route_id,
            boarding_stop_id: app.boarding_stop_id,
            dropoff_stop_id: app.dropoff_stop_id || '',
            schedule_id: app.schedule_id,
            transport_start_date: '',
            transport_end_date: '',
            special_requirements: app.special_requirements || '',
            additional_notes: app.additional_notes || '',
            emergency_contact_name: app.emergency_contact_name,
            emergency_contact_relationship: app.emergency_contact_relationship,
            emergency_contact_phone: app.emergency_contact_phone,
          });
        } else {
          setInitialValues(app);
        }
      })
      .catch((err) => {
        if (active) setError(err.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [draftId, renewId]);

  const formatApiError = (err) => {
    if (err.errors?.length) {
      return err.errors.map((e) => e.message).join(' ');
    }
    return err.message;
  };

  const handleSaveDraft = async (payload) => {
    setError('');
    try {
      if (draftId) {
        await updateTransportApplication(draftId, payload);
      } else {
        await createTransportApplication({ ...payload, submit: false });
      }
      navigate(`${basePath}/application`, {
        state: { notice: 'Draft saved successfully. You can review and submit it anytime.' },
      });
    } catch (err) {
      setError(formatApiError(err));
    }
  };

  const handleSubmit = async (payload) => {
    setError('');
    try {
      if (renewId) {
        await renewTransportApplication(renewId, { ...payload, submit: true });
        navigate(`${basePath}/application`, {
          state: { notice: 'Transport renewal application submitted successfully.' },
        });
        return;
      }

      if (draftId) {
        await updateTransportApplication(draftId, payload);
        await submitTransportApplication(draftId, {
          confirmed_accuracy: payload.confirmed_accuracy,
        });
      } else {
        await createTransportApplication({ ...payload, submit: true });
      }

      navigate(`${basePath}/application`, {
        state: { notice: 'Transport application submitted successfully for administrative review.' },
      });
    } catch (err) {
      setError(formatApiError(err));
    }
  };

  return (
    <DashboardLayout>
      <section className="ctms-tp-page">
        <div className="ctms-tp-heading">
          <div>
            <button type="button" className="ctms-tp-back" onClick={() => navigate(basePath)}>
              <ArrowLeft size={16} /> Back to Transport Portal
            </button>
            <h1>
              {renewId
                ? 'Apply for Transport Renewal'
                : draftId
                  ? 'Continue Transport Draft'
                  : `${role === 'STAFF' ? 'Staff' : 'Student'} Transport Registration`}
            </h1>
            <p>
              {renewId
                ? 'Confirm or update your preferred route and boarding point to renew your transport pass.'
                : role === 'STUDENT'
                  ? 'Confirm your student profile details and choose your preferred route and boarding stop.'
                  : 'Select an eligible active route, boarding stop, and published schedule.'}
            </p>
          </div>
        </div>

        {role === 'STAFF' && (
          <div className="ctms-campus-banner">
            <img
              src="/images/aitam-staff-transport.jpg"
              alt="AITAM institutional staff and faculty transport shuttle outside campus building"
              className="ctms-campus-banner__img"
              loading="lazy"
            />
            <div className="ctms-campus-banner__caption">
              <strong>AITAM Faculty &amp; Staff Transport Service</strong>
              <span>Official campus shuttle &amp; route registration</span>
            </div>
          </div>
        )}

        {error && (
          <div className="ctms-tp-notice-err" role="alert">
            {error}
          </div>
        )}

        {loading ? (
          <LoadingSpinner label="Preparing application form..." />
        ) : error && (draftId || renewId) && !initialValues ? (
          <ErrorState message={error} />
        ) : (
          <Card>
            <TransportApplicationForm
              role={role}
              initialValues={initialValues}
              isRenewal={Boolean(renewId)}
              onSaveDraft={handleSaveDraft}
              onSubmitApplication={handleSubmit}
              onCancel={() => navigate(basePath)}
            />
          </Card>
        )}
      </section>
    </DashboardLayout>
  );
}
