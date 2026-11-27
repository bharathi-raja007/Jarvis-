export type ActiveTab = "assistant" | "sensors" | "memory" | "blueprint";

export type AssistantState = "idle" | "listening" | "thinking" | "speaking";

export type TriggerType = "text" | "voice" | "wake_word" | "double_clap" | "gesture";

export type GestureName = "Open Palm" | "Closed Fist" | "Peace Sign" | "Swipe Left" | "Swipe Right";

export type GestureAction =
  | "wake_voice"
  | "stop_speech"
  | "system_brief"
  | "clear_chat"
  | "open_memory";

export interface ChatMessage {
  id: number;
  role: "user" | "assistant";
  content: string;
  trigger_type: string;
  created_at: string;
}

export interface MemoryItem {
  id: number;
  category: "Fact" | "Preference" | "Task" | string;
  content: string;
  source: string;
  created_at: string;
}

export interface SensorEvent {
  id: number;
  event_type: string;
  detail: string;
  created_at: string;
}

export interface BlueprintFile {
  path: string;
  name: string;
  folder: string;
  language: string;
  summary: string;
  content: string;
}
