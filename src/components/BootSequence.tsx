import { useEffect, useState } from 'react';

interface BootSequenceProps {
  onComplete: () => void;
}

const BOOT_LINES = [
  'BIOS: O-RAN NOC Bastion Firmware v4.12 ... OK',
  '[    0.042] Linux version 6.8.0-rt-oran (gcc 13.2.0) #5G-PREEMPT_RT',
  '[    0.184] ACPI: Initializing 5G Core / Near-RT RIC virtual fabrics',
  '[    0.310] systemd[1]: Starting AMF (Access & Mobility Management)... [OK]',
  '[    0.440] systemd[1]: Starting SMF & UPF GTP-U user-plane datapath... [OK]',
  '[    0.585] systemd[1]: Mounting E2AP SCTP socket on :36421... [OK]',
  '[    0.720] ric-mgr: Loading Near-RT RIC xApp runtime container... [OK]',
  '[    0.890] ran-sync: Synchronizing O-CU-CP / O-DU-01 / O-RU-01 IEEE 1588 PTP... [OK]',
  '[    1.040] tmux[1024]: Attaching session [oran-infinite-ops] ... READY',
];

export function BootSequence({ onComplete }: BootSequenceProps) {
  const [visibleCount, setVisibleCount] = useState(1);

  useEffect(() => {
    const interval = window.setInterval(() => {
      setVisibleCount((prev) => {
        if (prev >= BOOT_LINES.length) {
          window.clearInterval(interval);
          window.setTimeout(onComplete, 420);
          return prev;
        }
        return prev + 1;
      });
    }, 150);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === 'Escape' || e.key === ' ') {
        e.preventDefault();
        onComplete();
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearInterval(interval);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [onComplete]);

  return (
    <div className="relative z-10 flex min-h-screen flex-col justify-between p-4 sm:p-8">
      <div className="mx-auto w-full max-w-3xl border border-[#00ff41]/40 bg-black/90 p-5 sm:p-8">
        <div className="mb-4 flex items-center justify-between border-b border-[#00ff41]/30 pb-3">
          <span className="text-xs sm:text-sm font-semibold tracking-wider text-[#00e5ff] crt-glow-cyan">
            O-RAN SYSADMIN: INFINITE OPS — KERNEL BOOT
          </span>
          <button
            type="button"
            onClick={onComplete}
            className="min-h-[40px] border border-[#00ff41]/50 px-3 py-1.5 text-xs text-[#00ff41] hover:bg-[#00ff41]/15 focus-visible:outline-2 focus-visible:outline-[#00e5ff] whitespace-nowrap shrink-0"
          >
            Lewati Boot [Enter]
          </button>
        </div>

        <pre className="mb-5 overflow-x-auto text-[11px] sm:text-xs leading-tight text-[#00ff41] crt-glow-green">
{`+---------------------------------------------------------------+
|   ___        ____      _    _   _    ___  ____  ____          |
|  / _ \\      |  _ \\    / \\  | \\ | |  / _ \\|  _ \\/ ___|         |
| | | | |_____| |_) |  / _ \\ |  \\| | | | | | |_) \\___ \\         |
| | |_| |_____|  _ <  / ___ \\| |\\  | | |_| |  __/ ___) |        |
|  \\___/      |_| \\_\\/_/   \\_\\_| \\_|  \\___/|_|   |____/         |
|                5G OPEN RAN INCIDENT SIMULATOR                 |
+---------------------------------------------------------------+`}
        </pre>

        <div className="space-y-1.5 text-xs sm:text-sm">
          {BOOT_LINES.slice(0, visibleCount).map((line, idx) => (
            <div
              key={idx}
              className={
                line.includes('[OK]') || line.includes('READY')
                  ? 'text-[#00ff41]'
                  : 'text-[#00e5ff]'
              }
            >
              {line}
            </div>
          ))}
          <div className="mt-2 inline-block h-4 w-2 animate-pulse bg-[#00ff41]" />
        </div>
      </div>

      <div className="mx-auto w-full max-w-3xl text-center text-xs text-[#00ff41]/60">
        Tekan Enter, Spasi, atau klik Lewati Boot untuk masuk ke NOC Terminal.
      </div>
    </div>
  );
}
