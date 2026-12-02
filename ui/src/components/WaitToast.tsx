import { useEffect, useState } from 'react';
import { onPending, type Pending } from '../api';
import { Spinner } from './ui';

/** Shows nothing for quick requests. After 2s it says what it's doing; after 8s it explains the wait. */
export default function WaitToast() {
  const [pending, setPending] = useState<Pending[]>([]);
  const [now, setNow] = useState(Date.now());

  useEffect(() => onPending(setPending), []);
  useEffect(() => {
    if (!pending.length) return;
    const t = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(t);
  }, [pending.length]);

  const oldest = pending.reduce<Pending | null>((a, p) => (!a || p.started < a.started ? p : a), null);
  const secs = oldest ? Math.floor((now - oldest.started) / 1000) : 0;
  if (!oldest || secs < 2) return null;

  const waking = secs >= 8;
  // Fills towards 90% over about a minute, the usual time to wake the AI service.
  const progress = Math.min(0.9, secs / 70);

  return (
    <div className="waittoast" role="status" aria-live="polite">
      <Spinner />
      <div>
        <b>{oldest.label}&hellip;</b>
        <span>
          {waking
            ? `The AI service was asleep and is waking up. This can take up to a minute on the free plan. ${secs}s`
            : 'One moment.'}
        </span>
        {waking && (
          <i className="waitbar" aria-hidden="true">
            <i style={{ width: `${progress * 100}%` }} />
          </i>
        )}
      </div>
    </div>
  );
}
