import { ArrowLeft, Compass } from 'lucide-react';
import Badge from '../components/common/Badge';
import Button from '../components/ui/Button';
import Card from '../components/ui/Card';
import './NotFound.css';

export function NotFound() {
  return (
    <section className="not-found">
      <Card padding="spacious" className="not-found__card">
        <Badge tone="warning">
          <Compass size={14} aria-hidden="true" />
          Route Not Found
        </Badge>
        <div className="not-found__code" aria-hidden="true">
          404
        </div>
        <h1 className="not-found__title">Page not found</h1>
        <p className="not-found__text">
          The page you are looking for does not exist or has not been added yet in this phase of
          CTMS development.
        </p>
        <Button to="/" variant="primary">
          <ArrowLeft size={16} aria-hidden="true" />
          Back to Home
        </Button>
      </Card>
    </section>
  );
}

export default NotFound;
