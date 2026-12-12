import { Sparkles } from 'lucide-react';
import { LevelScenario } from '../types/oran';

interface MissionPanelProps {
  scenario: LevelScenario;
  bossPhaseCurrent: number;
  aiNarrative: { headline?: string; dispatchBrief?: string } | null;
  aiLoading: boolean;
  onOpenMentor: () => void;
}

export function MissionPanel({
  scenario,
  bossPhaseCurrent,
  aiNarrative,
  aiLoading,
  onOpenMentor,
}: MissionPanelProps) {
  const solvedCount = scenario.incidents.filter((i) => i.resolved).length;
  const totalCount = scenario.incidents.length;

  return (
    <section className="flex flex-col border border-[#00ff41]/30 bg-black/85">
      <div className="flex items-center justify-between border-b border-[#00ff41]/25 px-3 py-1.5 text-[11px]">
        <span className="font-semibold" style={{ color: scenario.tier.accentHex }}>
          [{scenario.tier.name.toUpperCase()}]
        </span>
        <span className="text-[#ffb000] tabular-nums">
          TARGET: {solvedCount}/{totalCount}
          {scenario.chainedQueue.length > 0 ? ` (+${scenario.chainedQueue.length} RANTAI)` : ''}
        </span>
      </div>

      <div className="space-y-2.5 p-3 text-xs">
        <div>
          <div className="font-semibold text-[#00ff41]">
            {aiNarrative?.headline || scenario.title}
          </div>
          {scenario.isBoss && (
            <div className="mt-1 text-[11px] font-bold text-[#ff0033] tabular-nums">
              BOSS EVENT — FASE {bossPhaseCurrent}/{scenario.bossPhasesTotal}
            </div>
          )}
          <div className="mt-1 text-[11px] leading-relaxed text-[#00ff41]/80">
            {aiNarrative?.dispatchBrief || scenario.briefing}
          </div>
          {aiLoading && (
            <div className="mt-1 text-[10px] text-[#00e5ff]/75">
              Mengambil intelijen NOC dari Gemini...
            </div>
          )}
        </div>

        {scenario.tutorialGuide && scenario.tutorialGuide.length > 0 && (
          <div className="border border-[#00e5ff]/35 bg-[#00e5ff]/5 p-2 text-[11px]">
            <div className="mb-1 font-semibold text-[#00e5ff]">PANDUAN TUTORIAL</div>
            <ul className="space-y-0.5 text-[#00ff41]/90">
              {scenario.tutorialGuide.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ul>
          </div>
        )}

        <div className="space-y-1.5">
          <div className="text-[10px] text-[#00ff41]/60">
            VEKTOR SERANGAN AKTIF (ESKALASI {scenario.attackSpeedMultiplier}x)
          </div>
          {scenario.incidents.map((inc) => (
            <div
              key={inc.id}
              className={`border px-2 py-1.5 text-[11px] ${
                inc.resolved
                  ? 'border-[#00ff41]/40 bg-[#00ff41]/5 text-[#00ff41]'
                  : 'border-[#ff0033]/50 bg-[#ff0033]/5 text-[#ff0033]'
              }`}
            >
              <div className="flex items-center justify-between gap-2 font-semibold">
                <span className="truncate">{inc.title}</span>
                <span className="shrink-0 tabular-nums">
                  [{inc.resolved ? 'TERATASI' : 'AKTIF'}]
                </span>
              </div>
              {!inc.resolved && inc.symptoms[0] && (
                <div className="mt-0.5 text-[10px] text-[#ffb000]">
                  Gejala: {inc.symptoms[0]}
                </div>
              )}
            </div>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 border-t border-[#00ff41]/20 pt-2 text-[10px] text-[#00ff41]/70">
          <span>Seed: {scenario.seed}</span>
          <button
            type="button"
            onClick={onOpenMentor}
            className="inline-flex min-h-[34px] items-center gap-1 border border-[#00e5ff]/45 px-2 py-1 text-[11px] text-[#00e5ff] hover:bg-[#00e5ff]/15 whitespace-nowrap shrink-0"
          >
            <Sparkles className="h-3 w-3" />
            <span>Tanya Mentor AI</span>
          </button>
        </div>
      </div>
    </section>
  );
}
