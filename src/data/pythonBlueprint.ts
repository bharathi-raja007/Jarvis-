import type { BlueprintFile } from "../types/jarvis";

export const PYTHON_BLUEPRINT_FILES: BlueprintFile[] = [
  {
    path: "JARVIS_AI/app.py",
    name: "app.py",
    folder: "JARVIS_AI",
    language: "python",
    summary: "Flask web server, REST API routes, and background wake-word/clap trigger bridge.",
    content: `import os
from flask import Flask, render_template, request, jsonify
from dotenv import load_dotenv

from ai_brain import generate_jarvis_reply
from memory import init_db, save_message, get_recent_messages, get_memories, add_memory, delete_memory
from voice import speak_async

load_dotenv()

app = Flask(__name__)
init_db()


@app.route("/")
def index():
    return render_template("index.html")


@app.route("/api/chat", methods=["POST"])
def chat():
    data = request.get_json(silent=True) or {}
    user_message = (data.get("message") or "").strip()
    trigger = data.get("trigger", "text")
    speak_reply = bool(data.get("speak", True))

    if not user_message:
        return jsonify({"error": "Message is required."}), 400

    save_message("user", user_message, trigger)
    memories = get_memories(limit=20)
    history = get_recent_messages(limit=10)

    try:
        reply = generate_jarvis_reply(user_message, memories=memories, history=history)
    except Exception as exc:
        return jsonify({"error": str(exc)}), 500

    save_message("assistant", reply, trigger)

    if speak_reply:
        speak_async(reply)

    return jsonify({"reply": reply})


@app.route("/api/memories", methods=["GET"])
def list_memories():
    return jsonify({"memories": get_memories(limit=100)})


@app.route("/api/memories", methods=["POST"])
def create_memory():
    data = request.get_json(silent=True) or {}
    category = data.get("category", "Fact")
    content = (data.get("content") or "").strip()
    if not content:
        return jsonify({"error": "Memory content is required."}), 400
    record = add_memory(category, content, source="manual")
    return jsonify({"memory": record}), 201


@app.route("/api/memories/<int:memory_id>", methods=["DELETE"])
def remove_memory(memory_id: int):
    delete_memory(memory_id)
    return jsonify({"deleted": memory_id})


if __name__ == "__main__":
    port = int(os.getenv("PORT", "5000"))
    app.run(host="0.0.0.0", port=port, debug=True)
`,
  },
  {
    path: "JARVIS_AI/ai_brain.py",
    name: "ai_brain.py",
    folder: "JARVIS_AI",
    language: "python",
    summary: "Connects to the OpenAI API with SQLite memory context and conversation history.",
    content: `import os
from typing import List, Dict
from openai import OpenAI

client = OpenAI(api_key=os.getenv("OPENAI_API_KEY"))


def generate_jarvis_reply(
    prompt: str,
    memories: List[Dict] | None = None,
    history: List[Dict] | None = None,
) -> str:
    if not os.getenv("OPENAI_API_KEY"):
        raise RuntimeError("OPENAI_API_KEY is missing in your .env file.")

    memory_lines = [
        f"- [{m['category']}] {m['content']}"
        for m in (memories or [])
    ]
    memory_context = "\\n".join(memory_lines) if memory_lines else "No stored memories yet."

    system_prompt = (
        "You are J.A.R.V.I.S., a calm, concise, intelligent desktop assistant. "
        "Keep answers clear and voice-friendly (2-4 sentences unless detailed code is requested).\\n\\n"
        f"Long-term user memories:\\n{memory_context}"
    )

    messages = [{"role": "system", "content": system_prompt}]
    for item in (history or [])[-8:]:
        role = "assistant" if item["role"] == "assistant" else "user"
        messages.append({"role": role, "content": item["content"]})

    messages.append({"role": "user", "content": prompt})

    response = client.chat.completions.create(
        model=os.getenv("OPENAI_MODEL", "gpt-4o-mini"),
        messages=messages,
        temperature=0.6,
    )
    return (response.choices[0].message.content or "").strip()
`,
  },
  {
    path: "JARVIS_AI/voice.py",
    name: "voice.py",
    folder: "JARVIS_AI",
    language: "python",
    summary: "Microphone speech recognition (SpeechRecognition) and offline voice synthesis (pyttsx3).",
    content: `import threading
import speech_recognition as sr
import pyttsx3

_tts_lock = threading.Lock()
_engine = pyttsx3.init()
_engine.setProperty("rate", 175)


def speak(text: str) -> None:
    if not text:
        return
    with _tts_lock:
        _engine.say(text)
        _engine.runAndWait()


def speak_async(text: str) -> None:
    threading.Thread(target=speak, args=(text,), daemon=True).start()


def listen_command(timeout: int = 5, phrase_time_limit: int = 8) -> str | None:
    recognizer = sr.Recognizer()
    with sr.Microphone() as source:
        recognizer.adjust_for_ambient_noise(source, duration=0.4)
        try:
            audio = recognizer.listen(source, timeout=timeout, phrase_time_limit=phrase_time_limit)
            return recognizer.recognize_google(audio)
        except (sr.WaitTimeoutError, sr.UnknownValueError):
            return None
        except sr.RequestError as exc:
            print(f"Speech recognition service error: {exc}")
            return None
`,
  },
  {
    path: "JARVIS_AI/wake_word.py",
    name: "wake_word.py",
    folder: "JARVIS_AI",
    language: "python",
    summary: "Dual activation listener supporting 'Jarvis' wake-word and double-clap acoustic peak detection.",
    content: `import time
import threading
import numpy as np
import pyaudio
import speech_recognition as sr


class WakeDetector:
    def __init__(
        self,
        wake_word: str = "jarvis",
        clap_threshold: float = 0.35,
        clap_window_sec: float = 0.75,
        on_wake=None,
    ):
        self.wake_word = wake_word.lower()
        self.clap_threshold = clap_threshold
        self.clap_window_sec = clap_window_sec
        self.on_wake = on_wake
        self._running = False

    def start(self) -> None:
        self._running = True
        threading.Thread(target=self._listen_double_clap, daemon=True).start()
        threading.Thread(target=self._listen_wake_word, daemon=True).start()

    def stop(self) -> None:
        self._running = False

    def _trigger(self, source: str) -> None:
        if callable(self.on_wake):
            self.on_wake(source)

    def _listen_double_clap(self) -> None:
        pa = pyaudio.PyAudio()
        stream = pa.open(
            format=pyaudio.paInt16,
            channels=1,
            rate=16000,
            input=True,
            frames_per_buffer=1024,
        )
        last_clap_time = 0.0
        cooldown_until = 0.0

        try:
            while self._running:
                raw = stream.read(1024, exception_on_overflow=False)
                samples = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
                peak = float(np.max(np.abs(samples)))
                now = time.time()

                if now < cooldown_until:
                    continue

                if peak >= self.clap_threshold:
                    delta = now - last_clap_time
                    if 0.14 <= delta <= self.clap_window_sec:
                        last_clap_time = 0.0
                        cooldown_until = now + 1.5
                        self._trigger("double_clap")
                    elif delta > self.clap_window_sec:
                        last_clap_time = now
        finally:
            stream.stop_stream()
            stream.close()
            pa.terminate()

    def _listen_wake_word(self) -> None:
        recognizer = sr.Recognizer()
        mic = sr.Microphone()
        with mic as source:
            recognizer.adjust_for_ambient_noise(source, duration=0.5)

        while self._running:
            try:
                with mic as source:
                    audio = recognizer.listen(source, timeout=3, phrase_time_limit=4)
                transcript = recognizer.recognize_google(audio).lower()
                if self.wake_word in transcript:
                    self._trigger("wake_word")
            except Exception:
                continue
`,
  },
  {
    path: "JARVIS_AI/gestures.py",
    name: "gestures.py",
    folder: "JARVIS_AI",
    language: "python",
    summary: "Real-time OpenCV + MediaPipe hand landmark tracker recognizing Palm, Fist, Peace, and Point.",
    content: `import cv2
import mediapipe as mp


class HandGestureDetector:
    def __init__(self, detection_confidence: float = 0.7):
        self.mp_hands = mp.solutions.hands
        self.hands = self.mp_hands.Hands(
            max_num_hands=1,
            min_detection_confidence=detection_confidence,
            min_tracking_confidence=0.6,
        )
        self.drawer = mp.solutions.drawing_utils

    def classify_fingers(self, landmarks) -> str:
        tips = [4, 8, 12, 16, 20]
        extended = []

        # Thumb comparison (x-axis)
        extended.append(landmarks[tips[0]].x < landmarks[tips[0] - 1].x)
        # Other four fingers (y-axis)
        for tip_id in tips[1:]:
            extended.append(landmarks[tip_id].y < landmarks[tip_id - 2].y)

        count = sum(extended)
        if count >= 4:
            return "Open Palm"
        if count == 0:
            return "Closed Fist"
        if extended[1] and extended[2] and not extended[3] and not extended[4]:
            return "Peace Sign"
        if extended[1] and not extended[2]:
            return "Point Up"
        return f"Fingers: {count}"

    def run_webcam(self, on_gesture=None) -> None:
        cap = cv2.VideoCapture(0)
        last_gesture = None

        try:
            while cap.isOpened():
                ok, frame = cap.read()
                if not ok:
                    break

                frame = cv2.flip(frame, 1)
                rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
                result = self.hands.process(rgb)

                if result.multi_hand_landmarks:
                    for hand_lms in result.multi_hand_landmarks:
                        self.drawer.draw_landmarks(
                            frame, hand_lms, self.mp_hands.HAND_CONNECTIONS
                        )
                        gesture = self.classify_fingers(hand_lms.landmark)
                        cv2.putText(
                            frame,
                            gesture,
                            (20, 40),
                            cv2.FONT_HERSHEY_SIMPLEX,
                            1.0,
                            (6, 182, 212),
                            2,
                        )
                        if gesture != last_gesture and callable(on_gesture):
                            last_gesture = gesture
                            on_gesture(gesture)

                cv2.imshow("JARVIS Hand Vision", frame)
                if cv2.waitKey(1) & 0xFF == 27:
                    break
        finally:
            cap.release()
            cv2.destroyAllWindows()
`,
  },
  {
    path: "JARVIS_AI/memory.py",
    name: "memory.py",
    folder: "JARVIS_AI",
    language: "python",
    summary: "SQLite database initialization and CRUD functions for database/jarvis.db.",
    content: `import os
import sqlite3
from datetime import datetime, timezone
from typing import List, Dict

DB_PATH = os.path.join(os.path.dirname(__file__), "database", "jarvis.db")


def _connect() -> sqlite3.Connection:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db() -> None:
    with _connect() as conn:
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS memories (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                category TEXT NOT NULL,
                content TEXT NOT NULL,
                source TEXT NOT NULL DEFAULT 'manual',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS conversations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                role TEXT NOT NULL,
                content TEXT NOT NULL,
                trigger_type TEXT NOT NULL DEFAULT 'text',
                created_at TEXT NOT NULL
            )
            """
        )
        conn.commit()


def save_message(role: str, content: str, trigger_type: str = "text") -> None:
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        conn.execute(
            "INSERT INTO conversations (role, content, trigger_type, created_at) VALUES (?, ?, ?, ?)",
            (role, content, trigger_type, now),
        )
        conn.commit()


def get_recent_messages(limit: int = 20) -> List[Dict]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, role, content, trigger_type, created_at FROM conversations ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [dict(row) for row in reversed(rows)]


def add_memory(category: str, content: str, source: str = "manual") -> Dict:
    now = datetime.now(timezone.utc).isoformat()
    with _connect() as conn:
        cur = conn.execute(
            "INSERT INTO memories (category, content, source, created_at) VALUES (?, ?, ?, ?)",
            (category, content, source, now),
        )
        conn.commit()
        row = conn.execute(
            "SELECT id, category, content, source, created_at FROM memories WHERE id = ?",
            (cur.lastrowid,),
        ).fetchone()
    return dict(row)


def get_memories(limit: int = 50) -> List[Dict]:
    with _connect() as conn:
        rows = conn.execute(
            "SELECT id, category, content, source, created_at FROM memories ORDER BY id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    return [dict(row) for row in rows]


def delete_memory(memory_id: int) -> None:
    with _connect() as conn:
        conn.execute("DELETE FROM memories WHERE id = ?", (memory_id,))
        conn.commit()
`,
  },
  {
    path: "JARVIS_AI/requirements.txt",
    name: "requirements.txt",
    folder: "JARVIS_AI",
    language: "text",
    summary: "Python package dependencies for Flask, AI Brain, Voice, Wake Word, and Hand Vision.",
    content: `flask>=3.0.0
python-dotenv>=1.0.1
openai>=1.50.0
SpeechRecognition>=3.10.4
pyttsx3>=2.91
pyaudio>=0.2.14
numpy>=1.26.4
opencv-python>=4.10.0
mediapipe>=0.10.14
`,
  },
  {
    path: "JARVIS_AI/.env.example",
    name: ".env.example",
    folder: "JARVIS_AI",
    language: "text",
    summary: "Environment variable template. Copy to .env and configure your local keys.",
    content: `# Copy this file to .env before running python app.py
OPENAI_API_KEY=your_api_key_here
OPENAI_MODEL=gpt-4o-mini
PORT=5000
`,
  },
  {
    path: "JARVIS_AI/templates/index.html",
    name: "index.html",
    folder: "JARVIS_AI/templates",
    language: "html",
    summary: "Flask frontend template with JARVIS command console and Web Speech API fallback.",
    content: `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>JARVIS AI Assistant</title>
  <link rel="stylesheet" href="{{ url_for('static', filename='style.css') }}" />
</head>
<body>
  <main class="shell">
    <header class="topbar">
      <h1>J.A.R.V.I.S.</h1>
      <span id="status-label" class="status">Standby</span>
    </header>
    <section id="chat-log" class="chat-log"></section>
    <form id="chat-form" class="composer">
      <button type="button" id="mic-btn">Voice</button>
      <input id="prompt-input" type="text" placeholder="Ask JARVIS anything..." autocomplete="off" />
      <button type="submit">Send</button>
    </form>
  </main>
  <script src="{{ url_for('static', filename='script.js') }}"></script>
</body>
</html>
`,
  },
  {
    path: "JARVIS_AI/static/style.css",
    name: "style.css",
    folder: "JARVIS_AI/static",
    language: "css",
    summary: "Clean dark precision styling for the standalone Flask template.",
    content: `:root {
  color-scheme: dark;
  --bg: #07090e;
  --panel: #111827;
  --border: #1e293b;
  --accent: #06b6d4;
  --text: #f1f5f9;
}

body {
  margin: 0;
  font-family: system-ui, -apple-system, sans-serif;
  background: var(--bg);
  color: var(--text);
}

.shell {
  max-width: 860px;
  margin: 0 auto;
  min-height: 100vh;
  display: flex;
  flex-direction: column;
  padding: 20px;
  box-sizing: border-box;
}

.topbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-bottom: 1px solid var(--border);
  padding-bottom: 12px;
}

.chat-log {
  flex: 1;
  overflow-y: auto;
  padding: 16px 0;
  display: flex;
  flex-direction: column;
  gap: 12px;
}

.msg {
  background: var(--panel);
  border: 1px solid var(--border);
  border-radius: 8px;
  padding: 12px 14px;
}

.composer {
  display: flex;
  gap: 8px;
  border-top: 1px solid var(--border);
  padding-top: 12px;
}

.composer input {
  flex: 1;
  background: var(--panel);
  color: var(--text);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 10px 12px;
}

.composer button {
  background: var(--accent);
  color: #07090e;
  font-weight: 600;
  border: none;
  border-radius: 6px;
  padding: 10px 16px;
  cursor: pointer;
}
`,
  },
  {
    path: "JARVIS_AI/static/script.js",
    name: "script.js",
    folder: "JARVIS_AI/static",
    language: "javascript",
    summary: "Browser speech input/output and fetch client talking to Flask /api/chat.",
    content: `const form = document.getElementById("chat-form");
const input = document.getElementById("prompt-input");
const chatLog = document.getElementById("chat-log");
const micBtn = document.getElementById("mic-btn");
const statusLabel = document.getElementById("status-label");

function appendMessage(role, text) {
  const item = document.createElement("div");
  item.className = "msg";
  item.textContent = (role === "user" ? "You: " : "JARVIS: ") + text;
  chatLog.appendChild(item);
  chatLog.scrollTop = chatLog.scrollHeight;
}

function speakText(text) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.rate = 1.0;
  window.speechSynthesis.speak(utterance);
}

async function sendPrompt(message, trigger = "text") {
  appendMessage("user", message);
  statusLabel.textContent = "Thinking";

  const res = await fetch("/api/chat", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ message, trigger, speak: false }),
  });
  const data = await res.json();
  if (data.reply) {
    appendMessage("assistant", data.reply);
    speakText(data.reply);
  } else if (data.error) {
    appendMessage("assistant", "Error: " + data.error);
  }
  statusLabel.textContent = "Standby";
}

form.addEventListener("submit", (e) => {
  e.preventDefault();
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  sendPrompt(text, "text");
});

const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
if (SpeechRecognition) {
  const recognition = new SpeechRecognition();
  recognition.lang = "en-US";
  micBtn.addEventListener("click", () => {
    statusLabel.textContent = "Listening";
    recognition.start();
  });
  recognition.onresult = (event) => {
    const transcript = event.results[0][0].transcript;
    sendPrompt(transcript, "voice");
  };
}
`,
  },
];
