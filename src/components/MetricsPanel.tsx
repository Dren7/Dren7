import { NetworkMetrics } from '../types/oran';

interface MetricsPanelProps {
  metrics: NetworkMetrics;
  activeDisruptions: string[];
  historyLatency: number[];
  historyThroughput: number[];
}

function asciiBar(pct: number, width = 10): string {
  const clamped = Math.max(0, Math.min(100, pct));
  const filled = Math.round((clamped / 100) * width);
  return `${'█'.repeat(filled)}${'░'.repeat(width - filled)}`;
}

function sparkline(values: number[]): string {
  const chars = ['▁', '▂', '▃', '▄', '▅', '▆', '▇', '█'];
  if (values.length === 0) return '──────────';
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(1, max - min);
  return values
    .slice(-14)
    .map((v) => {
      const idx = Math.min(chars.length - 1, Math.floor(((v - min) / span) * (chars.length - 1)));
      return chars[idx];
    })
    .join('');
}

export function MetricsPanel({
  metrics,
  activeDisruptions,
  historyLatency,
  historyThroughput,
}: MetricsPanelProps) {
  const latStatus =
    metrics.latencyMs > 60 ? 'text-[#ff0033]' : metrics.latencyMs > 25 ? 'text-[#ffb000]' : 'text-[#00ff41]';
  const lossStatus =
    metrics.packetLossPct > 10 ? 'text-[#ff0033]' : metrics.packetLossPct > 2 ? 'text-[#ffb000]' : 'text-[#00ff41]';
  const intStatus =
    metrics.serverIntegrity < 40 ? 'text-[#ff0033]' : metrics.serverIntegrity < 70 ? 'text-[#ffb000]' : 'text-[#00e5ff]';
  const prbStatus =
    metrics.prbUtilPct > 85 ? 'text-[#ff0033]' : metrics.prbUtilPct > 65 ? 'text-[#ffb000]' : 'text-[#00ff41]';

  return (
    <section className="flex flex-col border border-[#00ff41]/30 bg-black/85">
      <div className="flex items-center justify-between border-b border-[#00ff41]/25 px-3 py-1.5 text-[11px]">
        <span className="font-semibold text-[#00e5ff]">[METRIK LIVE 5G]</span>
        <span className="text-[#00ff41]/60">E2SM-KPM · 1Hz</span>
      </div>

      <div className="grid grid-cols-1 gap-2 p-3 text-xs tabular-nums">
        <div className="flex items-center justify-between">
          <span className="text-[#00ff41]/75">Server Integrity</span>
          <span className={`font-semibold ${intStatus}`}>
            [{asciiBar(metrics.serverIntegrity, 8)}] {metrics.serverIntegrity.toFixed(0)}%
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[#00ff41]/75">Latency E2E</span>
          <span className={`font-semibold ${latStatus}`}>
            <span className="mr-2 text-[#00e5ff]/75">{sparkline(historyLatency)}</span>
            {metrics.latencyMs.toFixed(1)} ms
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[#00ff41]/75">Throughput</span>
          <span className="font-semibold text-[#00e5ff]">
            <span className="mr-2 text-[#00ff41]/60">{sparkline(historyThroughput)}</span>
            {metrics.throughputMbps} Mbps
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[#00ff41]/75">Packet Loss</span>
          <span className={`font-semibold ${lossStatus}`}>
            [{asciiBar(metrics.packetLossPct, 8)}] {metrics.packetLossPct.toFixed(1)}%
          </span>
        </div>

        <div className="flex items-center justify-between">
          <span className="text-[#00ff41]/75">PRB Load</span>
          <span className={`font-semibold ${prbStatus}`}>
            [{asciiBar(metrics.prbUtilPct, 8)}] {metrics.prbUtilPct}%
          </span>
        </div>

        <div className="flex items-center justify-between border-t border-[#00ff41]/20 pt-1.5 text-[11px]">
          <span className="text-[#00ff41]/70">Active UE Sessions</span>
          <span className="font-semibold text-[#00ff41]">{metrics.activeUeCount}</span>
        </div>

        {activeDisruptions.length > 0 && (
          <div className="border-t border-[#ff0033]/35 pt-1.5 text-[10px] text-[#ff0033]">
            GANGGUAN AKTIF: {activeDisruptions.join(' · ')}
          </div>
        )}
      </div>
    </section>
  );
}
