import { FormEvent, KeyboardEvent, useEffect, useRef, useState } from 'react';
import { TerminalLineTone, TerminalOutputLine } from '../terminal/commands';

export interface TerminalEntry {
  id: string;
  kind: 'command' | 'output' | 'banner';
  text: string;
  tone: TerminalLineTone;
}

interface TerminalPaneProps {
  entries: TerminalEntry[];
  input: string;
  onInputChange: (val: string) => void;
  onSubmitCommand: (cmd: string) => void;
  onTabComplete: () => string[];
  onHistoryPrev: () => void;
  onHistoryNext: () => void;
  unlockedCommands: string[];
  lockedQuickCommands: Record<string, number>;
  terminalLagMs: number;
  onKeySound: () => void;
}

function toneClass(tone: TerminalLineTone): string {
  switch (tone) {
    case 'green':
      return 'text-[#00ff41]';
    case 'cyan':
      return 'text-[#00e5ff]';
    case 'amber':
      return 'text-[#ffb000]';
    case 'red':
      return 'text-[#ff0033]';
    case 'dim':
      return 'text-[#00ff41]/55';
    default:
      return 'text-[#00ff41]/90';
  }
}

const QUICK_BUTTONS = [
  { label: 'status', fill: 'status', submit: true },
  { label: 'logs', fill: 'logs ', submit: false },
  { label: 'ue list', fill: 'ue list', submit: true },
  { label: 'config', fill: 'config show ', submit: false },
  { label: 'restart', fill: 'restart ', submit: false },
  { label: 'sub list', fill: 'subscriber list', submit: true },
  { label: 'xapp', fill: 'xapp list', submit: true },
  { label: 'ric', fill: 'ric control ', submit: false },
  { label: 'forensics', fill: 'forensics ', submit: false },
  { label: 'integrity', fill: 'integrity repair', submit: true },
  { label: 'backdoor', fill: 'backdoor scan', submit: true },
  { label: 'logrestore', fill: 'logrestore all', submit: true },
  { label: 'counter', fill: 'counterstrike', submit: true },
  { label: 'grep', fill: 'grep ', submit: false },
  { label: 'hint', fill: 'hint', submit: true },
];

