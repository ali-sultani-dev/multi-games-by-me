"use client";

import { useCallback, useEffect, useRef, useState } from "react";

const MIN = 0.6;
const MAX = 4;

type View = { s: number; x: number; y: number };
type Pt = { x: number; y: number };

/**
 * Full-screen, Figma-style canvas: everything inside can be zoomed and moved.
 * Phones: pinch to zoom, drag with one finger to move.
 * Computers: scroll / trackpad to move, pinch or Ctrl + scroll to zoom.
 * Taps and clicks still work; a drag never counts as a tap.
 */
export default function ZoomPan({ children }: { children: React.ReactNode }) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const innerRef = useRef<HTMLDivElement>(null);
  const [view, setView] = useState<View>({ s: 1, x: 0, y: 0 });
  const viewRef = useRef(view);
  viewRef.current = view;

  const pointers = useRef(new Map<number, Pt>());
  const gesture = useRef<{ start: View; p0: Pt; d0: number; moved: boolean } | null>(null);
  const suppressClick = useRef(false);

  // While moving, let the browser treat the content as one fast layer.
  // When movement stops, drop that so everything is redrawn sharp at the new zoom.
  const [moving, setMoving] = useState(false);
  const settleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const markMoving = useCallback(() => {
    setMoving(true);
    if (settleTimer.current) clearTimeout(settleTimer.current);
    settleTimer.current = setTimeout(() => setMoving(false), 180);
  }, []);

  // Keep the content on screen: no panning past its edges, centred when smaller than the screen.
  const clamp = useCallback((v: View): View => {
    const wrap = wrapRef.current;
    const inner = innerRef.current;
    if (!wrap || !inner) return v;
    const W = wrap.clientWidth;
    const H = wrap.clientHeight;
    const s = Math.min(MAX, Math.max(MIN, v.s));
    const cw = inner.offsetWidth * s;
    const ch = inner.offsetHeight * s;
    const x = cw <= W ? (W - cw) / 2 : Math.min(0, Math.max(W - cw, v.x));
    const y = ch <= H ? 0 : Math.min(0, Math.max(H - ch, v.y));
    return { s, x, y };
  }, []);

  const local = (e: { clientX: number; clientY: number }): Pt => {
    const r = wrapRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const zoomAt = useCallback(
    (factor: number, px: number, py: number) => {
      const from = viewRef.current;
      const s = Math.min(MAX, Math.max(MIN, from.s * factor));
      const cx = (px - from.x) / from.s;
      const cy = (py - from.y) / from.s;
      setView(clamp({ s, x: px - cx * s, y: py - cy * s }));
      markMoving();
    },
    [clamp, markMoving],
  );

  const centreZoom = (factor: number) => {
    const el = wrapRef.current;
    if (el) zoomAt(factor, el.clientWidth / 2, el.clientHeight / 2);
  };

  function pinch() {
    const [a, b] = [...pointers.current.values()];
    return { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) || 1 };
  }

  function begin(moved = false) {
    const pts = [...pointers.current.values()];
    if (pts.length === 1) gesture.current = { start: viewRef.current, p0: pts[0], d0: 1, moved };
    else if (pts.length >= 2) {
      const { mid, dist } = pinch();
      gesture.current = { start: viewRef.current, p0: mid, d0: dist, moved: true };
    }
  }

  function onPointerDown(e: React.PointerEvent) {
    if ((e.target as HTMLElement).closest(".zoom-btns")) return;
    if (e.pointerType === "mouse" && e.button !== 0) return;
    pointers.current.set(e.pointerId, local(e));
    suppressClick.current = false;
    begin();
  }

  function onPointerMove(e: React.PointerEvent) {
    if (!pointers.current.has(e.pointerId) || !gesture.current) return;
    pointers.current.set(e.pointerId, local(e));
    const g = gesture.current;

    if (pointers.current.size >= 2) {
      const { mid, dist } = pinch();
      const s = Math.min(MAX, Math.max(MIN, (g.start.s * dist) / g.d0));
      const cx = (g.p0.x - g.start.x) / g.start.s;
      const cy = (g.p0.y - g.start.y) / g.start.s;
      setView(clamp({ s, x: mid.x - cx * s, y: mid.y - cy * s }));
      suppressClick.current = true;
      markMoving();
      return;
    }

    const p = [...pointers.current.values()][0];
    const dx = p.x - g.p0.x;
    const dy = p.y - g.p0.y;
    if (!g.moved && Math.hypot(dx, dy) > 8) g.moved = true;
    if (g.moved) {
      setView(clamp({ s: g.start.s, x: g.start.x + dx, y: g.start.y + dy }));
      suppressClick.current = true;
      markMoving();
    }
  }

  function onPointerUp(e: React.PointerEvent) {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size > 0) begin(true);
    else gesture.current = null;
  }

  // Scroll / trackpad: move around. Ctrl + scroll or trackpad pinch: zoom.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        const r = el.getBoundingClientRect();
        zoomAt(Math.exp(-e.deltaY * 0.01), e.clientX - r.left, e.clientY - r.top);
      } else {
        const v = viewRef.current;
        setView(clamp({ s: v.s, x: v.x - e.deltaX, y: v.y - e.deltaY }));
        markMoving();
      }
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt, clamp, markMoving]);

  // Re-check limits when the screen or the content changes size.
  useEffect(() => {
    const fix = () => setView((v) => clamp(v));
    const ro = new ResizeObserver(fix);
    if (innerRef.current) ro.observe(innerRef.current);
    if (wrapRef.current) ro.observe(wrapRef.current);
    return () => ro.disconnect();
  }, [clamp]);

  const changed = Math.abs(view.s - 1) > 0.001;

  return (
    <div
      ref={wrapRef}
      className="canvas"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerUp}
      onClickCapture={(e) => {
        if (suppressClick.current) {
          e.stopPropagation();
          e.preventDefault();
          suppressClick.current = false;
        }
      }}
    >
      <div
        ref={innerRef}
        className="canvas-inner"
        style={{
          transform: `translate(${view.x}px, ${view.y}px) scale(${view.s})`,
          willChange: moving ? "transform" : "auto",
        }}
      >
        {children}
      </div>

      <div className="zoom-btns">
        <button aria-label="Zoom out" onClick={() => centreZoom(1 / 1.3)} disabled={view.s <= MIN + 0.001}>
          −
        </button>
        <span className="zoom-pct">{Math.round(view.s * 100)}%</span>
        <button aria-label="Zoom in" onClick={() => centreZoom(1.3)} disabled={view.s >= MAX - 0.001}>
          +
        </button>
        {changed && (
          <button aria-label="Reset zoom" onClick={() => setView(clamp({ s: 1, x: 0, y: 0 }))}>
            ⟲
          </button>
        )}
      </div>
    </div>
  );
}
