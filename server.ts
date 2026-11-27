import "dotenv/config";
import express from "express";
import fs from "fs";
import path from "path";
import initSqlJs, { type Database } from "sql.js";
import { GoogleGenAI, Type } from "@google/genai";
import { createServer as createViteServer } from "vite";

const PORT = Number(process.env.PORT || 3000);
const DB_DIR = path.resolve(process.cwd(), "database");
const DB_PATH = path.join(DB_DIR, "jarvis.db");

interface MemoryRow {
  id: number;
  category: string;
  content: string;
  source: string;
  created_at: string;
}

interface ConversationRow {
  id: number;
  role: string;
  content: string;
  trigger_type: string;
  created_at: string;
}

interface SensorEventRow {
  id: number;
  event_type: string;
  detail: string;
  created_at: string;
}

let db: Database;

async function initDatabase(): Promise<Database> {
  if (!fs.existsSync(DB_DIR)) {
    fs.mkdirSync(DB_DIR, { recursive: true });
  }

  const SQL = await initSqlJs();
  let instance: Database;

  if (fs.existsSync(DB_PATH)) {
    const fileBuffer = fs.readFileSync(DB_PATH);
    instance = new SQL.Database(fileBuffer);
  } else {
    instance = new SQL.Database();
  }

  instance.run(`
    CREATE TABLE IF NOT EXISTS memories (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      category TEXT NOT NULL,
      content TEXT NOT NULL,
      source TEXT NOT NULL DEFAULT 'manual',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS conversations (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      role TEXT NOT NULL,
      content TEXT NOT NULL,
      trigger_type TEXT NOT NULL DEFAULT 'text',
      created_at TEXT NOT NULL
    );
    CREATE TABLE IF NOT EXISTS sensor_events (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      event_type TEXT NOT NULL,
      detail TEXT NOT NULL,
      created_at TEXT NOT NULL
    );
  `);

  const countRes = instance.exec("SELECT COUNT(*) as count FROM memories");
  const memoryCount = Number(countRes[0]?.values[0]?.[0] ?? 0);
  if (memoryCount === 0) {
    const now = new Date().toISOString();
    instance.run(
      "INSERT INTO memories (category, content, source, created_at) VALUES (?, ?, ?, ?)",
      ["Preference", "Respond concisely with technical clarity and support English or Tanglish queries.", "system", now]
    );
    instance.run(
      "INSERT INTO memories (category, content, source, created_at) VALUES (?, ?, ?, ?)",
      ["Fact", "Local Python blueprint uses Flask, OpenCV, MediaPipe, SpeechRecognition, pyttsx3, and SQLite.", "system", now]
    );
  }

  persistDatabase(instance);
  return instance;
}

function persistDatabase(instance: Database = db): void {
  const data = instance.export();
  fs.writeFileSync(DB_PATH, Buffer.from(data));
}

function queryAll<T>(sql: string, params: Array<string | number> = []): T[] {
  const stmt = db.prepare(sql);
  stmt.bind(params);
  const rows: T[] = [];
  while (stmt.step()) {
    rows.push(stmt.getAsObject() as T);
  }
  stmt.free();
  return rows;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in the server environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });
}

async function extractMemoryIfRequested(
  ai: GoogleGenAI,
  userMessage: string
): Promise<{ shouldStore: boolean; category: string; content: string } | null> {
  const lowered = userMessage.toLowerCase();
  const explicitCue =
    lowered.includes("remember") ||
    lowered.includes("my name is") ||
    lowered.includes("i am ") ||
    lowered.includes("i prefer") ||
    lowered.includes("save this") ||
    lowered.includes("note that") ||
    lowered.includes("nyabagam");

  if (!explicitCue) {
    return null;
  }

  try {
    const res = await ai.models.generateContent({
      model: "gemini-4-hydrogen",
      contents: `Analyze this user utterance and decide if it contains a personal fact, preference, or task that an AI assistant should store in long-term SQLite memory.\n\nUtterance: "${userMessage}"`,
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            shouldStore: {
              type: Type.BOOLEAN,
              description: "True if the user explicitly stated a fact, name, preference, or task to remember.",
            },
            category: {
              type: Type.STRING,
              description: "One of: Fact, Preference, Task",
            },
            content: {
              type: Type.STRING,
              description: "Clean single-sentence memory summary.",
            },
          },
          required: ["shouldStore", "category", "content"],
        },
      },
    });
    const parsed = JSON.parse((res.text ?? "{}").trim()) as {
      shouldStore?: boolean;
      category?: string;
      content?: string;
    };
    if (parsed.shouldStore && parsed.content) {
      const validCat = ["Fact", "Preference", "Task"].includes(parsed.category ?? "")
        ? (parsed.category as string)
        : "Fact";
      return {
        shouldStore: true,
        category: validCat,
        content: parsed.content.trim(),
      };
    }
  } catch {
    // Non-fatal memory extraction failure; primary chat continues.
  }
  return null;
}