export function TerminalPane({
  entries,
  input,
  onInputChange,
  onSubmitCommand,
  onTabComplete,
  onHistoryPrev,
  onHistoryNext,
  unlockedCommands,
  lockedQuickCommands,
  terminalLagMs,
  onKeySound,
}: TerminalPaneProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [tabCandidates, setTabCandidates] = useState<string[]>([]);
  const [showMobilePad, setShowMobilePad] = useState(false);

  const [visibleEntryCount, setVisibleEntryCount] = useState(entries.length);

  useEffect(() => {
    if (entries.length <= visibleEntryCount) {
      setVisibleEntryCount(entries.length);
      return;
    }
    const timer = window.setInterval(() => {
      setVisibleEntryCount((prev) => {
        if (prev >= entries.length) {
          window.clearInterval(timer);
          return prev;
        }
        return prev + 1;
      });
    }, 20);
    return () => window.clearInterval(timer);
  }, [entries.length, visibleEntryCount]);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) {
      el.scrollTop = el.scrollHeight;
    }
  }, [visibleEntryCount, entries.length]);

  const handleFormSubmit = (e: FormEvent) => {
    e.preventDefault();
    setTabCandidates([]);
    if (!input.trim()) return;
    onSubmitCommand(input);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const candidates = onTabComplete();
      setTabCandidates(candidates);
      onKeySound();
      return;
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault();
      setTabCandidates([]);
      onHistoryPrev();
      return;
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setTabCandidates([]);
      onHistoryNext();
      return;
    }
    if (e.key.length === 1) {
      onKeySound();
    }
    setTabCandidates([]);
  };

  const handleQuickAction = (btn: (typeof QUICK_BUTTONS)[number]) => {
    onKeySound();
    if (btn.submit) {
      onSubmitCommand(btn.fill);
    } else {
      onInputChange(btn.fill);
      inputRef.current?.focus();
    }
  };

  return (
    <section
      className="flex min-h-0 flex-1 flex-col border border-[#00ff41]/55 bg-black/95"
      onClick={() => inputRef.current?.focus()}
    >
      <div className="flex items-center justify-between border-b border-[#00ff41]/30 bg-[#00ff41]/5 px-3 py-1.5 text-[11px]">
        <div className="flex items-center gap-2">
          <span className="font-bold text-[#00ff41]">[TERMINAL UTAMA: bash — oran-noc]</span>
          {terminalLagMs > 0 && (
            <span className="text-[#ffb000] tabular-nums">
              [LAG +{terminalLagMs}ms]
            </span>
          )}
        </div>
        <div className="flex items-center gap-2">
          <span className="hidden sm:inline text-[#00ff41]/60">Tab: Autocomplete · ↑↓: Riwayat</span>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setShowMobilePad((v) => !v);
            }}
            className="border border-[#00ff41]/35 px-2 py-0.5 text-[10px] text-[#00e5ff] hover:bg-[#00e5ff]/15 whitespace-nowrap shrink-0"
          >
            {showMobilePad ? 'Tutup Keypad' : 'Quick Keys'}
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-3 text-xs sm:text-[13px] leading-relaxed"
      >
        {entries.slice(0, visibleEntryCount).map((item) => (
          <div
            key={item.id}
            className={`whitespace-pre-wrap break-words font-mono ${
              item.kind === 'command'
                ? 'mt-1.5 text-[#00e5ff] font-semibold'
                : toneClass(item.tone)
            }`}
          >
            {item.text}
          </div>
        ))}
      </div>

      {tabCandidates.length > 0 && (
        <div className="flex flex-wrap gap-1.5 border-t border-[#00e5ff]/30 bg-[#00e5ff]/5 px-3 py-1.5 text-[11px]">
          <span className="text-[#00e5ff]/75">Kandidat:</span>
          {tabCandidates.map((cand) => (
            <button
              key={cand}
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                const parts = input.split(/\s+/);
                if (/\s$/.test(input)) {
                  onInputChange(`${input}${cand} `);
                } else {
                  parts[parts.length - 1] = cand;
                  onInputChange(`${parts.join(' ')} `);
                }
                setTabCandidates([]);
                inputRef.current?.focus();
              }}
              className="border border-[#00e5ff]/40 px-1.5 py-0.5 text-[#00e5ff] hover:bg-[#00e5ff]/20"
            >
              {cand}
            </button>
          ))}
        </div>
      )}

      <form
        onSubmit={handleFormSubmit}
        className="flex items-center gap-2 border-t border-[#00ff41]/35 bg-black px-3 py-2"
      >
        <span className="shrink-0 text-xs sm:text-[13px] font-semibold text-[#00ff41] crt-glow-green select-none">
          root@oran:~#
        </span>
        <input
          ref={inputRef}
          type="text"
          value={input}
          onChange={(e) => onInputChange(e.target.value)}
          onKeyDown={handleKeyDown}
          autoFocus
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          aria-label="Perintah terminal O-RAN"
          placeholder="ketik perintah (mis. help, status, logs amf)..."
          className="min-w-0 flex-1 bg-transparent text-xs sm:text-[13px] text-[#00ff41] placeholder-[#00ff41]/35 focus:outline-none"
        />
        <button
          type="submit"
          className="min-h-[38px] border border-[#00ff41]/55 bg-[#00ff41]/10 px-3 py-1 text-xs font-semibold text-[#00ff41] hover:bg-[#00ff41]/25 whitespace-nowrap shrink-0"
        >
          EXEC
        </button>
      </form>

      <div
        className={`${
          showMobilePad ? 'block' : 'block lg:hidden'
        } border-t border-[#00ff41]/25 bg-[#040a05] p-2`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => {
              const cands = onTabComplete();
              setTabCandidates(cands);
              inputRef.current?.focus();
            }}
            className="min-h-[44px] border border-[#00e5ff]/45 px-2.5 text-xs text-[#00e5ff] active:bg-[#00e5ff]/20"
          >
            TAB
          </button>
          <button
            type="button"
            onClick={() => {
              onHistoryPrev();
              inputRef.current?.focus();
            }}
            className="min-h-[44px] border border-[#00e5ff]/45 px-2.5 text-xs text-[#00e5ff] active:bg-[#00e5ff]/20"
          >
            ↑ HIST
          </button>
          {QUICK_BUTTONS.filter((b) => {
            const root = b.fill.trim().split(' ')[0];
            return unlockedCommands.includes(root);
          }).map((btn) => {
            const lockSec = lockedQuickCommands[btn.label] ?? 0;
            const isLocked = lockSec > 0;
            return (
              <button
                key={btn.label}
                type="button"
                disabled={isLocked}
                onClick={() => handleQuickAction(btn)}
                className={`min-h-[44px] border px-2.5 text-xs whitespace-nowrap ${
                  isLocked
                    ? 'border-[#ff0033]/50 text-[#ff0033]/75 cursor-not-allowed'
                    : 'border-[#00ff41]/35 text-[#00ff41] hover:bg-[#00ff41]/15 active:bg-[#00ff41]/25'
                }`}
              >
                {isLocked ? `${btn.label} [${Math.ceil(lockSec)}s]` : btn.label}
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}

export function linesToEntries(lines: TerminalOutputLine[]): TerminalEntry[] {
  return lines.map((l, idx) => ({
    id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 6)}`,
    kind: 'output',
    text: l.text,
    tone: l.tone,
  }));
}
