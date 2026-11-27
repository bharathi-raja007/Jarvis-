import React, { useEffect, useRef } from "react";
import { Camera, CameraOff, Mic, MicOff, Volume2 } from "lucide-react";
import type { GestureAction, GestureName, SensorEvent } from "../types/jarvis";
import type { VisionMetrics } from "../hooks/useHandGestures";

interface SensorsViewProps {
  micActive: boolean;
  onStartMic: () => void;
  onStopMic: () => void;
  waveformRef: React.RefObject<Float32Array<ArrayBuffer>>;
  audioLevel: number;
  peakLevel: number;
  clapCount: number;
  clapThreshold: number;
  setClapThreshold: (v: number) => void;
  clapWindowMs: number;
  setClapWindowMs: (v: number) => void;
  onSimulateDoubleClap: () => void;
  availableVoices: SpeechSynthesisVoice[];
  selectedVoiceURI: string;
  setSelectedVoiceURI: (uri: string) => void;
  speechRate: number;
  setSpeechRate: (r: number) => void;
  onTestVoice: () => void;
  // Vision
  cameraActive: boolean;
  onStartCamera: () => void;
  onStopCamera: () => void;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  detectedGesture: GestureName | "None";
  visionMetrics: VisionMetrics;
  gestureBindings: Record<GestureName, GestureAction>;
  onUpdateBinding: (gesture: GestureName, action: GestureAction) => void;
  onManualGesture: (gesture: GestureName) => void;
  sensorEvents: SensorEvent[];
}

const ACTION_OPTIONS: Array<{ value: GestureAction; label: string }> = [
  { value: "wake_voice", label: "Start Voice Input" },
  { value: "stop_speech", label: "Mute Voice Output" },
  { value: "system_brief", label: "Request System Brief" },
  { value: "open_memory", label: "Open Memory Bank" },
  { value: "clear_chat", label: "Clear Chat Log" },
];

const ALL_GESTURES: GestureName[] = [
  "Open Palm",
  "Closed Fist",
  "Peace Sign",
  "Swipe Left",
  "Swipe Right",
];

