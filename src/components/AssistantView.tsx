import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  CameraOff,
  Hand,
  Mic,
  MicOff,
  RotateCcw,
  Send,
  Square,
  Volume2,
  VolumeX,
} from "lucide-react";
import type { AssistantState, ChatMessage, GestureName, TriggerType } from "../types/jarvis";
import { AcousticCore } from "./AcousticCore";

interface AssistantViewProps {
  messages: ChatMessage[];
  loadingReply: boolean;
  chatError: string | null;
  assistantState: AssistantState;
  onSendMessage: (text: string, trigger?: TriggerType) => Promise<void>;
  onClearChat: () => Promise<void>;
  // Voice & clap controls
  micActive: boolean;
  micError: string | null;
  wakeWordEnabled: boolean;
  setWakeWordEnabled: (v: boolean) => void;
  doubleClapEnabled: boolean;
  setDoubleClapEnabled: (v: boolean) => void;
  voiceOutputEnabled: boolean;
  setVoiceOutputEnabled: (v: boolean) => void;
  isListeningCommand: boolean;
  isSpeaking: boolean;
  audioLevel: number;
  liveTranscript: string;
  speechSupported: boolean;
  onStartMic: () => void;
  onStopMic: () => void;
  onPushToTalk: () => void;
  onSimulateDoubleClap: () => void;
  onStopSpeaking: () => void;
  onReplaySpeech: (text: string) => void;
  // Hand gesture controls
  cameraActive: boolean;
  cameraError: string | null;
  detectedGesture: GestureName | "None";
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  onStartCamera: () => void;
  onStopCamera: () => void;
  onManualGesture: (g: GestureName) => void;
  memoryCount: number;
}

const QUICK_PROMPTS = [
  "Give me a concise morning briefing.",
  "Remember my preferred editor is VS Code.",
  "Explain how double-clap wake detection works.",
  "Summarize the Python JARVIS_AI architecture.",
];

const GESTURE_TEST_LIST: GestureName[] = ["Open Palm", "Closed Fist", "Peace Sign", "Swipe Left"];

