import { useCallback, useRef } from 'react';

/** Leans an element gently toward the mouse. Does nothing on touch or with reduced motion. */
export function useTilt(maxDegrees = 8) {
  const ref = useRef(null);
  const set = (x, y) => {
    ref.current?.style.setProperty('--tilt-x', `${x.toFixed(2)}deg`);
    ref.current?.style.setProperty('--tilt-y', `${y.toFixed(2)}deg`);
  };
  const onPointerMove = useCallback(
    (e) => {
      if (e.pointerType !== 'mouse' || !ref.current) return;
      if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const box = e.currentTarget.getBoundingClientRect();
      const x = (e.clientX - box.left) / box.width - 0.5;
      const y = (e.clientY - box.top) / box.height - 0.5;
      set(-y * 2 * maxDegrees, x * 2 * maxDegrees);
    },
    [maxDegrees]
  );
  const onPointerLeave = useCallback(() => set(0, 0), []);
  return [ref, { onPointerMove, onPointerLeave }];
}
