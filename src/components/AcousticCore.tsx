import React from "react";
import type { AssistantState } from "../types/jarvis";

interface AcousticCoreProps {
  state: AssistantState;
  audioLevel: number;
}

export const AcousticCore: React.FC<AcousticCoreProps> = ({ state, audioLevel }) => {
  const scale =
    state === "listening"
      ? 1 + Math.min(0.14, audioLevel * 0.0018)
      : state === "speaking"
      ? 1.07
      : state === "thinking"
      ? 1.03
      : 1;

  const ringStroke =
    state === "listening"
      ? "#F59E0B"
      : state === "speaking"
      ? "#10B981"
      : state === "thinking"
      ? "#06B6D4"
      : "#334155";

  const statusLabel =
    state === "listening"
      ? "Listening"
      : state === "thinking"
      ? "Processing"
      : state === "speaking"
      ? "Speaking"
      : "Standby";

  return (
    <div className="flex items-center gap-4">
      <div className="relative flex h-12 w-12 shrink-0 items-center justify-center">
        <svg
          viewBox="0 0 64 64"
          className="h-12 w-12 transition-transform duration-150"
          style={{ transform: `scale(${scale})` }}
          aria-hidden="true"
        >
          <circle
            cx="32"
            cy="32"
            r="27"
            fill="none"
            stroke="#1E293B"
            strokeWidth="1.5"
          />
          <circle
            cx="32"
            cy="32"
            r="21"
            fill="none"
            stroke={ringStroke}
            strokeWidth="2"
            strokeDasharray="18 8"
            className="transition-colors duration-150"
          />
          <circle
            cx="32"
            cy="32"
            r="12"
            fill="none"
            stroke={state === "idle" ? "#475569" : "#06B6D4"}
            strokeWidth="1.5"
          />
          <circle
            cx="32"
            cy="32"
            r="3.5"
            fill={state === "idle" ? "#64748B" : ringStroke}
          />
        </svg>
      </div>
      <div className="min-w-0">
        <h1 className="font-display text-lg font-semibold tracking-wide text-slate-100">
          Neural Conversation Core
        </h1>
        <div className="flex items-center gap-2 text-xs text-slate-400">
          <span
            className={
              state === "listening"
                ? "text-amber-400"
                : state === "speaking"
                ? "text-emerald-400"
                : state === "thinking"
                ? "text-cyan-400"
                : "text-slate-400"
            }
          >
            ● {statusLabel}
          </span>
          <span aria-hidden="true">·</span>
          <span className="font-mono tabular-nums">Audio {audioLevel}%</span>
        </div>
      </div>
    </div>
  );
};
