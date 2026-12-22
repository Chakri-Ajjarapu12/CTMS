import {
  Activity,
  BarChart3,
  BellRing,
  Bus,
  CalendarClock,
  CheckCircle2,
  Database,
  GraduationCap,
  MapPin,
  RefreshCw,
  Route,
  ShieldCheck,
  Smartphone,
  Users,
  XCircle,
  AlertTriangle,
} from 'lucide-react';
import Badge from '../components/common/Badge';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import { API_BASE_URL } from '../services/api';
import { useSystemStatus } from '../context/SystemStatusContext';
import './Home.css';

const USER_ROLES = [
  {
    title: 'Admin',
    description:
      'Oversee campus fleet assets, routes, driver assignments, schedules, and operational analytics.',
    icon: ShieldCheck,
  },
  {
    title: 'Student',
    description:
      'Check assigned bus routes, view stop timings, follow active trips, and receive delay updates.',
    icon: GraduationCap,
  },
  {
    title: 'Driver',
    description:
      'View daily trip assignments and share live route location while the driver app is active.',
    icon: Bus,
  },
  {
    title: 'Faculty & Staff',
    description:
      'Check shared vehicle availability and submit institutional vehicle booking requests.',
    icon: Users,
  },
];

const PLANNED_FEATURES = [
  {
    title: 'Bus & Vehicle Management',
    description:
      'Maintain fleet inventory, registration records, seating capacities, and maintenance availability.',
    icon: Bus,
  },
  {
    title: 'Route & Schedule Management',
    description:
      'Organize pickup points, campus corridors, shift timetables, and driver allocations centrally.',
    icon: Route,
  },
  {
    title: 'Real-Time GPS Tracking',
    description:
      'Share live bus coordinates while the driver application is active in the foreground.',
    icon: MapPin,
  },
  {
    title: 'Automatic Delay Alerts',
    description:
      'Notify passengers promptly when active routes experience traffic delays or schedule changes.',
    icon: BellRing,
  },
  {
    title: 'Staff Vehicle Booking',
    description:
      'Coordinate official department transport requests against real-time fleet availability.',
    icon: CalendarClock,
  },
  {
    title: 'Reports & Analytics',
    description:
      'Track punctuality trends, route utilization, and fleet readiness across academic terms.',
    icon: BarChart3,
  },
];

function getBackendBadge(health) {
  if (health.loading) return { tone: 'info', label: 'Checking...' };
  if (health.reachable && health.success) return { tone: 'success', label: 'Connected' };
  if (health.reachable) return { tone: 'warning', label: 'Degraded (DB)' };
  return { tone: 'danger', label: 'Unreachable' };
}

function getDatabaseBadge(health) {
  if (health.loading) return { tone: 'info', label: 'Checking...' };
  if (health.database === 'connected') return { tone: 'success', label: 'Connected' };
  if (health.database === 'disconnected') return { tone: 'danger', label: 'Disconnected' };
  return { tone: 'warning', label: 'Unknown' };
}

