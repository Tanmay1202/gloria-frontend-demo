import React from 'react';
import { Gift, UtensilsCrossed } from 'lucide-react';
import { useTilt } from '../lib/useTilt';

/** The loyalty card, drawn like the paper one people keep in a wallet. */
export default function StampCard({ stamps, note, pressLast = false, className = '' }) {
  const [tiltRef, tiltHandlers] = useTilt(5);
  if (!stamps) return null;
  const left = stamps.total - stamps.filled;
  const headline = stamps.ready
    ? `Your ${stamps.reward} is ready`
    : stamps.filled === 0
      ? `${stamps.total} ${stamps.total === 1 ? 'order' : 'orders'}, then a ${stamps.reward}`
      : `${left} more ${left === 1 ? 'order' : 'orders'} to a ${stamps.reward}`;

  return (
    <div className={`card-scene ${className}`} {...tiltHandlers}>
      <div ref={tiltRef} className="card-tilt rounded-2xl bg-brand-700 p-4 text-white sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-display text-lg leading-tight sm:text-xl">{headline}</p>
          <span className="shrink-0 text-sm font-bold tabular-nums text-honey-300">
            {stamps.filled}/{stamps.total}
          </span>
        </div>
        <div
          role="img"
          aria-label={`${stamps.filled} of ${stamps.total} stamps collected`}
          className="mt-3.5 grid grid-cols-5 gap-2"
        >
          {Array.from({ length: stamps.total }, (_, i) => {
            const Icon = i === stamps.total - 1 ? Gift : UtensilsCrossed;
            return (
              <span
                key={i}
                className={`${pressLast && i === stamps.filled - 1 ? 'stamp-press' : ''} mx-auto flex h-11 w-11 items-center justify-center rounded-full ${
                  i < stamps.filled
                    ? 'bg-honey-300 text-brand-700'
                    : 'border border-dashed border-white/45 text-white/45'
                }`}
              >
                <Icon className="h-4 w-4" />
              </span>
            );
          })}
        </div>
        {note && <p className="mt-3 text-xs leading-relaxed text-white/90">{note}</p>}
      </div>
    </div>
  );
}
