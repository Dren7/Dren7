import { useState } from 'react';
import { LogEntry } from '../types/oran';

interface LogStreamPanelProps {
  logs: LogEntry[];
}

type LogFilter = 'ALL' | 'ALERTS' | 'CORE' | 'RAN_RIC';

export function LogStreamPanel({ logs }: LogStreamPanelProps) {
  const [filter, setFilter] = useState<LogFilter>('ALL');

  const filtered = logs.filter((l) => {
    if (filter === 'ALERTS') return l.severity === 'ERR' || l.severity === 'CRIT' || l.severity === 'WARN';
    if (filter === 'CORE') return l.component === 'amf' || l.component === 'smf' || l.component === 'upf';
    if (filter === 'RAN_RIC')
      return ['near_rt_ric', 'e2_node', 'cu_cp', 'du_01', 'ru_01', 'gnb_01', 'gnb_02'].includes(l.component);
    return true;
  });

  return (
    <section className="flex min-h-0 flex-1 flex-col border border-[#00ff41]/30 bg-black/85">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#00ff41]/25 px-3 py-1.5 text-[11px]">
        <span className="font-semibold text-[#00e5ff]">[LOG STREAM]</span>
        <div className="flex items-center gap-1">
          {(['ALL', 'ALERTS', 'CORE', 'RAN_RIC'] as const).map((tab) => (
            <button
              key={tab}
              type="button"
              onClick={() => setFilter(tab)}
              className={`px-1.5 py-0.5 text-[10px] transition-colors whitespace-nowrap shrink-0 ${
                filter === tab
                  ? 'bg-[#00ff41]/20 text-[#00ff41] border border-[#00ff41]/50'
                  : 'text-[#00ff41]/60 hover:text-[#00ff41]'
              }`}
            >
              {tab === 'RAN_RIC' ? 'RAN/RIC' : tab}
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-1.5 text-[11px] leading-snug">
        {filtered.slice(0, 35).map((entry) => {
          const sevClass =
            entry.severity === 'CRIT'
              ? 'text-[#ff0033] font-semibold'
              : entry.severity === 'ERR'
              ? 'text-[#ff0033]'
              : entry.severity === 'WARN'
              ? 'text-[#ffb000]'
              : 'text-[#00ff41]/80';

          return (
            <div key={entry.id} className="break-words border-b border-[#00ff41]/10 pb-1 last:border-b-0">
              <span className="text-[#00ff41]/45 tabular-nums">{entry.timestamp}</span>{' '}
              <span className="text-[#00e5ff]">[{entry.component}]</span>{' '}
              <span className={sevClass}>[{entry.severity}]</span>{' '}
              <span className={entry.severity === 'CRIT' ? 'text-[#ff0033]' : 'text-[#00ff41]/90'}>
                {entry.message}
              </span>
            </div>
          );
        })}
        {filtered.length === 0 && (
          <div className="py-4 text-center text-[#00ff41]/45">Tidak ada log pada filter ini.</div>
        )}
      </div>
    </section>
  );
}
