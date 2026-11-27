import { useCallback, useEffect, useState } from "react";
import { Download } from "lucide-react";
import { AssistantView } from "./components/AssistantView";
import { BlueprintView, downloadJarvisZip } from "./components/BlueprintView";
import { MemoryView } from "./components/MemoryView";
import { SensorsView } from "./components/SensorsView";
import { useHandGestures } from "./hooks/useHandGestures";
import { useVoiceAndClap } from "./hooks/useVoiceAndClap";
import type {
  ActiveTab,
  AssistantState,
  ChatMessage,
  GestureAction,
  GestureName,
  MemoryItem,
  SensorEvent,
  TriggerType,
} from "./types/jarvis";

const DEFAULT_BINDINGS: Record<GestureName, GestureAction> = {
  "Open Palm": "wake_voice",
  "Closed Fist": "stop_speech",
  "Peace Sign": "system_brief",
  "Swipe Left": "open_memory",
  "Swipe Right": "clear_chat",
};

const NAV_TABS: Array<{ id: ActiveTab; label: string }> = [
  { id: "assistant", label: "Assistant" },
  { id: "sensors", label: "Sensors & Vision" },
  { id: "memory", label: "Memory Bank" },
  { id: "blueprint", label: "Python Blueprint" },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>("assistant");
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [memories, setMemories] = useState<MemoryItem[]>([]);
  const [sensorEvents, setSensorEvents] = useState<SensorEvent[]>([]);
  const [loadingReply, setLoadingReply] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [gestureBindings, setGestureBindings] =
    useState<Record<GestureName, GestureAction>>(DEFAULT_BINDINGS);

  const showNotice = useCallback((msg: string) => {
    setNotice(msg);
    window.setTimeout(() => {
      setNotice((prev) => (prev === msg ? null : prev));
    }, 3200);
  }, []);

  const fetchInitialData = useCallback(async () => {
    try {
      const [convRes, memRes, evRes] = await Promise.all([
        fetch("/api/conversations"),
        fetch("/api/memories"),
        fetch("/api/events"),
      ]);
      if (convRes.ok) {
        const d = (await convRes.json()) as { conversations: ChatMessage[] };
        setMessages(d.conversations ?? []);
      }
      if (memRes.ok) {
        const d = (await memRes.json()) as { memories: MemoryItem[] };
        setMemories(d.memories ?? []);
      }
      if (evRes.ok) {
        const d = (await evRes.json()) as { events: SensorEvent[] };
        setSensorEvents(d.events ?? []);
      }
    } catch {
      // Initial load error handled gracefully in UI
    }
  }, []);

  useEffect(() => {
    fetchInitialData();
  }, [fetchInitialData]);

  const logSensorEvent = useCallback(async (eventType: string, detail: string) => {
    try {
      const res = await fetch("/api/events", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ eventType, detail }),
      });
      if (res.ok) {
        const data = (await res.json()) as { event: SensorEvent };
        if (data.event) {
          setSensorEvents((prev) => [data.event, ...prev].slice(0, 40));
        }
      }
    } catch {
      // Non-blocking sensor log
    }
  }, []);

  const speakRef = { current: (_text: string) => {} };

  const handleSendMessage = useCallback(
    async (text: string, trigger: TriggerType = "text") => {
      const trimmed = text.trim();
      if (!trimmed) return;
      setChatError(null);
      setLoadingReply(true);

      const optimisticUser: ChatMessage = {
        id: Date.now(),
        role: "user",
        content: trimmed,
        trigger_type: trigger,
        created_at: new Date().toISOString(),
      };
      setMessages((prev) => [...prev, optimisticUser]);

      try {
        const res = await fetch("/api/chat", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ message: trimmed, triggerType: trigger }),
        });
        const data = (await res.json()) as {
          reply?: string;
          messages?: ChatMessage[];
          savedMemory?: MemoryItem | null;
          error?: string;
        };

        if (!res.ok || !data.reply) {
          throw new Error(data.error || "Failed to generate assistant response.");
        }

        if (data.messages && data.messages.length > 0) {
          setMessages((prev) => {
            const withoutOptimistic = prev.filter((m) => m.id !== optimisticUser.id);
            return [...withoutOptimistic, ...data.messages!];
          });
        }

        if (data.savedMemory) {
          setMemories((prev) => [data.savedMemory!, ...prev]);
          showNotice(`Saved to SQLite Memory: "${data.savedMemory.content}"`);
        }

        speakRef.current(data.reply);
      } catch (err) {
        setChatError(err instanceof Error ? err.message : "Failed to reach AI Brain.");
      } finally {
        setLoadingReply(false);
      }
    },
    [showNotice]
  );

  const handleClearChat = useCallback(async () => {
    await fetch("/api/conversations", { method: "DELETE" });
    setMessages([]);
    setChatError(null);
  }, []);

  const voice = useVoiceAndClap({
    onTranscript: (text, trigger) => {
      handleSendMessage(text, trigger);
    },
    onWakeSignal: (trigger) => {
      showNotice(
        trigger === "double_clap"
          ? "Double-clap detected — JARVIS awake."
          : 'Wake word "Jarvis" detected.'
      );
    },
    onSensorLog: logSensorEvent,
  });

  speakRef.current = voice.speak;

  const handleGestureAction = useCallback(
    (gesture: GestureName) => {
      const action = gestureBindings[gesture];
      showNotice(`Gesture "${gesture}" triggered action.`);

      if (action === "wake_voice") {
        voice.startSingleCommandListen("gesture");
      } else if (action === "stop_speech") {
        voice.stopSpeaking();
      } else if (action === "system_brief") {
        handleSendMessage("Provide a brief status overview of my tasks and stored memories.", "gesture");
      } else if (action === "open_memory") {
        setActiveTab("memory");
      } else if (action === "clear_chat") {
        handleClearChat();
      }
    },
    [gestureBindings, handleClearChat, handleSendMessage, showNotice, voice]
  );

  const handGestures = useHandGestures({
    onGestureDetected: handleGestureAction,
    onSensorLog: logSensorEvent,
  });

  const handleAddMemory = async (category: string, content: string) => {
    const res = await fetch("/api/memories", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ category, content, source: "manual" }),
    });
    if (res.ok) {
      const data = (await res.json()) as { memory: MemoryItem };
      if (data.memory) {
        setMemories((prev) => [data.memory, ...prev]);
      }
    }
  };

  const handleDeleteMemory = async (id: number) => {
    const res = await fetch(`/api/memories/${id}`, { method: "DELETE" });
    if (res.ok) {
      setMemories((prev) => prev.filter((m) => m.id !== id));
    }
  };

  const assistantState: AssistantState = loadingReply
    ? "thinking"
    : voice.isListeningCommand
    ? "listening"
    : voice.isSpeaking
    ? "speaking"
    : "idle";

  return (
    <div className="min-h-screen bg-[#07090E] text-slate-100">
      {/* Keep hidden video element mounted so webcam stream persists across tabs */}
      <video ref={handGestures.videoRef} playsInline muted className="hidden" />

      {/* Top Bar Contract: 3 zones separated by gap-8 */}
      <header className="border-b border-slate-800 bg-[#0A0E17]">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-8 px-6 py-3.5">
          {/* Zone 1: Single text element wordmark */}
          <button
            type="button"
            onClick={() => setActiveTab("assistant")}
            className="font-display text-lg font-bold tracking-wider text-slate-100 whitespace-nowrap shrink-0"
          >
            J.A.R.V.I.S. Studio
          </button>

          {/* Zone 2: Clean single-line navigation links */}
          <nav className="flex items-center gap-6 overflow-x-auto" aria-label="Primary">
            {NAV_TABS.map((tab) => {
              const active = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id)}
                  className={`border-b-2 py-1 text-sm font-medium transition-colors whitespace-nowrap shrink-0 ${
                    active
                      ? "border-cyan-400 text-slate-100"
                      : "border-transparent text-slate-400 hover:text-slate-200"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </nav>

          {/* Zone 3: 1 primary action */}
          <div className="shrink-0">
            <button
              type="button"
              onClick={() => downloadJarvisZip()}
              className="inline-flex items-center gap-2 bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download JARVIS_AI.zip
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1440px] px-6 py-6">
        {notice && (
          <div
            role="status"
            className="mb-4 border border-cyan-500/40 bg-cyan-500/10 px-4 py-2 text-xs text-cyan-200"
          >
            {notice}
          </div>
        )}

        {activeTab === "assistant" && (
          <AssistantView
            messages={messages}
            loadingReply={loadingReply}
            chatError={chatError}
            assistantState={assistantState}
            onSendMessage={handleSendMessage}
            onClearChat={handleClearChat}
            micActive={voice.micActive}
            micError={voice.micError}
            wakeWordEnabled={voice.wakeWordEnabled}
            setWakeWordEnabled={voice.setWakeWordEnabled}
            doubleClapEnabled={voice.doubleClapEnabled}
            setDoubleClapEnabled={voice.setDoubleClapEnabled}
            voiceOutputEnabled={voice.voiceOutputEnabled}
            setVoiceOutputEnabled={voice.setVoiceOutputEnabled}
            isListeningCommand={voice.isListeningCommand}
            isSpeaking={voice.isSpeaking}
            audioLevel={voice.audioLevel}
            liveTranscript={voice.liveTranscript}
            speechSupported={voice.speechSupported}
            onStartMic={voice.startAcousticMonitor}
            onStopMic={voice.stopAcousticMonitor}
            onPushToTalk={() => voice.startSingleCommandListen("voice")}
            onSimulateDoubleClap={() => voice.triggerDoubleClapWake(true)}
            onStopSpeaking={voice.stopSpeaking}
            onReplaySpeech={voice.speak}
            cameraActive={handGestures.cameraActive}
            cameraError={handGestures.cameraError}
            detectedGesture={handGestures.detectedGesture}
            canvasRef={handGestures.canvasRef}
            onStartCamera={handGestures.startCamera}
            onStopCamera={handGestures.stopCamera}
            onManualGesture={handGestures.triggerManualGesture}
            memoryCount={memories.length}
          />
        )}

        {activeTab === "sensors" && (
          <SensorsView
            micActive={voice.micActive}
            onStartMic={voice.startAcousticMonitor}
            onStopMic={voice.stopAcousticMonitor}
            waveformRef={voice.waveformRef}
            audioLevel={voice.audioLevel}
            peakLevel={voice.peakLevel}
            clapCount={voice.clapCount}
            clapThreshold={voice.clapThreshold}
            setClapThreshold={voice.setClapThreshold}
            clapWindowMs={voice.clapWindowMs}
            setClapWindowMs={voice.setClapWindowMs}
            onSimulateDoubleClap={() => voice.triggerDoubleClapWake(true)}
            availableVoices={voice.availableVoices}
            selectedVoiceURI={voice.selectedVoiceURI}
            setSelectedVoiceURI={voice.setSelectedVoiceURI}
            speechRate={voice.speechRate}
            setSpeechRate={voice.setSpeechRate}
            onTestVoice={() =>
              voice.speak("J.A.R.V.I.S. acoustic and vision calibration test complete.")
            }
            cameraActive={handGestures.cameraActive}
            onStartCamera={handGestures.startCamera}
            onStopCamera={handGestures.stopCamera}
            canvasRef={handGestures.canvasRef}
            detectedGesture={handGestures.detectedGesture}
            visionMetrics={handGestures.metrics}
            gestureBindings={gestureBindings}
            onUpdateBinding={(gesture, action) =>
              setGestureBindings((prev) => ({ ...prev, [gesture]: action }))
            }
            onManualGesture={handGestures.triggerManualGesture}
            sensorEvents={sensorEvents}
          />
        )}

        {activeTab === "memory" && (
          <MemoryView
            memories={memories}
            onAddMemory={handleAddMemory}
            onDeleteMemory={handleDeleteMemory}
          />
        )}

        {activeTab === "blueprint" && <BlueprintView />}
      </main>
    </div>
  );
}
