import { Component } from 'react';
import Button from '../ui/Button';
import Card from '../ui/Card';

/**
 * Prevents uncaught React render errors from breaking the entire application shell.
 */
export class ErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { hasError: false };
  }

  static getDerivedStateFromError() {
    return { hasError: true };
  }

  componentDidCatch(error, errorInfo) {
    console.error('CTMS UI ErrorBoundary caught an error:', error, errorInfo);
  }

  handleReload = () => {
    window.location.assign('/');
  };

  render() {
    if (this.state.hasError) {
      return (
        <div
          style={{
            minHeight: '100vh',
            display: 'grid',
            placeItems: 'center',
            padding: '1.5rem',
            backgroundColor: 'var(--color-bg)',
          }}
        >
          <Card padding="spacious" style={{ maxWidth: '460px', textAlign: 'center' }}>
            <h1 style={{ fontSize: '1.5rem', marginBottom: '0.75rem' }}>
              Something went wrong
            </h1>
            <p style={{ color: 'var(--color-text-muted)', marginBottom: '1.5rem' }}>
              An unexpected display error occurred in the CTMS interface. Reload the page to
              continue.
            </p>
            <Button onClick={this.handleReload}>Return to Home</Button>
          </Card>
        </div>
      );
    }

    return this.props.children;
  }
}

export default ErrorBoundary;