export const AssistantView: React.FC<AssistantViewProps> = ({
  messages,
  loadingReply,
  chatError,
  assistantState,
  onSendMessage,
  onClearChat,
  micActive,
  micError,
  wakeWordEnabled,
  setWakeWordEnabled,
  doubleClapEnabled,
  setDoubleClapEnabled,
  voiceOutputEnabled,
  setVoiceOutputEnabled,
  isListeningCommand,
  isSpeaking,
  audioLevel,
  liveTranscript,
  speechSupported,
  onStartMic,
  onStopMic,
  onPushToTalk,
  onSimulateDoubleClap,
  onStopSpeaking,
  onReplaySpeech,
  cameraActive,
  cameraError,
  detectedGesture,
  canvasRef,
  onStartCamera,
  onStopCamera,
  onManualGesture,
  memoryCount,
}) => {
  const [input, setInput] = useState("");
  const scrollRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loadingReply]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = input.trim();
    if (!trimmed || loadingReply) return;
    setInput("");
    await onSendMessage(trimmed, "text");
  };

  const formatTime = (iso: string) => {
    try {
      return new Date(iso).toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
      });
    } catch {
      return iso;
    }
  };

  return (
    <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
      {/* Left Control & Sensor Column */}
      <aside className="flex flex-col border border-slate-800 bg-[#0D121C] lg:col-span-4">
        {/* Section 1: Acoustic Wake & Voice */}
        <div className="p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                01. Voice &amp; Wake Control
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                {micActive ? "Microphone stream active" : "Microphone idle"}
              </p>
            </div>
            <button
              type="button"
              onClick={micActive ? onStopMic : onStartMic}
              className={`inline-flex items-center gap-2 border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                micActive
                  ? "border-amber-500/40 bg-amber-500/10 text-amber-300 hover:bg-amber-500/20"
                  : "border-cyan-500/40 bg-cyan-500/10 text-cyan-300 hover:bg-cyan-500/20"
              }`}
            >
              {micActive ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
              {micActive ? "Stop Monitor" : "Start Monitor"}
            </button>
          </div>

          {/* Live Acoustic Meter */}
          <div className="mt-4">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Input Level</span>
              <span className="font-mono tabular-nums text-slate-200">{audioLevel}%</span>
            </div>
            <div className="mt-1.5 h-1.5 w-full overflow-hidden bg-slate-800">
              <div
                className="h-full bg-cyan-500 transition-transform duration-75 origin-left"
                style={{ transform: `scaleX(${Math.max(0.02, audioLevel / 100)})` }}
              />
            </div>
          </div>

          {micError && (
            <p className="mt-3 text-xs text-rose-400" role="alert">
              {micError}
            </p>
          )}

          {/* Sensor Toggles */}
          <div className="mt-4 divide-y divide-slate-800/80 border-t border-slate-800">
            <label className="flex cursor-pointer items-center justify-between py-2.5 text-xs">
              <span className="text-slate-300">
                Wake Word (&ldquo;Jarvis&rdquo;)
                {!speechSupported && (
                  <span className="ml-1.5 text-slate-500">· Unsupported</span>
                )}
              </span>
              <input
                type="checkbox"
                checked={wakeWordEnabled}
                disabled={!speechSupported}
                onChange={(e) => setWakeWordEnabled(e.target.checked)}
                className="h-4 w-4 accent-cyan-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between py-2.5 text-xs">
              <span className="text-slate-300">Double-Clap Trigger</span>
              <input
                type="checkbox"
                checked={doubleClapEnabled}
                onChange={(e) => setDoubleClapEnabled(e.target.checked)}
                className="h-4 w-4 accent-cyan-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between py-2.5 text-xs">
              <span className="text-slate-300">Voice Output (SpeechSynthesis)</span>
              <input
                type="checkbox"
                checked={voiceOutputEnabled}
                onChange={(e) => setVoiceOutputEnabled(e.target.checked)}
                className="h-4 w-4 accent-cyan-500"
              />
            </label>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={onPushToTalk}
              disabled={!speechSupported}
              className="flex-1 border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-200 disabled:opacity-40 whitespace-nowrap shrink-0"
            >
              {isListeningCommand ? "Listening..." : "Speak Command"}
            </button>
            <button
              type="button"
              onClick={onSimulateDoubleClap}
              className="border border-slate-700 bg-slate-900 px-3 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-200 whitespace-nowrap shrink-0"
            >
              Test Double Clap
            </button>
            {isSpeaking && (
              <button
                type="button"
                onClick={onStopSpeaking}
                className="inline-flex items-center gap-1.5 border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs font-medium text-rose-300 hover:bg-rose-500/20 whitespace-nowrap shrink-0"
              >
                <Square className="h-3 w-3" />
                Mute
              </button>
            )}
          </div>

          {liveTranscript && (
            <div className="mt-3 border-t border-slate-800 pt-2.5 text-xs text-amber-300">
              <span className="font-mono text-slate-400">Transcript: </span>
              {liveTranscript}
            </div>
          )}
        </div>

        {/* Section 2: Hand Vision */}
        <div className="border-t border-slate-800 p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-100">
                02. Hand Gesture Vision
              </h2>
              <p className="mt-0.5 text-xs text-slate-400">
                Detected: <span className="font-mono text-cyan-400">{detectedGesture}</span>
              </p>
            </div>
            <button
              type="button"
              onClick={cameraActive ? onStopCamera : onStartCamera}
              className={`inline-flex items-center gap-2 border px-3 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                cameraActive
                  ? "border-rose-500/40 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
                  : "border-slate-700 bg-slate-900 text-slate-200 hover:border-cyan-500/50"
              }`}
            >
              {cameraActive ? <CameraOff className="h-3.5 w-3.5" /> : <Camera className="h-3.5 w-3.5" />}
              {cameraActive ? "Stop Camera" : "Start Camera"}
            </button>
          </div>

          <div className="relative mt-3 aspect-video w-full overflow-hidden border border-slate-800 bg-[#07090E]">
            <canvas
              ref={canvasRef}
              className={`h-full w-full object-cover ${cameraActive ? "block" : "hidden"}`}
            />
            {!cameraActive && (
              <div className="flex h-full flex-col items-center justify-center px-4 text-center">
                <Hand className="h-6 w-6 text-slate-600" />
                <p className="mt-2 text-xs text-slate-400">
                  Start webcam for live hand tracking, or trigger gestures below.
                </p>
              </div>
            )}
          </div>

          {cameraError && (
            <p className="mt-2 text-xs text-rose-400" role="alert">
              {cameraError}
            </p>
          )}

          <div className="mt-3 grid grid-cols-2 gap-2">
            {GESTURE_TEST_LIST.map((g) => (
              <button
                key={g}
                type="button"
                onClick={() => onManualGesture(g)}
                className="border border-slate-800 bg-slate-900/70 px-2.5 py-1.5 text-left text-xs text-slate-300 transition-colors hover:border-cyan-500/40 hover:text-cyan-200 whitespace-nowrap truncate"
              >
                {g}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Main Conversation Stage */}
      <section className="flex h-[680px] flex-col border border-slate-800 bg-[#0D121C] lg:col-span-8">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-6 py-4">
          <AcousticCore state={assistantState} audioLevel={audioLevel} />
          <div className="flex items-center gap-4">
            <span className="text-xs text-slate-400">
              Memories Loaded: <span className="font-mono tabular-nums text-slate-200">{memoryCount}</span>
            </span>
            <button
              type="button"
              onClick={onClearChat}
              className="inline-flex items-center gap-1.5 border border-slate-700 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap shrink-0"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              Clear Log
            </button>
          </div>
        </div>

        {/* Message Timeline */}
        <div ref={scrollRef} className="flex-1 space-y-5 overflow-y-auto px-6 py-5">
          {messages.length === 0 ? (
            <div className="flex h-full flex-col justify-center">
              <div className="max-w-xl">
                <h2 className="font-display text-xl font-semibold text-slate-100">
                  Ready for voice, double-clap, gesture, or text commands.
                </h2>
                <p className="mt-2 text-sm leading-relaxed text-slate-400">
                  Conversations and long-term facts persist directly into SQLite (database/jarvis.db).
                  Try speaking with the wake word &ldquo;Jarvis&rdquo;, clapping twice, or selecting a quick prompt.
                </p>
                <div className="mt-5 grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {QUICK_PROMPTS.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => onSendMessage(prompt, "text")}
                      className="border border-slate-800 bg-[#07090E] px-3.5 py-2.5 text-left text-xs text-slate-300 transition-colors hover:border-cyan-500/50 hover:text-cyan-200"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            messages.map((msg) => (
              <article
                key={msg.id}
                className={`border-b border-slate-800/70 pb-4 last:border-b-0 ${
                  msg.role === "assistant" ? "" : ""
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-xs text-slate-400">
                  <div className="flex items-center gap-2">
                    <span
                      className={`font-medium ${
                        msg.role === "assistant" ? "text-cyan-400" : "text-slate-200"
                      }`}
                    >
                      {msg.role === "assistant" ? "J.A.R.V.I.S." : "Operator"}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="capitalize">{msg.trigger_type.replace("_", " ")}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">{formatTime(msg.created_at)}</span>
                  </div>
                  {msg.role === "assistant" && (
                    <button
                      type="button"
                      onClick={() => onReplaySpeech(msg.content)}
                      aria-label="Speak response"
                      className="inline-flex items-center gap-1 text-xs text-slate-400 transition-colors hover:text-cyan-300 whitespace-nowrap shrink-0"
                    >
                      {voiceOutputEnabled ? (
                        <Volume2 className="h-3.5 w-3.5" />
                      ) : (
                        <VolumeX className="h-3.5 w-3.5" />
                      )}
                      Speak
                    </button>
                  )}
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-slate-100">
                  {msg.content}
                </p>
              </article>
            ))
          )}

          {loadingReply && (
            <div className="text-xs text-cyan-400">
              Generating response from Gemini AI Brain...
            </div>
          )}

          {chatError && (
            <div className="border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-xs text-rose-300" role="alert">
              {chatError}
            </div>
          )}
        </div>

        {/* Composer */}
        <form
          onSubmit={handleSubmit}
          className="flex items-center gap-3 border-t border-slate-800 bg-[#0A0E17] px-5 py-4"
        >
          <button
            type="button"
            onClick={onPushToTalk}
            disabled={!speechSupported}
            aria-label="Voice input"
            className={`inline-flex h-10 w-10 shrink-0 items-center justify-center border transition-colors ${
              isListeningCommand
                ? "border-amber-500 bg-amber-500/15 text-amber-300"
                : "border-slate-700 bg-slate-900 text-slate-300 hover:border-cyan-500/50 hover:text-cyan-300 disabled:opacity-40"
            }`}
          >
            <Mic className="h-4 w-4" />
          </button>
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Enter a command or say 'Jarvis'..."
            className="h-10 flex-1 border border-slate-800 bg-[#07090E] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!input.trim() || loadingReply}
            className="inline-flex h-10 items-center gap-2 bg-cyan-500 px-4 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Send className="h-3.5 w-3.5" />
            Send
          </button>
        </form>
      </section>
    </div>
  );
};