export const SensorsView: React.FC<SensorsViewProps> = ({
  micActive,
  onStartMic,
  onStopMic,
  waveformRef,
  audioLevel,
  peakLevel,
  clapCount,
  clapThreshold,
  setClapThreshold,
  clapWindowMs,
  setClapWindowMs,
  onSimulateDoubleClap,
  availableVoices,
  selectedVoiceURI,
  setSelectedVoiceURI,
  speechRate,
  setSpeechRate,
  onTestVoice,
  cameraActive,
  onStartCamera,
  onStopCamera,
  canvasRef,
  detectedGesture,
  visionMetrics,
  gestureBindings,
  onUpdateBinding,
  onManualGesture,
  sensorEvents,
}) => {
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    let rafId = 0;
    const draw = () => {
      const canvas = scopeCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext("2d");
        if (ctx) {
          const w = canvas.width;
          const h = canvas.height;
          ctx.fillStyle = "#07090E";
          ctx.fillRect(0, 0, w, h);

          // Grid lines
          ctx.strokeStyle = "#1E293B";
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(0, h / 2);
          ctx.lineTo(w, h / 2);
          ctx.stroke();

          // Threshold lines (+/-)
          const threshYTop = h / 2 - clapThreshold * (h / 2);
          const threshYBot = h / 2 + clapThreshold * (h / 2);
          ctx.strokeStyle = "rgba(245, 158, 11, 0.55)";
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(0, threshYTop);
          ctx.lineTo(w, threshYTop);
          ctx.moveTo(0, threshYBot);
          ctx.lineTo(w, threshYBot);
          ctx.stroke();
          ctx.setLineDash([]);

          // Live waveform
          const samples = waveformRef.current;
          ctx.strokeStyle = micActive ? "#06B6D4" : "#475569";
          ctx.lineWidth = 1.75;
          ctx.beginPath();
          for (let i = 0; i < samples.length; i++) {
            const x = (i / (samples.length - 1)) * w;
            const y = h / 2 + samples[i] * (h / 2);
            if (i === 0) ctx.moveTo(x, y);
            else ctx.lineTo(x, y);
          }
          ctx.stroke();
        }
      }
      rafId = requestAnimationFrame(draw);
    };
    rafId = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(rafId);
  }, [clapThreshold, micActive, waveformRef]);

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Acoustic Oscilloscope & Clap Calibration */}
        <section className="border border-slate-800 bg-[#0D121C] p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                01. Acoustic Wake &amp; Double-Clap Oscilloscope
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Calibrates peak amplitude spikes (wake_word.py live web analog)
              </p>
            </div>
            <button
              type="button"
              onClick={micActive ? onStopMic : onStartMic}
              className={`inline-flex items-center gap-2 border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                micActive
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-300"
                  : "border-cyan-500/40 bg-cyan-500/10 text-cyan-300"
              }`}
            >
              {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {micActive ? "Stop Microphone" : "Enable Microphone"}
            </button>
          </div>

          <div className="mt-4 border border-slate-800 bg-[#07090E]">
            <canvas ref={scopeCanvasRef} width={560} height={150} className="h-36 w-full" />
          </div>

          <div className="mt-4 grid grid-cols-3 gap-4 border-t border-slate-800 pt-4">
            <div>
              <span className="text-xs text-slate-400">RMS Level</span>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-slate-100">
                {audioLevel}%
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-400">Instant Peak</span>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-cyan-400">
                {peakLevel.toFixed(3)}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-400">Double Claps</span>
              <p className="mt-1 font-mono text-xl font-semibold tabular-nums text-emerald-400">
                {clapCount}
              </p>
            </div>
          </div>

          <div className="mt-5 space-y-4 border-t border-slate-800 pt-4">
            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="clap-thresh" className="text-slate-300">
                  Clap Spike Threshold
                </label>
                <span className="font-mono tabular-nums text-amber-400">
                  {clapThreshold.toFixed(2)}
                </span>
              </div>
              <input
                id="clap-thresh"
                type="range"
                min={0.12}
                max={0.85}
                step={0.02}
                value={clapThreshold}
                onChange={(e) => setClapThreshold(Number(e.target.value))}
                className="mt-1.5 w-full accent-amber-500"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs">
                <label htmlFor="clap-window" className="text-slate-300">
                  Double-Clap Interval Window
                </label>
                <span className="font-mono tabular-nums text-cyan-400">{clapWindowMs} ms</span>
              </div>
              <input
                id="clap-window"
                type="range"
                min={350}
                max={1200}
                step={50}
                value={clapWindowMs}
                onChange={(e) => setClapWindowMs(Number(e.target.value))}
                className="mt-1.5 w-full accent-cyan-500"
              />
            </div>
          </div>

          {/* Voice Synthesizer Tuning */}
          <div className="mt-5 space-y-3 border-t border-slate-800 pt-4">
            <h3 className="font-display text-sm font-semibold text-slate-200">
              Speech Output Tuning
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="voice-select" className="block text-xs text-slate-400">
                  Voice Persona
                </label>
                <select
                  id="voice-select"
                  value={selectedVoiceURI}
                  onChange={(e) => setSelectedVoiceURI(e.target.value)}
                  className="mt-1 h-9 w-full border border-slate-700 bg-[#07090E] px-2.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                >
                  {availableVoices.length === 0 ? (
                    <option value="">Default System Voice</option>
                  ) : (
                    availableVoices.map((v) => (
                      <option key={v.voiceURI} value={v.voiceURI}>
                        {v.name} ({v.lang})
                      </option>
                    ))
                  )}
                </select>
              </div>
              <div>
                <div className="flex justify-between text-xs text-slate-400">
                  <label htmlFor="speech-rate">Speech Rate</label>
                  <span className="font-mono tabular-nums text-slate-200">{speechRate.toFixed(2)}x</span>
                </div>
                <input
                  id="speech-rate"
                  type="range"
                  min={0.75}
                  max={1.4}
                  step={0.05}
                  value={speechRate}
                  onChange={(e) => setSpeechRate(Number(e.target.value))}
                  className="mt-2.5 w-full accent-cyan-500"
                />
              </div>
            </div>
            <div className="flex gap-2 pt-1">
              <button
                type="button"
                onClick={onTestVoice}
                className="inline-flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-cyan-500/50 whitespace-nowrap shrink-0"
              >
                <Volume2 className="h-3.5 w-3.5" />
                Test Voice Output
              </button>
              <button
                type="button"
                onClick={onSimulateDoubleClap}
                className="border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 hover:border-amber-500/50 whitespace-nowrap shrink-0"
              >
                Simulate Double Clap
              </button>
            </div>
          </div>
        </section>

        {/* Hand Vision & Gesture Bindings */}
        <section className="border border-slate-800 bg-[#0D121C] p-6 lg:col-span-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-semibold text-slate-100">
                02. Hand Gesture Vision &amp; Action Map
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Active Gesture: <span className="font-mono text-cyan-400">{detectedGesture}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={cameraActive ? onStopCamera : onStartCamera}
              className={`inline-flex items-center gap-2 border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                cameraActive
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-300"
                  : "border-cyan-500/40 bg-cyan-500/10 text-cyan-300"
              }`}
            >
              {cameraActive ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
              {cameraActive ? "Stop Camera" : "Enable Camera"}
            </button>
          </div>

          <div className="relative mt-4 aspect-video w-full overflow-hidden border border-slate-800 bg-[#07090E]">
            <canvas
              ref={canvasRef}
              className={`h-full w-full object-cover ${cameraActive ? "block" : "hidden"}`}
            />
            {!cameraActive && (
              <div className="flex h-full items-center justify-center px-6 text-center text-xs text-slate-400">
                Enable webcam to inspect live bounding box, chrominance contour, and centroid telemetry.
              </div>
            )}
          </div>

          <div className="mt-4 grid grid-cols-4 gap-3 border-t border-slate-800 pt-4">
            <div>
              <span className="text-xs text-slate-400">Pixels</span>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {visionMetrics.activePixels}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-400">Fill Ratio</span>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {visionMetrics.fillRatio.toFixed(2)}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-400">Aspect</span>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-slate-100">
                {visionMetrics.aspectRatio.toFixed(2)}
              </p>
            </div>
            <div>
              <span className="text-xs text-slate-400">Centroid</span>
              <p className="mt-0.5 font-mono text-sm font-semibold tabular-nums text-cyan-400">
                {visionMetrics.centroidX.toFixed(2)}, {visionMetrics.centroidY.toFixed(2)}
              </p>
            </div>
          </div>

          <div className="mt-5 border-t border-slate-800 pt-4">
            <h3 className="font-display text-sm font-semibold text-slate-200">
              Gesture Command Bindings
            </h3>
            <div className="mt-3 divide-y divide-slate-800/80 border border-slate-800 bg-[#07090E]">
              {ALL_GESTURES.map((gesture) => (
                <div
                  key={gesture}
                  className="flex flex-wrap items-center justify-between gap-3 px-3.5 py-2.5"
                >
                  <button
                    type="button"
                    onClick={() => onManualGesture(gesture)}
                    className="text-xs font-medium text-slate-200 hover:text-cyan-300 whitespace-nowrap"
                  >
                    {gesture}
                  </button>
                  <select
                    value={gestureBindings[gesture]}
                    onChange={(e) => onUpdateBinding(gesture, e.target.value as GestureAction)}
                    aria-label={`Action for ${gesture}`}
                    className="h-8 border border-slate-700 bg-[#0D121C] px-2.5 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none"
                  >
                    {ACTION_OPTIONS.map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>

      {/* Persisted Sensor Event Log */}
      <section className="border border-slate-800 bg-[#0D121C] p-6">
        <h2 className="font-display text-base font-semibold text-slate-100">
          03. Hardware &amp; Trigger Event History
        </h2>
        {sensorEvents.length === 0 ? (
          <p className="mt-3 text-xs text-slate-400">
            No sensor triggers recorded yet. Start the microphone, test double-clap, or trigger a hand gesture.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2 pr-4 font-medium">Timestamp</th>
                  <th className="py-2 pr-4 font-medium">Sensor</th>
                  <th className="py-2 font-medium">Detail</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {sensorEvents.slice(0, 12).map((ev) => (
                  <tr key={ev.id} className="hover:bg-slate-900/50">
                    <td className="py-2.5 pr-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {new Date(ev.created_at).toLocaleTimeString()}
                    </td>
                    <td className="py-2.5 pr-4 font-medium text-cyan-400 whitespace-nowrap">
                      {ev.event_type}
                    </td>
                    <td className="py-2.5 text-slate-200">{ev.detail}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
};
