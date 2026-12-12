import { getHealthBadge } from '../engine/simulator';
import { ComponentId, NodeState } from '../types/oran';

interface TopologyPanelProps {
  nodes: Record<ComponentId, NodeState>;
  activeUeCount: number;
  rogueUeCount: number;
  xappCount: number;
  onInspectNode: (nodeId: ComponentId) => void;
}

function getNodeColor(health: NodeState['health']): string {
  switch (health) {
    case 'UP':
      return 'border-[#00ff41]/55 text-[#00ff41] hover:bg-[#00ff41]/10';
    case 'DEGRADED':
      return 'border-[#ffb000]/75 text-[#ffb000] hover:bg-[#ffb000]/10';
    case 'CRIT':
    case 'DOWN':
      return 'border-[#ff0033]/85 text-[#ff0033] bg-[#ff0033]/10 hover:bg-[#ff0033]/20';
    case 'RESTARTING':
      return 'border-[#00e5ff]/75 text-[#00e5ff]';
  }
}

export function TopologyPanel({
  nodes,
  activeUeCount,
  rogueUeCount,
  xappCount,
  onInspectNode,
}: TopologyPanelProps) {
  const renderNodeBtn = (id: ComponentId, compactLabel?: string) => {
    const n = nodes[id];
    const badge = getHealthBadge(n.health);
    return (
      <button
        key={id}
        type="button"
        onClick={() => onInspectNode(id)}
        className={`flex min-h-[42px] flex-col items-start justify-center border px-2 py-1 text-left transition-colors focus-visible:outline-2 focus-visible:outline-[#00e5ff] ${getNodeColor(n.health)}`}
        title={`Klik untuk cek log ${n.id} (${n.ip})`}
      >
        <div className="flex w-full items-center justify-between gap-2 text-[11px] font-semibold">
          <span className="truncate">{compactLabel ?? n.id}</span>
          <span className="tabular-nums">[{badge}]</span>
        </div>
        <div className="text-[10px] opacity-75 tabular-nums">
          CPU {n.cpu}% · {n.latencyMs}ms
        </div>
      </button>
    );
  };

  return (
    <section className="flex flex-col border border-[#00ff41]/30 bg-black/85">
      <div className="flex items-center justify-between border-b border-[#00ff41]/25 px-3 py-1.5 text-[11px]">
        <span className="font-semibold text-[#00e5ff]">[TOPOLOGI O-RAN 5G]</span>
        <span className="text-[#00ff41]/70 tabular-nums">
          UE: {activeUeCount} {rogueUeCount > 0 ? `(${rogueUeCount} ROGUE)` : ''} · xApp: {xappCount}
        </span>
      </div>

      <div className="space-y-2.5 p-3 text-xs">
        {/* Layer 1: 5G Core */}
        <div>
          <div className="mb-1 text-[10px] text-[#00ff41]/60">
            5G CORE (NGAP / PFCP)
          </div>
          <div className="grid grid-cols-3 gap-1.5">
            {renderNodeBtn('amf', 'amf')}
            {renderNodeBtn('smf', 'smf')}
            {renderNodeBtn('upf', 'upf')}
          </div>
        </div>

        {/* ASCII bus connector */}
        <div className="text-center text-[10px] leading-none text-[#00e5ff]/60 select-none">
          │ N2 / N3 ──────────────┴────────────── E2AP │
        </div>

        {/* Layer 2: Near-RT RIC */}
        <div>
          <div className="mb-1 text-[10px] text-[#00e5ff]/75">
            NEAR-RT RIC CONTROL LOOP
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {renderNodeBtn('near_rt_ric', 'near_rt_ric')}
            {renderNodeBtn('e2_node', 'e2_node')}
          </div>
        </div>

        {/* ASCII bus connector */}
        <div className="text-center text-[10px] leading-none text-[#00ff41]/50 select-none">
          │ F1-C / Open Fronthaul (7.2x) │
        </div>

        {/* Layer 3: O-RAN Disaggregated RAN */}
        <div>
          <div className="mb-1 text-[10px] text-[#00ff41]/60">
            O-RAN RAN (CU / DU / RU / gNB)
          </div>
          <div className="grid grid-cols-3 gap-1.5 mb-1.5">
            {renderNodeBtn('cu_cp', 'cu_cp')}
            {renderNodeBtn('du_01', 'du_01')}
            {renderNodeBtn('ru_01', 'ru_01')}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            {renderNodeBtn('gnb_01', 'gnb_01')}
            {renderNodeBtn('gnb_02', 'gnb_02')}
          </div>
        </div>

        <div className="border-t border-[#00ff41]/20 pt-1.5 text-[10px] text-[#00ff41]/60">
          Klik node manapun untuk langsung membaca syslog di terminal.
        </div>
      </div>
    </section>
  );
}
