import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { formatCAD } from '../lib/format';
import { frontIndex, platePlace, restingTurn } from '../lib/turntable';

const PLATES = [
  { name: 'Holstein Schnitzel', file: 'holstein' },
  { name: 'Marinara Schnitzel', file: 'marinara' },
  { name: 'Vienna Schnitzel', file: 'vienna' },
  { name: 'Pizza Schnitzel', file: 'pizza' },
];
const COUNT = PLATES.length;
const srcOf = (plate) => `/images/schnitzelz/plate-${plate.file}.webp`;

/**
 * A table that turns. Four real plates lie on a cloth in 3D space; the one that comes to the front
 * is lifted toward the guest and can be ordered. Positions are written straight to the elements,
 * so turning it never re-renders the page.
 */
export default function DishTable({ menuItems, ready, onOrder }) {
  const [front, setFront] = useState(0);
  const sceneRef = useRef(null);
  const clothRef = useRef(null);
  const plateRefs = useRef([]);
  const shadowRefs = useRef([]);
  const state = useRef({ turn: 0, frame: 0, drag: null });

  const draw = useCallback(() => {
    const { turn } = state.current;
    if (clothRef.current) {
      clothRef.current.style.transform = `translate(-50%, -50%) rotate(${(turn * 360) / COUNT}deg)`;
    }
    PLATES.forEach((_, i) => {
      const { x, y, near } = platePlace(i, turn, COUNT);
      const served = near ** 4;
      const at = `translate(-50%, -50%) translate3d(${(x * 34).toFixed(2)}cqw, ${(y * 25 - 1).toFixed(2)}cqw,`;
      const size = (0.64 + served * 0.26).toFixed(3);
      const plate = plateRefs.current[i];
      const shadow = shadowRefs.current[i];
      if (!plate || !shadow) return;
      plate.style.transform = `${at} ${(2 + served * 22).toFixed(1)}px) rotateX(${(-served * 30).toFixed(1)}deg) scale(${size})`;
      shadow.style.transform = `${at} 1px) scale(${size})`;
      shadow.style.opacity = (0.85 - served * 0.3).toFixed(2);
    });
    setFront(frontIndex(turn, COUNT));
  }, []);

  const turnTo = useCallback(
    (target, duration = 620) => {
      const s = state.current;
      cancelAnimationFrame(s.frame);
      const from = s.turn;
      if (duration === 0 || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        s.turn = target;
        draw();
        return;
      }
      const start = performance.now();
      const step = (now) => {
        const t = Math.min(1, Math.max(0, (now - start) / duration));
        s.turn = from + (target - from) * (1 - (1 - t) ** 3);
        draw();
        if (t < 1) s.frame = requestAnimationFrame(step);
      };
      s.frame = requestAnimationFrame(step);
    },
    [draw]
  );

  // The table settles into place once, when the page opens
  useEffect(() => {
    const s = state.current;
    s.turn = -0.55;
    draw();
    turnTo(0, 1300);
    return () => cancelAnimationFrame(s.frame);
  }, [draw, turnTo]);

  const onPointerDown = (e) => {
    if (e.button !== 0) return;
    const s = state.current;
    cancelAnimationFrame(s.frame);
    s.drag = { x: e.clientX, turn: s.turn, lastX: e.clientX, lastAt: e.timeStamp, speed: 0 };
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };
  const onPointerMove = (e) => {
    const s = state.current;
    if (!s.drag) return;
    const perPlate = sceneRef.current.offsetWidth * 0.5;
    const dt = Math.max(1, e.timeStamp - s.drag.lastAt);
    s.drag.speed = (((e.clientX - s.drag.lastX) / perPlate) * 1000) / dt;
    s.drag.lastX = e.clientX;
    s.drag.lastAt = e.timeStamp;
    s.turn = s.drag.turn - (e.clientX - s.drag.x) / perPlate;
    draw();
  };
  const onPointerEnd = () => {
    const s = state.current;
    if (!s.drag) return;
    const { speed } = s.drag;
    s.drag = null;
    turnTo(restingTurn(s.turn, -speed), 450);
  };

  const move = (by) => turnTo(Math.round(state.current.turn) + by);
  const plate = PLATES[front];
  const dish = menuItems.find((m) => m.name === plate.name);

  return (
    <div role="group" aria-label="Turn the table to see four of our plates" className="min-w-0">
      <div
        ref={sceneRef}
        className="table-scene"
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={onPointerEnd}
        onPointerCancel={onPointerEnd}
      >
        <div className="table-top">
          <div className="table-cloth-edge" />
          <div ref={clothRef} className="table-cloth" />
          {PLATES.map((p, i) => (
            <span
              key={p.file}
              ref={(el) => (shadowRefs.current[i] = el)}
              className="table-shadow"
            />
          ))}
          {PLATES.map((p, i) => (
            <img
              key={p.file}
              ref={(el) => (plateRefs.current[i] = el)}
              src={srcOf(p)}
              alt={i === front ? `${p.name} with fries and bean salad` : ''}
              aria-hidden={i !== front}
              width="760"
              height="670"
              draggable="false"
              data-dish={i === front ? dish?.id : undefined}
              className="table-plate"
            />
          ))}
        </div>
      </div>

      <div
        data-dish-card
        className="relative z-10 mx-auto mt-2 flex max-w-md items-center gap-2 rounded-2xl border border-line bg-white p-2 shadow-[0_18px_40px_-24px_rgba(46,26,16,0.5)]"
      >
        <button
          type="button"
          onClick={() => move(-1)}
          aria-label="Previous plate"
          className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-bark-500 transition hover:bg-honey-50 hover:text-brand-600"
        >
          <ChevronLeft className="h-5 w-5" />
        </button>
        <div className="min-w-0 flex-1" aria-live="polite">
          <p className="font-display text-base leading-tight text-bark-900 sm:text-lg">
            {plate.name}
          </p>
          <p className="text-sm font-bold tabular-nums text-brand-600">
            {dish ? formatCAD(dish.price_cents) : ready ? 'Not available today' : '\u00a0'}
          </p>
        </div>
        {dish && (
          <button
            type="button"
            onClick={() => onOrder(dish)}
            className="min-h-[44px] shrink-0 whitespace-nowrap rounded-xl bg-brand-500 px-4 text-sm font-bold text-white transition hover:bg-brand-700 active:scale-[0.98]"
          >
            Order Now
          </button>
        )}
        <button
          type="button"
          onClick={() => move(1)}
          aria-label="Next plate"
          className="flex h-11 w-9 shrink-0 items-center justify-center rounded-xl text-bark-500 transition hover:bg-honey-50 hover:text-brand-600"
        >
          <ChevronRight className="h-5 w-5" />
        </button>
      </div>
    </div>
  );
}
