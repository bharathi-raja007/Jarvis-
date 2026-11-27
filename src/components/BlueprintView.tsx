import React, { useState } from "react";
import { Check, Copy, Download, FileCode2, Folder } from "lucide-react";
import JSZip from "jszip";
import { PYTHON_BLUEPRINT_FILES } from "../data/pythonBlueprint";

const STACK_MATRIX = [
  { requirement: "Programming", tech: "Python 3.10+" },
  { requirement: "AI Brain", tech: "OpenAI API (ai_brain.py)" },
  { requirement: "Backend", tech: "Flask (app.py)" },
  { requirement: "Frontend", tech: "HTML, CSS, JavaScript" },
  { requirement: "Voice Recognition", tech: "SpeechRecognition + Web Speech API" },
  { requirement: "Voice Output", tech: "pyttsx3 + Browser SpeechSynthesis" },
  { requirement: "Hand Detection", tech: "OpenCV + MediaPipe" },
  { requirement: "Database", tech: "SQLite (database/jarvis.db)" },
  { requirement: "Code Editor", tech: "VS Code" },
];

export async function downloadJarvisZip(): Promise<void> {
  const zip = new JSZip();
  for (const file of PYTHON_BLUEPRINT_FILES) {
    zip.file(file.path, file.content);
  }
  zip.folder("JARVIS_AI/database");
  const blob = await zip.generateAsync({ type: "blob" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = "JARVIS_AI.zip";
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

export const BlueprintView: React.FC = () => {
  const [selectedPath, setSelectedPath] = useState(PYTHON_BLUEPRINT_FILES[0].path);
  const [copied, setCopied] = useState(false);

  const activeFile =
    PYTHON_BLUEPRINT_FILES.find((f) => f.path === selectedPath) ?? PYTHON_BLUEPRINT_FILES[0];

  const handleCopy = async () => {
    await navigator.clipboard.writeText(activeFile.content);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1800);
  };

  return (
    <div className="space-y-6">
      {/* Architecture Header & Setup Steps */}
      <section className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="border border-slate-800 bg-[#0D121C] p-6 lg:col-span-7">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="font-display text-xl font-semibold text-slate-100">
                JARVIS_AI Python &amp; VS Code Blueprint
              </h1>
              <p className="mt-1 text-xs text-slate-400">
                Complete modular Flask + OpenCV + MediaPipe + SpeechRecognition + SQLite project
              </p>
            </div>
            <button
              type="button"
              onClick={() => downloadJarvisZip()}
              className="inline-flex items-center gap-2 bg-cyan-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 whitespace-nowrap shrink-0"
            >
              <Download className="h-3.5 w-3.5" />
              Download JARVIS_AI.zip
            </button>
          </div>

          <div className="mt-5 grid grid-cols-1 gap-4 border-t border-slate-800 pt-5 sm:grid-cols-3">
            <div>
              <p className="font-mono text-xs text-cyan-400">01. Environment</p>
              <p className="mt-1 text-xs leading-relaxed text-slate-300">
                Install Python 3.10+ and VS Code. Open the extracted JARVIS_AI folder and create a virtual environment.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-cyan-400">02. Dependencies</p>
              <p className="mt-1 font-mono text-xs leading-relaxed text-slate-300">
                pip install -r requirements.txt
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Copy .env.example to .env and add your key.
              </p>
            </div>
            <div>
              <p className="font-mono text-xs text-cyan-400">03. Launch</p>
              <p className="mt-1 font-mono text-xs leading-relaxed text-slate-300">
                python app.py
              </p>
              <p className="mt-1 text-xs text-slate-400">
                Initializes database/jarvis.db automatically.
              </p>
            </div>
          </div>
        </div>

        {/* Technology Stack Matrix */}
        <div className="border border-slate-800 bg-[#0D121C] p-6 lg:col-span-5">
          <h2 className="font-display text-sm font-semibold text-slate-100">
            Technology Stack Matrix
          </h2>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <tbody className="divide-y divide-slate-800/80">
                {STACK_MATRIX.map((row) => (
                  <tr key={row.requirement}>
                    <td className="py-1.5 pr-3 text-slate-400">{row.requirement}</td>
                    <td className="py-1.5 font-mono text-slate-200">{row.tech}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>

      {/* File Tree + Code Viewer */}
      <section className="grid grid-cols-1 border border-slate-800 bg-[#0D121C] lg:grid-cols-12">
        <aside className="border-b border-slate-800 p-4 lg:col-span-3 lg:border-b-0 lg:border-r">
          <h2 className="font-display text-xs font-semibold uppercase tracking-wider text-slate-400">
            Project Directory
          </h2>
          <div className="mt-3 space-y-1">
            <div className="flex items-center gap-2 px-2 py-1 text-xs font-mono text-slate-300">
              <Folder className="h-3.5 w-3.5 text-cyan-400" />
              JARVIS_AI/
            </div>
            {PYTHON_BLUEPRINT_FILES.map((file) => {
              const isSelected = file.path === activeFile.path;
              const relative = file.path.replace("JARVIS_AI/", "");
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`flex w-full items-center gap-2 px-3 py-1.5 text-left font-mono text-xs transition-colors ${
                    isSelected
                      ? "bg-cyan-500/15 text-cyan-300"
                      : "text-slate-400 hover:bg-slate-900 hover:text-slate-200"
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{relative}</span>
                </button>
              );
            })}
            <div className="flex items-center gap-2 px-3 py-1.5 font-mono text-xs text-slate-500">
              <Folder className="h-3.5 w-3.5 shrink-0" />
              database/jarvis.db
            </div>
          </div>
        </aside>

        <div className="flex flex-col lg:col-span-9">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3">
            <div className="min-w-0">
              <p className="font-mono text-xs font-semibold text-slate-100">{activeFile.path}</p>
              <p className="mt-0.5 text-xs text-slate-400">{activeFile.summary}</p>
            </div>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 border border-slate-700 bg-slate-900 px-3 py-1.5 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? "Copied" : "Copy File"}
            </button>
          </div>

          <div className="max-h-[540px] overflow-auto bg-[#07090E] p-4 font-mono text-xs leading-relaxed text-slate-200">
            <table className="w-full border-collapse">
              <tbody>
                {activeFile.content.split("\n").map((line, index) => (
                  <tr key={index}>
                    <td className="select-none pr-4 text-right tabular-nums text-slate-600 align-top">
                      {index + 1}
                    </td>
                    <td className="whitespace-pre text-slate-200">{line || " "}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </section>
    </div>
  );
};
