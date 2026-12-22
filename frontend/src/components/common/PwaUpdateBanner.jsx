import { useEffect, useState } from 'react';
import { RefreshCw, X } from 'lucide-react';
import Button from '../ui/Button';

export default function PwaUpdateBanner() {
  const [updateAvailable, setUpdateAvailable] = useState(false);

  useEffect(() => {
    const onUpdate = () => setUpdateAvailable(true);
    window.addEventListener('ctms:pwa-update-available', onUpdate);
    return () => window.removeEventListener('ctms:pwa-update-available', onUpdate);
  }, []);

  if (!updateAvailable) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        position: 'fixed',
        bottom: '1rem',
        right: '1rem',
        zIndex: 9999,
        background: '#12366B',
        color: '#FFFFFF',
        padding: '0.85rem 1rem',
        borderRadius: '12px',
        boxShadow: '0 10px 28px rgba(18, 54, 107, 0.28)',
        display: 'flex',
        alignItems: 'center',
        gap: '0.75rem',
        maxWidth: '360px',
      }}
    >
      <span style={{ fontSize: '0.86rem', fontWeight: 600 }}>
        A new version of CTMS is ready.
      </span>
      <Button size="sm" onClick={() => window.location.reload()}>
        <RefreshCw size={14} /> Update
      </Button>
      <button
        type="button"
        onClick={() => setUpdateAvailable(false)}
        aria-label="Dismiss update notice"
        style={{ border: 0, background: 'none', color: '#FFFFFF', cursor: 'pointer', padding: 0 }}
      >
        <X size={16} />
      </button>
    </div>
  );
}
