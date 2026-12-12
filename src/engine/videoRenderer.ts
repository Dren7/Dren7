import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile, toBlobURL } from '@ffmpeg/util';
import { ReplayFrame, reconstructReplayTimeline } from './replay';
import { ComponentId, ReplayRecord } from '../types/oran';

export interface VideoRenderProgress {
  phase: 'PREPARING' | 'RECORDING' | 'TRANSCODING' | 'DONE';
  pct: number;
  label: string;
}

export interface RenderedVideoResult {
  blob: Blob;
  filename: string;
  mimeType: string;
  usedTranscode: boolean;
}

const WIDTH = 1920;
const HEIGHT = 1080;
const FPS = 30;
const PLAYBACK_SPEED = 4; // 4x fast render

let cachedFfmpeg: FFmpeg | null = null;

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function buildReplayVideoFilename(replay: ReplayRecord, ext: 'mp4' | 'webm' = 'mp4'): string {
  const outcomeTag = replay.victory ? 'win' : 'lose';
  const datePart = (replay.createdAtIso || new Date().toISOString()).slice(0, 10);
  return `oran-sysadmin_level${replay.level}_${outcomeTag}_${datePart}.${ext}`;
}

export function formatAsciiProgressBar(pct: number, width = 16): string {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)));
  const filled = Math.round((clamped / 100) * width);
  const empty = Math.max(0, width - filled);
  return `[${'#'.repeat(filled)}${'-'.repeat(empty)}] encoding ${clamped}%`;
}

function pickRecorderMime(): { mimeType: string; isNativeMp4: boolean } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: '', isNativeMp4: false };
  }
  const mp4Candidates = [
    'video/mp4;codecs=avc1.42E01E',
    'video/mp4;codecs=avc1',
    'video/mp4',
  ];
  for (const mime of mp4Candidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return { mimeType: mime, isNativeMp4: true };
    }
  }
  const webmCandidates = [
    'video/webm;codecs=vp9',
    'video/webm;codecs=vp8',
    'video/webm',
  ];
  for (const mime of webmCandidates) {
    if (MediaRecorder.isTypeSupported(mime)) {
      return { mimeType: mime, isNativeMp4: false };
    }
  }
  return { mimeType: '', isNativeMp4: false };
}

function healthColor(health: string): string {
  switch (health) {
    case 'UP':
      return '#00ff41';
    case 'DEGRADED':
      return '#ffb000';
    case 'RESTARTING':
      return '#00e5ff';
    default:
      return '#ff0033';
  }
}

function toneColor(tone: string | undefined): string {
  switch (tone) {
    case 'cyan':
      return '#00e5ff';
    case 'amber':
      return '#ffb000';
    case 'red':
      return '#ff0033';
    case 'dim':
      return '#1d7a36';
    default:
      return '#00ff41';
  }
}

function drawBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  pct: number,
  color: string
) {
  ctx.strokeStyle = 'rgba(0, 255, 65, 0.35)';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);
  ctx.fillStyle = 'rgba(0, 20, 8, 0.9)';
  ctx.fillRect(x + 2, y + 2, w - 4, h - 4);
  const clamped = Math.max(0, Math.min(100, pct));
  ctx.fillStyle = color;
  ctx.fillRect(x + 2, y + 2, Math.max(0, ((w - 4) * clamped) / 100), h - 4);
}