export function Home() {
  const { health, refreshHealth } = useSystemStatus();
  const backendBadge = getBackendBadge(health);
  const dbBadge = getDatabaseBadge(health);

  const StatusIcon = health.loading
    ? Activity
    : health.success
      ? CheckCircle2
      : health.reachable
        ? AlertTriangle
        : XCircle;

  return (
    <>
      {/* Hero Section */}
      <section className="home-hero">
        <div className="container home-hero__grid">
          <div className="home-hero__content">
            <Badge tone="info">AITAM Institutional Platform &bull; PWA Ready</Badge>
            <h1 className="home-hero__title">
              College Transportation Management System
            </h1>
            <p className="home-hero__description">
              A unified, mobile-first platform built for Aditya Institute of Technology and
              Management (AITAM) to connect administrators, students, drivers, and faculty on one
              reliable campus transport network.
            </p>

            <div className="home-hero__actions">
              <Button href="#features" variant="primary" size="lg">
                Explore Capabilities
              </Button>
              <Button href="#status" variant="outline" size="lg">
                Check System Status
              </Button>
            </div>

            <div className="home-hero__note">
              <Smartphone size={18} aria-hidden="true" />
              <span>
                Installable Progressive Web App foundation. Initial GPS tracking will operate
                while the driver app is active; native background tracking can be evaluated in a
                later phase.
              </span>
            </div>
          </div>

          <div className="home-hero__visual">
            <div className="home-hero__media-card">
              <img
                src="/images/campus-bus-hero.svg"
                alt="Placeholder illustration of a college shuttle bus traveling along a campus route"
                className="home-hero__image"
                width="800"
                height="520"
              />
            </div>
          </div>
        </div>
      </section>

      {/* Live API & Database Health Section */}
      <section id="status" className="home-section">
        <div className="container">
          <Card padding="spacious" className="status-card">
            <div className="status-card__top">
              <div className="status-card__heading">
                <span className="status-card__icon-box" aria-hidden="true">
                  <StatusIcon size={22} />
                </span>
                <div>
                  <h2 style={{ fontSize: '1.25rem' }}>Live System Connectivity</h2>
                  <p style={{ fontSize: '0.875rem', color: 'var(--color-text-muted)' }}>
                    Real-time check via Axios against the Express API and PostgreSQL pool
                  </p>
                </div>
              </div>

              <Button
                variant="secondary"
                size="sm"
                onClick={refreshHealth}
                disabled={health.loading}
              >
                <RefreshCw
                  size={15}
                  className={health.loading ? 'spin' : ''}
                  aria-hidden="true"
                />
                {health.loading ? 'Checking...' : 'Refresh Status'}
              </Button>
            </div>

            <div className="status-card__metrics">
              <div className="status-metric">
                <span className="status-metric__label">Backend API</span>
                <div className="status-metric__value">
                  <Badge tone={backendBadge.tone}>{backendBadge.label}</Badge>
                </div>
              </div>

              <div className="status-metric">
                <span className="status-metric__label">
                  <Database
                    size={12}
                    style={{ display: 'inline', verticalAlign: '-1px', marginRight: '4px' }}
                    aria-hidden="true"
                  />
                  PostgreSQL (ctms_db)
                </span>
                <div className="status-metric__value">
                  <Badge tone={dbBadge.tone}>{dbBadge.label}</Badge>
                </div>
              </div>

              <div className="status-metric">
                <span className="status-metric__label">Configured API Base URL</span>
                <span className="status-metric__mono">{API_BASE_URL}</span>
              </div>
            </div>

            <div className="status-card__footer">
              <span>
                <strong>Message:</strong> {health.message}
              </span>
              <span>
                {health.lastChecked
                  ? `Last checked: ${health.lastChecked.toLocaleTimeString()}`
                  : 'Waiting for first check...'}
              </span>
            </div>
          </Card>
        </div>
      </section>

      {/* Four User Roles */}
      <section id="roles" className="home-section home-section--surface">
        <div className="container">
          <div className="home-section__header">
            <Badge tone="info">Stakeholders</Badge>
            <h2 className="home-section__title">Designed for Four Campus User Groups</h2>
            <p className="home-section__subtitle">
              Role-specific dashboards and workflows will be implemented in upcoming phases on top
              of this initialized architecture.
            </p>
          </div>

          <div className="card-grid card-grid--roles">
            {USER_ROLES.map(({ title, description, icon: Icon }) => (
              <Card key={title} interactive className="role-card">
                <span className="role-card__icon" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <h3 className="role-card__title">{title}</h3>
                <p className="role-card__text">{description}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>

      {/* Feature Overview */}
      <section id="features" className="home-section">
        <div className="container">
          <div className="home-section__header">
            <Badge tone="info">Roadmap</Badge>
            <h2 className="home-section__title">Core Capabilities Being Built</h2>
            <p className="home-section__subtitle">
              This initialization establishes the React + Express + PostgreSQL + PWA foundation.
              The modules below will be delivered incrementally in subsequent prompts.
            </p>
          </div>

          <div className="card-grid card-grid--features">
            {PLANNED_FEATURES.map(({ title, description, icon: Icon }) => (
              <Card key={title} interactive className="feature-card">
                <span className="feature-card__icon" aria-hidden="true">
                  <Icon size={22} />
                </span>
                <h3 className="feature-card__title">{title}</h3>
                <p className="feature-card__text">{description}</p>
              </Card>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}

export default Home;
