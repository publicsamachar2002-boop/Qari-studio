import React, { useEffect, useRef, useState } from 'react';
import { Layers, Music2 } from 'lucide-react';
import { formatTime } from '../lib/formatters';

interface WaveformTimelineProps {
  peaks: number[];
  duration: number;
  currentTime: number;
  trimStart: number;
  trimEnd: number;
  cutMode: boolean;
  cutRange: { start: number; end: number } | null;
  backingName: string | null;
  backingPeaks: number[];
  ambientDroneEnabled: boolean;
  backingMuted: boolean;
  onSeek: (time: number) => void;
  onTrimChange: (start: number, end: number) => void;
  onCutRangeChange: (range: { start: number; end: number } | null) => void;
}

export function WaveformTimeline({
  peaks,
  duration,
  currentTime,
  trimStart,
  trimEnd,
  cutMode,
  cutRange,
  backingName,
  backingPeaks,
  ambientDroneEnabled,
  backingMuted,
  onSeek,
  onTrimChange,
  onCutRangeChange,
}: WaveformTimelineProps) {
  const trackRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [dragging, setDragging] = useState<'playhead' | 'trimStart' | 'trimEnd' | 'cutSelect' | null>(null);
  const cutAnchorRef = useRef<number>(0);

  const safeDuration = Math.max(0.1, duration);

  const pointerToTime = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    return ratio * safeDuration;
  };

  // Draw primary waveform canvas
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const rect = canvas.getBoundingClientRect();
    if (canvas.width !== Math.round(rect.width * dpr) || canvas.height !== Math.round(rect.height * dpr)) {
      canvas.width = Math.round(rect.width * dpr);
      canvas.height = Math.round(rect.height * dpr);
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const w = rect.width;
    const h = rect.height;
    ctx.clearRect(0, 0, w, h);

    // Subtle baseline
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.14)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();

    const bars = peaks.length > 0 ? peaks : new Array(120).fill(0.18);
    const step = w / bars.length;
    const barW = Math.max(1.5, step * 0.62);

    const trimStartRatio = trimStart / safeDuration;
    const trimEndRatio = trimEnd / safeDuration;
    const playRatio = currentTime / safeDuration;

    for (let i = 0; i < bars.length; i++) {
      const posRatio = i / bars.length;
      const amp = Math.max(0.05, bars[i]);
      const barH = amp * (h * 0.8);
      const x = i * step + (step - barW) / 2;
      const y = (h - barH) / 2;

      const outsideTrim = posRatio < trimStartRatio || posRatio > trimEndRatio;
      const inCut =
        cutRange && posRatio >= cutRange.start / safeDuration && posRatio <= cutRange.end / safeDuration;

      if (inCut) {
        ctx.fillStyle = 'rgba(244, 63, 94, 0.72)';
      } else if (outsideTrim) {
        ctx.fillStyle = 'rgba(100, 116, 139, 0.28)';
      } else if (posRatio <= playRatio) {
        ctx.fillStyle = '#E5C45E';
      } else {
        ctx.fillStyle = 'rgba(59, 192, 189, 0.62)';
      }

      ctx.beginPath();
      ctx.roundRect(x, y, barW, barH, 1.5);
      ctx.fill();
    }
  }, [peaks, safeDuration, currentTime, trimStart, trimEnd, cutRange]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const t = pointerToTime(e.clientX);
    if (cutMode) {
      cutAnchorRef.current = t;
      onCutRangeChange({ start: t, end: t });
      setDragging('cutSelect');
    } else {
      onSeek(t);
      setDragging('playhead');
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragging) return;
    const t = pointerToTime(e.clientX);

    if (dragging === 'playhead') {
      onSeek(t);
    } else if (dragging === 'trimStart') {
      onTrimChange(Math.min(t, trimEnd - 0.2), trimEnd);
    } else if (dragging === 'trimEnd') {
      onTrimChange(trimStart, Math.max(t, trimStart + 0.2));
    } else if (dragging === 'cutSelect') {
      const start = Math.min(cutAnchorRef.current, t);
      const end = Math.max(cutAnchorRef.current, t);
      onCutRangeChange({ start, end });
    }
  };

  const handlePointerUp = () => {
    if (dragging === 'cutSelect' && cutRange && cutRange.end - cutRange.start < 0.15) {
      onCutRangeChange(null);
    }
    setDragging(null);
  };

  const startPct = (trimStart / safeDuration) * 100;
  const endPct = (trimEnd / safeDuration) * 100;
  const playPct = (Math.min(safeDuration, currentTime) / safeDuration) * 100;

  return (
    <div className="space-y-3 select-none">
      {/* Time ruler */}
      <div className="flex items-center justify-between text-[11px] font-mono-num text-[#6B7890] px-1">
        <span>00:00</span>
        <span>{formatTime(safeDuration * 0.25)}</span>
        <span>{formatTime(safeDuration * 0.5)}</span>
        <span>{formatTime(safeDuration * 0.75)}</span>
        <span>{formatTime(safeDuration)}</span>
      </div>

      {/* Track 1: Primary Recitation */}
      <div className="rounded-2xl bg-[#080D18] border border-[#94A3B8]/12 p-3">
        <div className="flex items-center justify-between text-[11px] text-[#9CA8BC] mb-2 px-1">
          <span className="font-medium text-[#CBD5E1]">Track 1 · Primary Recitation</span>
          <span className="font-mono-num">
            {cutMode && cutRange
              ? `Selected cut: ${formatTime(cutRange.start, true)} – ${formatTime(cutRange.end, true)}`
              : `Active range: ${formatTime(trimStart, true)} – ${formatTime(trimEnd, true)}`}
          </span>
        </div>

        <div
          ref={trackRef}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerUp}
          className={`relative h-28 sm:h-32 w-full rounded-xl overflow-hidden touch-none ${
            cutMode ? 'cursor-crosshair' : 'cursor-pointer'
          }`}
        >
          <canvas ref={canvasRef} className="w-full h-full block" />

          {/* Dimmed excluded trim areas */}
          <div
            className="absolute top-0 bottom-0 left-0 bg-[#080D18]/65 pointer-events-none"
            style={{ width: `${startPct}%` }}
          />
          <div
            className="absolute top-0 bottom-0 right-0 bg-[#080D18]/65 pointer-events-none"
            style={{ width: `${Math.max(0, 100 - endPct)}%` }}
          />

          {/* Selected Cut Range overlay */}
          {cutRange && (
            <div
              className="absolute top-0 bottom-0 bg-rose-500/20 border-x border-rose-400 pointer-events-none"
              style={{
                left: `${(cutRange.start / safeDuration) * 100}%`,
                width: `${((cutRange.end - cutRange.start) / safeDuration) * 100}%`,
              }}
            />
          )}

          {/* Left Trim Handle */}
          {!cutMode && (
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                setDragging('trimStart');
              }}
              title="Drag to trim start"
              className="absolute top-0 bottom-0 w-7 -ml-3.5 flex items-center justify-center cursor-ew-resize z-20 group"
              style={{ left: `${startPct}%` }}
            >
              <div className="w-[3px] h-full bg-[#D4AF37] rounded-full shadow" />
              <div className="absolute top-1.5 px-1 py-0.5 rounded bg-[#D4AF37] text-[#080D18] text-[9px] font-bold leading-none shadow pointer-events-none">
                S
              </div>
              <div className="absolute w-4 h-9 rounded-md bg-[#D4AF37] group-hover:bg-[#E5C45E] border border-[#080D18] flex items-center justify-center shadow-lg">
                <div className="w-[2px] h-4 bg-[#080D18]/70 rounded-full" />
              </div>
            </div>
          )}

          {/* Right Trim Handle */}
          {!cutMode && (
            <div
              onPointerDown={(e) => {
                e.stopPropagation();
                e.currentTarget.parentElement?.setPointerCapture(e.pointerId);
                setDragging('trimEnd');
              }}
              title="Drag to trim end"
              className="absolute top-0 bottom-0 w-7 -ml-3.5 flex items-center justify-center cursor-ew-resize z-20 group"
              style={{ left: `${endPct}%` }}
            >
              <div className="w-[3px] h-full bg-[#D4AF37] rounded-full shadow" />
              <div className="absolute top-1.5 px-1 py-0.5 rounded bg-[#D4AF37] text-[#080D18] text-[9px] font-bold leading-none shadow pointer-events-none">
                E
              </div>
              <div className="absolute w-4 h-9 rounded-md bg-[#D4AF37] group-hover:bg-[#E5C45E] border border-[#080D18] flex items-center justify-center shadow-lg">
                <div className="w-[2px] h-4 bg-[#080D18]/70 rounded-full" />
              </div>
            </div>
          )}

          {/* Playhead */}
          <div
            className="absolute top-0 bottom-0 w-[2px] -ml-[1px] bg-[#F3F4F6] pointer-events-none z-10"
            style={{ left: `${playPct}%` }}
          >
            <div className="w-2.5 h-2.5 -ml-[4px] rounded-full bg-[#F3F4F6] shadow" />
          </div>
        </div>
      </div>

      {/* Track 2: Backing Nasheed / Ambient Drone Layer */}
      <div className="rounded-xl bg-[#080D18]/75 border border-[#94A3B8]/10 px-3 py-2.5 flex items-center gap-3">
        <div className="w-7 h-7 rounded-lg bg-[#162033] flex items-center justify-center shrink-0">
          {backingName ? (
            <Music2 className="w-3.5 h-3.5 text-[#3BC0BD]" />
          ) : (
            <Layers className="w-3.5 h-3.5 text-[#6B7890]" />
          )}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between text-[11px] mb-1">
            <span className="text-[#CBD5E1] font-medium truncate">
              Track 2 ·{' '}
              {backingName
                ? backingName
                : ambientDroneEnabled
                  ? 'Sanctuary Ambient Drone (Soft Fifth)'
                  : 'No background layer active'}
            </span>
            {(backingName || ambientDroneEnabled) && (
              <span className={backingMuted ? 'text-[#6B7890]' : 'text-[#3BC0BD]'}>
                {backingMuted ? 'Muted' : 'Layered'}
              </span>
            )}
          </div>
          <div className="h-3 w-full rounded bg-[#0F1726] overflow-hidden flex items-center gap-[2px] px-1">
            {backingName && backingPeaks.length > 0 ? (
              backingPeaks.slice(0, 80).map((p, idx) => (
                <div
                  key={idx}
                  className={`flex-1 rounded-full ${
                    backingMuted ? 'bg-[#6B7890]/30' : 'bg-[#3BC0BD]/55'
                  }`}
                  style={{ height: `${Math.max(20, Math.round(p * 100))}%` }}
                />
              ))
            ) : ambientDroneEnabled ? (
              <div className="w-full h-1.5 rounded-full bg-gradient-to-r from-[#2CA6A4]/20 via-[#2CA6A4]/60 to-[#2CA6A4]/20" />
            ) : (
              <div className="w-full h-[1px] bg-[#94A3B8]/15" />
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