function drawSparkline(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  values: number[],
  color: string,
  maxVal: number
) {
  ctx.strokeStyle = 'rgba(0, 255, 65, 0.25)';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(x, y, w, h);
  if (values.length < 2) return;
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2.5;
  values.forEach((v, idx) => {
    const px = x + (idx / Math.max(1, values.length - 1)) * w;
    const norm = Math.min(1, Math.max(0, v / Math.max(1, maxVal)));
    const py = y + h - norm * (h - 8) - 4;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
}

function drawReplayCanvasFrame(
  ctx: CanvasRenderingContext2D,
  replay: ReplayRecord,
  frame: ReplayFrame,
  frameIdx: number,
  showOutcomeOverlay: boolean,
  overlayAlpha: number
) {
  const sim = frame.state;
  const remaining = Math.max(0, replay.timeLimitSec - frame.tSec);

  // 1. Pitch black background
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  // 2. Subtle matrix background rain columns
  ctx.font = '18px monospace';
  const cols = 48;
  for (let i = 0; i < cols; i++) {
    const cx = i * 40 + 10;
    const cy = ((frameIdx * 19 + i * 97) % (HEIGHT + 160)) - 80;
    ctx.fillStyle = sim.metrics.serverIntegrity < 45 ? 'rgba(255, 0, 51, 0.14)' : 'rgba(0, 255, 65, 0.11)';
    const ch = (i + Math.floor(frameIdx / 2)) % 2 === 0 ? '0' : '1';
    ctx.fillText(ch, cx, cy);
    ctx.fillText(ch === '0' ? '5G' : 'OR', cx, cy - 28);
  }

  // 3. Top HUD Bar
  ctx.fillStyle = '#030b04';
  ctx.fillRect(24, 20, WIDTH - 48, 86);
  ctx.strokeStyle = sim.scenario.isBoss ? '#ff0033' : '#00ff41';
  ctx.lineWidth = 2;
  ctx.strokeRect(24, 20, WIDTH - 48, 86);

  ctx.font = 'bold 28px monospace';
  ctx.fillStyle = '#00ff41';
  ctx.fillText('O-RAN SYSADMIN: INFINITE OPS // REPLAY', 48, 58);

  ctx.font = '20px monospace';
  ctx.fillStyle = '#00e5ff';
  ctx.fillText(
    `MODE: ${replay.mode} | LV.${replay.level} (${replay.tierName})${replay.isBoss ? ' [BOSS]' : ''} | SEED: ${replay.seed}`,
    48,
    90
  );

  // Timer + SLA + Integrity in HUD
  ctx.textAlign = 'right';
  ctx.font = 'bold 34px monospace';
  ctx.fillStyle = remaining < 60 ? '#ff0033' : '#ffb000';
  ctx.fillText(`T-${formatClock(remaining)}`, WIDTH - 48, 58);
  ctx.font = '20px monospace';
  ctx.fillStyle = '#00ff41';
  ctx.fillText(`PLAYBACK 4X · T+${formatClock(frame.tSec)} / ${formatClock(replay.durationSec)}`, WIDTH - 48, 90);
  ctx.textAlign = 'left';

  // SLA & Server Integrity strip
  ctx.fillStyle = '#020703';
  ctx.fillRect(24, 118, WIDTH - 48, 52);
  ctx.strokeStyle = 'rgba(0, 255, 65, 0.35)';
  ctx.strokeRect(24, 118, WIDTH - 48, 52);

  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = '#00ff41';
  ctx.fillText(`SLA ${sim.metrics.slaHealth.toFixed(0)}%`, 44, 151);
  drawBar(ctx, 180, 132, 460, 24, sim.metrics.slaHealth, sim.metrics.slaHealth < 40 ? '#ff0033' : '#00ff41');

  ctx.fillStyle = '#00e5ff';
  ctx.fillText(`INTEGRITY ${sim.metrics.serverIntegrity.toFixed(0)}%`, 690, 151);
  drawBar(
    ctx,
    890,
    132,
    460,
    24,
    sim.metrics.serverIntegrity,
    sim.metrics.serverIntegrity < 40 ? '#ff0033' : '#00e5ff'
  );

  ctx.textAlign = 'right';
  ctx.fillStyle = '#ffb000';
  ctx.fillText(`SKOR: ${replay.score} · CMD: ${sim.commandsExecuted}`, WIDTH - 44, 151);
  ctx.textAlign = 'left';

  // 4. Left Panel: O-RAN Topology Grid
  const leftX = 24;
  const panelY = 186;
  const leftW = 450;
  const panelH = 850;
  ctx.fillStyle = 'rgba(2, 10, 4, 0.92)';
  ctx.fillRect(leftX, panelY, leftW, panelH);
  ctx.strokeStyle = 'rgba(0, 255, 65, 0.45)';
  ctx.strokeRect(leftX, panelY, leftW, panelH);

  ctx.font = 'bold 22px monospace';
  ctx.fillStyle = '#00e5ff';
  ctx.fillText('[TOPOLOGI 5G O-RAN]', leftX + 20, panelY + 38);

  const nodeIds: ComponentId[] = [
    'amf',
    'smf',
    'upf',
    'near_rt_ric',
    'e2_node',
    'cu_cp',
    'du_01',
    'ru_01',
    'gnb_01',
    'gnb_02',
  ];

  nodeIds.forEach((id, idx) => {
    const node = sim.nodes[id];
    const ny = panelY + 62 + idx * 76;
    const col = healthColor(node.health);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.85)';
    ctx.fillRect(leftX + 20, ny, leftW - 40, 64);
    ctx.strokeStyle = col;
    ctx.lineWidth = 2;
    ctx.strokeRect(leftX + 20, ny, leftW - 40, 64);

    ctx.font = 'bold 20px monospace';
    ctx.fillStyle = col;
    ctx.fillText(`${node.id.toUpperCase()}`, leftX + 34, ny + 27);
    ctx.textAlign = 'right';
    ctx.fillText(`[${node.health}]`, leftX + leftW - 34, ny + 27);
    ctx.textAlign = 'left';

    ctx.font = '16px monospace';
    ctx.fillStyle = 'rgba(0, 255, 65, 0.78)';
    ctx.fillText(
      `CPU ${node.cpu}% · LAT ${node.latencyMs}ms · LOSS ${node.packetLoss}%`,
      leftX + 34,
      ny + 52
    );
  });

  // 5. Center Panel: Terminal Output Stream
  const termX = 494;
  const termW = 932;
  ctx.fillStyle = 'rgba(0, 5, 2, 0.96)';
  ctx.fillRect(termX, panelY, termW, panelH);
  ctx.strokeStyle = '#00ff41';
  ctx.lineWidth = 2;
  ctx.strokeRect(termX, panelY, termW, panelH);

  ctx.fillStyle = 'rgba(0, 255, 65, 0.1)';
  ctx.fillRect(termX, panelY, termW, 46);
  ctx.font = 'bold 21px monospace';
  ctx.fillStyle = '#00ff41';
  ctx.fillText('root@oran-noc:~# tmux attach -t infinite-ops', termX + 20, panelY + 30);

  ctx.save();
  ctx.beginPath();
  ctx.rect(termX + 12, panelY + 54, termW - 24, panelH - 110);
  ctx.clip();

  const visibleEntries = frame.terminalEntries.slice(-24);
  let lineY = panelY + 84;
  ctx.font = '19px monospace';
  for (const entry of visibleEntries) {
    ctx.fillStyle = entry.kind === 'command' ? '#00e5ff' : toneColor(entry.tone);
    const trimmed = entry.text.length > 76 ? `${entry.text.slice(0, 73)}...` : entry.text;
    ctx.fillText(trimmed, termX + 20, lineY);
    lineY += 29;
    if (lineY > panelY + panelH - 64) break;
  }
  ctx.restore();

  // Prompt footer inside terminal
  ctx.strokeStyle = 'rgba(0, 255, 65, 0.3)';
  ctx.strokeRect(termX + 16, panelY + panelH - 52, termW - 32, 38);
  ctx.font = 'bold 20px monospace';
  ctx.fillStyle = '#00e5ff';
  const blink = frameIdx % 16 < 9 ? '_' : ' ';
  ctx.fillText(`root@oran:~# ${blink}`, termX + 28, panelY + panelH - 26);

  // 6. Right Panel: Live Metrics & Incident Checklist
  const rightX = 1446;
  const rightW = WIDTH - rightX - 24;
  ctx.fillStyle = 'rgba(2, 10, 4, 0.92)';
  ctx.fillRect(rightX, panelY, rightW, panelH);
  ctx.strokeStyle = 'rgba(0, 255, 65, 0.45)';
  ctx.strokeRect(rightX, panelY, rightW, panelH);

  ctx.font = 'bold 22px monospace';
  ctx.fillStyle = '#00e5ff';
  ctx.fillText('[METRIK & INSIDEN]', rightX + 20, panelY + 38);

  ctx.font = '18px monospace';
  ctx.fillStyle = '#ffb000';
  ctx.fillText(`LATENCY: ${sim.metrics.latencyMs.toFixed(1)} ms`, rightX + 20, panelY + 76);
  drawSparkline(ctx, rightX + 20, panelY + 86, rightW - 40, 88, frame.latencyHistory, '#ffb000', 220);

  ctx.fillStyle = '#00ff41';
  ctx.fillText(`THROUGHPUT: ${sim.metrics.throughputMbps.toFixed(0)} Mbps`, rightX + 20, panelY + 206);
  drawSparkline(ctx, rightX + 20, panelY + 216, rightW - 40, 88, frame.throughputHistory, '#00ff41', 1200);

  ctx.font = '18px monospace';
  ctx.fillStyle = '#00e5ff';
  ctx.fillText(
    `PKT LOSS: ${sim.metrics.packetLossPct.toFixed(1)}% · UE: ${sim.metrics.activeUeCount}`,
    rightX + 20,
    panelY + 338
  );

  ctx.fillStyle = '#ffb000';
  ctx.fillText('STATUS INSIDEN:', rightX + 20, panelY + 382);

  sim.scenario.incidents.slice(0, 8).forEach((inc, idx) => {
    const iy = panelY + 400 + idx * 54;
    const resolved = inc.resolved;
    ctx.strokeStyle = resolved ? 'rgba(0, 255, 65, 0.5)' : 'rgba(255, 0, 51, 0.75)';
    ctx.fillStyle = resolved ? 'rgba(0, 255, 65, 0.08)' : 'rgba(255, 0, 51, 0.1)';
    ctx.fillRect(rightX + 20, iy, rightW - 40, 44);
    ctx.strokeRect(rightX + 20, iy, rightW - 40, 44);
    ctx.font = '16px monospace';
    ctx.fillStyle = resolved ? '#00ff41' : '#ff0033';
    const title = inc.title.length > 26 ? `${inc.title.slice(0, 23)}...` : inc.title;
    ctx.fillText(`${resolved ? '[OK]' : '[!!]'} ${title}`, rightX + 30, iy + 28);
  });

  // 7. CRT Scanlines overlay
  ctx.fillStyle = 'rgba(0, 0, 0, 0.22)';
  for (let sy = 0; sy < HEIGHT; sy += 4) {
    ctx.fillRect(0, sy, WIDTH, 1.5);
  }

  // 8. Final Outcome Overlay ("MISSION COMPLETE" or "SERVER DOWN: DATA LOST")
  if (showOutcomeOverlay) {
    ctx.save();
    ctx.globalAlpha = Math.min(1, overlayAlpha);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
    ctx.fillRect(0, 0, WIDTH, HEIGHT);

    const boxW = 980;
    const boxH = 340;
    const bx = (WIDTH - boxW) / 2;
    const by = (HEIGHT - boxH) / 2;
    const accent = replay.victory ? '#00ff41' : '#ff0033';

    ctx.fillStyle = '#030804';
    ctx.fillRect(bx, by, boxW, boxH);
    ctx.strokeStyle = accent;
    ctx.lineWidth = 4;
    ctx.strokeRect(bx, by, boxW, boxH);

    ctx.textAlign = 'center';
    ctx.font = 'bold 64px monospace';
    ctx.fillStyle = accent;
    ctx.fillText(
      replay.victory ? 'MISSION COMPLETE' : 'SERVER DOWN: DATA LOST',
      WIDTH / 2,
      by + 118
    );

    ctx.font = 'bold 36px monospace';
    ctx.fillStyle = '#ffb000';
    if (replay.victory) {
      ctx.fillText(
        `${'★'.repeat(replay.stars)}${'☆'.repeat(3 - replay.stars)}   SKOR: ${replay.score}`,
        WIDTH / 2,
        by + 190
      );
    } else {
      ctx.fillText(`REASON: ${replay.failReason ?? 'DEFEAT'}`, WIDTH / 2, by + 190);
    }

    ctx.font = '24px monospace';
    ctx.fillStyle = '#00e5ff';
    ctx.fillText(
      `LEVEL ${replay.level} · ${replay.tierName} · DURASI ${Math.round(replay.durationSec)}s`,
      WIDTH / 2,
      by + 260
    );
    ctx.restore();
  }
}

async function transcodeWebmToMp4(
  webmBlob: Blob,
  onProgress: (p: VideoRenderProgress) => void,
  signal?: AbortSignal
): Promise<Blob> {
  if (!cachedFfmpeg) {
    cachedFfmpeg = new FFmpeg();
  }
  const ffmpeg = cachedFfmpeg;

  const progressHandler = ({ progress }: { progress: number }) => {
    const pct = Math.max(0, Math.min(99, Math.round(progress * 100)));
    onProgress({
      phase: 'TRANSCODING',
      pct,
      label: formatAsciiProgressBar(pct),
    });
  };
  ffmpeg.on('progress', progressHandler);

  try {
    if (!ffmpeg.loaded) {
      onProgress({
        phase: 'TRANSCODING',
        pct: 5,
        label: 'Memuat ffmpeg.wasm encoder...',
      });
      const baseURL = 'https://unpkg.com/@ffmpeg/core@0.12.6/dist/esm';
      await ffmpeg.load(
        {
          coreURL: await toBlobURL(`${baseURL}/ffmpeg-core.js`, 'text/javascript'),
          wasmURL: await toBlobURL(`${baseURL}/ffmpeg-core.wasm`, 'application/wasm'),
        },
        { signal }
      );
    }

    await ffmpeg.writeFile('input.webm', await fetchFile(webmBlob), { signal });
    const exitCode = await ffmpeg.exec(
      [
        '-i',
        'input.webm',
        '-c:v',
        'libx264',
        '-preset',
        'ultrafast',
        '-pix_fmt',
        'yuv420p',
        '-movflags',
        '+faststart',
        'output.mp4',
      ],
      undefined,
      { signal }
    );
    if (exitCode !== 0) {
      throw new Error(`ffmpeg exited with code ${exitCode}`);
    }
    const data = await ffmpeg.readFile('output.mp4', undefined, { signal });
    const uint8 =
      typeof data === 'string'
        ? new TextEncoder().encode(data)
        : new Uint8Array(data);
    return new Blob([uint8.buffer], { type: 'video/mp4' });
  } finally {
    ffmpeg.off('progress', progressHandler);
  }
}

export async function renderReplayToMp4(
  replay: ReplayRecord,
  onProgress: (p: VideoRenderProgress) => void,
  signal?: AbortSignal
): Promise<RenderedVideoResult> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    throw new Error('Browser tidak mendukung perekaman video MediaRecorder.');
  }

  onProgress({
    phase: 'PREPARING',
    pct: 2,
    label: 'Merekonstruksi timeline replay 1080p...',
  });

  const frames = reconstructReplayTimeline(replay);
  const { mimeType, isNativeMp4 } = pickRecorderMime();
  if (!mimeType) {
    throw new Error('Tidak ada codec video (MP4/WebM) yang didukung di browser ini.');
  }

  const canvas = document.createElement('canvas');
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Gagal membuat konteks canvas 2D.');
  }

  const stream = canvas.captureStream(FPS);
  const recorder = new MediaRecorder(stream, {
    mimeType,
    videoBitsPerSecond: 6_000_000,
  });

  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) {
      chunks.push(ev.data);
    }
  };

  const stopPromise = new Promise<Blob>((resolve, reject) => {
    recorder.onerror = () => reject(new Error('MediaRecorder gagal merekam frame canvas.'));
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType }));
    };
  });

  const simDurationSec = Math.max(1, frames.length - 1);
  const videoReplayDurationSec = Math.max(2.5, simDurationSec / PLAYBACK_SPEED);
  const endCardSec = 1.6;
  const totalVideoFrames = Math.ceil((videoReplayDurationSec + endCardSec) * FPS);
  const endCardStartFrame = Math.ceil(videoReplayDurationSec * FPS);
  const frameIntervalMs = 1000 / FPS;

  recorder.start(250);

  for (let fIdx = 0; fIdx < totalVideoFrames; fIdx++) {
    if (signal?.aborted) {
      recorder.stop();
      throw new Error('Render video dibatalkan oleh pengguna.');
    }

    const isEndCard = fIdx >= endCardStartFrame;
    const simPos = isEndCard
      ? frames.length - 1
      : Math.min(
          frames.length - 1,
          Math.floor((fIdx / Math.max(1, endCardStartFrame - 1)) * (frames.length - 1))
        );
    const frame = frames[simPos];
    const overlayAlpha = isEndCard ? Math.min(1, (fIdx - endCardStartFrame + 1) / 10) : 0;

    drawReplayCanvasFrame(ctx, replay, frame, fIdx, isEndCard, overlayAlpha);

    const recordPct = Math.round(((fIdx + 1) / totalVideoFrames) * (isNativeMp4 ? 98 : 65));
    if (fIdx % 3 === 0 || fIdx === totalVideoFrames - 1) {
      onProgress({
        phase: 'RECORDING',
        pct: recordPct,
        label: formatAsciiProgressBar(recordPct),
      });
    }

    await new Promise((r) => window.setTimeout(r, frameIntervalMs));
  }

  recorder.stop();
  const recordedBlob = await stopPromise;

  if (isNativeMp4) {
    onProgress({
      phase: 'DONE',
      pct: 100,
      label: formatAsciiProgressBar(100),
    });
    return {
      blob: recordedBlob,
      filename: buildReplayVideoFilename(replay, 'mp4'),
      mimeType: 'video/mp4',
      usedTranscode: false,
    };
  }

  // Fallback: transcode WebM to MP4 via ffmpeg.wasm
  try {
    const mp4Blob = await transcodeWebmToMp4(recordedBlob, onProgress, signal);
    onProgress({
      phase: 'DONE',
      pct: 100,
      label: formatAsciiProgressBar(100),
    });
    return {
      blob: mp4Blob,
      filename: buildReplayVideoFilename(replay, 'mp4'),
      mimeType: 'video/mp4',
      usedTranscode: true,
    };
  } catch {
    // Graceful fallback if ffmpeg.wasm core cannot be fetched offline
    onProgress({
      phase: 'DONE',
      pct: 100,
      label: 'MP4 encoder offline — fallback WebM 1080p siap.',
    });
    return {
      blob: recordedBlob,
      filename: buildReplayVideoFilename(replay, 'webm'),
      mimeType: recordedBlob.type || 'video/webm',
      usedTranscode: false,
    };
  }
}