async function startServer(): Promise<void> {
  db = await initDatabase();

  const app = express();
  app.use(express.json({ limit: "2mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true, databasePath: "database/jarvis.db" });
  });

  app.get("/api/conversations", (_req, res) => {
    const rows = queryAll<ConversationRow>(
      "SELECT id, role, content, trigger_type, created_at FROM conversations ORDER BY id ASC LIMIT 200"
    );
    res.json({ conversations: rows });
  });

  app.delete("/api/conversations", (_req, res) => {
    db.run("DELETE FROM conversations");
    persistDatabase();
    res.json({ cleared: true });
  });

  app.get("/api/memories", (req, res) => {
    const category = typeof req.query.category === "string" ? req.query.category : "";
    const q = typeof req.query.q === "string" ? req.query.q.trim().toLowerCase() : "";
    let rows = queryAll<MemoryRow>(
      "SELECT id, category, content, source, created_at FROM memories ORDER BY id DESC"
    );
    if (category && category !== "All") {
      rows = rows.filter((r) => r.category === category);
    }
    if (q) {
      rows = rows.filter(
        (r) => r.content.toLowerCase().includes(q) || r.category.toLowerCase().includes(q)
      );
    }
    res.json({ memories: rows });
  });

  app.post("/api/memories", (req, res) => {
    const { category, content, source } = req.body as {
      category?: string;
      content?: string;
      source?: string;
    };
    if (!content || !content.trim()) {
      res.status(400).json({ error: "Memory content is required." });
      return;
    }
    const cleanCat = ["Fact", "Preference", "Task"].includes(category ?? "")
      ? (category as string)
      : "Fact";
    const now = new Date().toISOString();
    db.run(
      "INSERT INTO memories (category, content, source, created_at) VALUES (?, ?, ?, ?)",
      [cleanCat, content.trim(), source?.trim() || "manual", now]
    );
    persistDatabase();
    const inserted = queryAll<MemoryRow>(
      "SELECT id, category, content, source, created_at FROM memories ORDER BY id DESC LIMIT 1"
    );
    res.status(201).json({ memory: inserted[0] });
  });

  app.delete("/api/memories/:id", (req, res) => {
    const id = Number(req.params.id);
    if (!Number.isInteger(id) || id <= 0) {
      res.status(400).json({ error: "Invalid memory ID." });
      return;
    }
    db.run("DELETE FROM memories WHERE id = ?", [id]);
    persistDatabase();
    res.json({ deletedId: id });
  });

  app.get("/api/events", (_req, res) => {
    const rows = queryAll<SensorEventRow>(
      "SELECT id, event_type, detail, created_at FROM sensor_events ORDER BY id DESC LIMIT 40"
    );
    res.json({ events: rows });
  });

  app.post("/api/events", (req, res) => {
    const { eventType, detail } = req.body as { eventType?: string; detail?: string };
    if (!eventType || !detail) {
      res.status(400).json({ error: "eventType and detail are required." });
      return;
    }
    const now = new Date().toISOString();
    db.run("INSERT INTO sensor_events (event_type, detail, created_at) VALUES (?, ?, ?)", [
      eventType.trim(),
      detail.trim(),
      now,
    ]);
    persistDatabase();
    const inserted = queryAll<SensorEventRow>(
      "SELECT id, event_type, detail, created_at FROM sensor_events ORDER BY id DESC LIMIT 1"
    );
    res.status(201).json({ event: inserted[0] });
  });

  app.get("/api/database/download", (_req, res) => {
    persistDatabase();
    res.download(DB_PATH, "jarvis.db");
  });

  app.post("/api/chat", async (req, res) => {
    const { message, triggerType } = req.body as {
      message?: string;
      triggerType?: string;
    };
    const trimmed = typeof message === "string" ? message.trim() : "";
    if (!trimmed) {
      res.status(400).json({ error: "Message cannot be empty." });
      return;
    }

    let ai: GoogleGenAI;
    try {
      ai = getGeminiClient();
    } catch (err) {
      res.status(500).json({
        error: err instanceof Error ? err.message : "Failed to initialize AI client.",
      });
      return;
    }

    try {
      const memories = queryAll<MemoryRow>(
        "SELECT id, category, content, source, created_at FROM memories ORDER BY id DESC LIMIT 25"
      );
      const history = queryAll<ConversationRow>(
        "SELECT id, role, content, trigger_type, created_at FROM conversations ORDER BY id DESC LIMIT 12"
      ).reverse();

      const memoryBlock =
        memories.length > 0
          ? memories.map((m) => `- [${m.category}] ${m.content}`).join("\n")
          : "No stored memories yet.";

      const conversationBlock =
        history.length > 0
          ? history
              .map((h) => `${h.role === "user" ? "User" : "JARVIS"}: ${h.content}`)
              .join("\n")
          : "No prior messages in this session.";

      const systemInstruction = [
        "You are J.A.R.V.I.S., an intelligent, composed, practical AI assistant integrated into a voice, double-clap, hand-gesture, and SQLite-memory workbench.",
        "Keep spoken-friendly responses crisp, clear, and well-structured (2 to 4 concise sentences for general queries, or structured steps/code when technical help is requested).",
        "If the user writes in Tanglish or Tamil, respond helpfully in natural clear English or matching Tanglish as appropriate.",
        "Never fabricate sensor readings or pretend to run external OS commands unless reporting what the workbench UI provides.",
        "",
        "Stored SQLite Long-Term Memories:",
        memoryBlock,
      ].join("\n");

      const promptWithContext = [
        `Trigger source: ${triggerType || "text"}`,
        "",
        "Recent conversation:",
        conversationBlock,
        "",
        `User: ${trimmed}`,
      ].join("\n");

      const aiResponse = await ai.models.generateContent({
        model: "gemini-4-hydrogen",
        contents: promptWithContext,
        config: {
          systemInstruction,
        },
      });

      const replyText = (aiResponse.text ?? "").trim();
      if (!replyText) {
        res.status(502).json({ error: "AI model returned an empty response." });
        return;
      }

      const nowUser = new Date().toISOString();
      db.run(
        "INSERT INTO conversations (role, content, trigger_type, created_at) VALUES (?, ?, ?, ?)",
        ["user", trimmed, triggerType || "text", nowUser]
      );

      const nowAssistant = new Date().toISOString();
      db.run(
        "INSERT INTO conversations (role, content, trigger_type, created_at) VALUES (?, ?, ?, ?)",
        ["assistant", replyText, triggerType || "text", nowAssistant]
      );

      const extracted = await extractMemoryIfRequested(ai, trimmed);
      let savedMemory: MemoryRow | null = null;
      if (extracted) {
        db.run(
          "INSERT INTO memories (category, content, source, created_at) VALUES (?, ?, ?, ?)",
          [extracted.category, extracted.content, "auto-extracted", new Date().toISOString()]
        );
        const latestMem = queryAll<MemoryRow>(
          "SELECT id, category, content, source, created_at FROM memories ORDER BY id DESC LIMIT 1"
        );
        savedMemory = latestMem[0] ?? null;
      }

      persistDatabase();

      const latestMessages = queryAll<ConversationRow>(
        "SELECT id, role, content, trigger_type, created_at FROM conversations ORDER BY id DESC LIMIT 2"
      ).reverse();

      res.json({
        reply: replyText,
        messages: latestMessages,
        savedMemory,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Upstream AI request failed.";
      res.status(500).json({ error: msg });
    }
  });

  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), "dist");
    app.use(express.static(distDir));
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distDir, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`J.A.R.V.I.S. Studio server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
