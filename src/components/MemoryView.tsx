import React, { useState } from "react";
import { Database, Download, Plus, Search, Trash2 } from "lucide-react";
import type { MemoryItem } from "../types/jarvis";

interface MemoryViewProps {
  memories: MemoryItem[];
  onAddMemory: (category: string, content: string) => Promise<void>;
  onDeleteMemory: (id: number) => Promise<void>;
}

const CATEGORIES = ["All", "Fact", "Preference", "Task"] as const;

export const MemoryView: React.FC<MemoryViewProps> = ({
  memories,
  onAddMemory,
  onDeleteMemory,
}) => {
  const [filter, setFilter] = useState<(typeof CATEGORIES)[number]>("All");
  const [search, setSearch] = useState("");
  const [newCategory, setNewCategory] = useState<"Fact" | "Preference" | "Task">("Fact");
  const [newContent, setNewContent] = useState("");
  const [saving, setSaving] = useState(false);

  const filtered = memories.filter((item) => {
    const matchCategory = filter === "All" || item.category === filter;
    const q = search.trim().toLowerCase();
    const matchQuery =
      !q ||
      item.content.toLowerCase().includes(q) ||
      item.category.toLowerCase().includes(q) ||
      item.source.toLowerCase().includes(q);
    return matchCategory && matchQuery;
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newContent.trim() || saving) return;
    setSaving(true);
    try {
      await onAddMemory(newCategory, newContent.trim());
      setNewContent("");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      <section className="border border-slate-800 bg-[#0D121C] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-xl font-semibold text-slate-100">
              SQLite Persistent Memory Bank
            </h1>
            <p className="mt-1 text-xs text-slate-400">
              Stored in database/jarvis.db · Automatically injected into every Gemini AI Brain prompt
            </p>
          </div>
          <a
            href="/api/database/download"
            download="jarvis.db"
            className="inline-flex items-center gap-2 border border-slate-700 bg-slate-900 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors hover:border-cyan-500/50 hover:text-cyan-200 whitespace-nowrap shrink-0"
          >
            <Download className="h-3.5 w-3.5" />
            Export jarvis.db
          </a>
        </div>

        {/* Add Memory Form */}
        <form
          onSubmit={handleSubmit}
          className="mt-6 flex flex-col gap-3 border-t border-slate-800 pt-5 sm:flex-row"
        >
          <select
            value={newCategory}
            onChange={(e) => setNewCategory(e.target.value as "Fact" | "Preference" | "Task")}
            aria-label="Memory category"
            className="h-10 border border-slate-700 bg-[#07090E] px-3 text-xs text-slate-200 focus:border-cyan-500 focus:outline-none sm:w-40"
          >
            <option value="Fact">Fact</option>
            <option value="Preference">Preference</option>
            <option value="Task">Task</option>
          </select>
          <input
            type="text"
            value={newContent}
            onChange={(e) => setNewContent(e.target.value)}
            placeholder="Add a persistent fact, preference, or task for JARVIS to recall..."
            className="h-10 flex-1 border border-slate-700 bg-[#07090E] px-3.5 text-sm text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
          />
          <button
            type="submit"
            disabled={!newContent.trim() || saving}
            className="inline-flex h-10 items-center justify-center gap-2 bg-cyan-500 px-4 text-xs font-semibold text-slate-950 transition-colors hover:bg-cyan-400 disabled:opacity-40 whitespace-nowrap shrink-0"
          >
            <Plus className="h-3.5 w-3.5" />
            Save Memory
          </button>
        </form>
      </section>

      {/* Filter & Memory Table */}
      <section className="border border-slate-800 bg-[#0D121C] p-6">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-1 border border-slate-800 bg-[#07090E] p-1">
            {CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setFilter(cat)}
                className={`px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap shrink-0 ${
                  filter === cat
                    ? "bg-cyan-500 text-slate-950"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {cat}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Filter memories..."
              className="h-9 w-full border border-slate-800 bg-[#07090E] pl-9 pr-3 text-xs text-slate-100 placeholder:text-slate-500 focus:border-cyan-500 focus:outline-none"
            />
          </div>
        </div>

        {filtered.length === 0 ? (
          <div className="mt-8 flex flex-col items-center justify-center py-10 text-center">
            <Database className="h-7 w-7 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-300">No matching memory records</p>
            <p className="mt-1 text-xs text-slate-500">
              Add a record above or tell JARVIS &ldquo;Remember my name is ...&rdquo; in chat.
            </p>
          </div>
        ) : (
          <div className="mt-5 overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-slate-400">
                  <th className="py-2.5 pr-4 font-medium">ID</th>
                  <th className="py-2.5 pr-4 font-medium">Category</th>
                  <th className="py-2.5 pr-4 font-medium">Content</th>
                  <th className="py-2.5 pr-4 font-medium">Source</th>
                  <th className="py-2.5 pr-4 font-medium">Created</th>
                  <th className="py-2.5 text-right font-medium">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filtered.map((mem) => (
                  <tr key={mem.id} className="hover:bg-slate-900/40">
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-500">
                      #{mem.id}
                    </td>
                    <td className="py-3 pr-4 font-medium text-cyan-400 whitespace-nowrap">
                      {mem.category}
                    </td>
                    <td className="py-3 pr-4 text-sm text-slate-100">{mem.content}</td>
                    <td className="py-3 pr-4 text-slate-400 whitespace-nowrap">{mem.source}</td>
                    <td className="py-3 pr-4 font-mono tabular-nums text-slate-400 whitespace-nowrap">
                      {new Date(mem.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3 text-right">
                      <button
                        type="button"
                        onClick={() => onDeleteMemory(mem.id)}
                        aria-label={`Delete memory ${mem.id}`}
                        className="inline-flex items-center gap-1 text-xs text-slate-400 transition-colors hover:text-rose-400"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                        Delete
                      </button>
                    </td>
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
