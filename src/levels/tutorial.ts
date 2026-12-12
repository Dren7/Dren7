import { getEscalationParams } from '../engine/escalation';
import { IncidentGoal, LevelScenario } from '../types/oran';

export function getHandcraftedCampaignLevel(level: number, adaptiveSkill: number): LevelScenario | null {
  const esc = getEscalationParams(level, adaptiveSkill);

  if (level === 1) {
    const incident: IncidentGoal = {
      id: 'L1-AMF',
      type: 'AMF_CRASH',
      targetNode: 'amf',
      title: 'AMF Core Process Down',
      description: 'Access and Mobility Management Function (amf) mengalami crash mendadak sehingga registrasi 5G terputus.',
      symptoms: [
        'Node amf berstatus DOWN pada topologi',
        'Latensi signaling melonjak & registrasi UE gagal',
      ],
      hints: [
        'Jalankan perintah `status` untuk melihat node mana yang berstatus DOWN.',
        'Periksa log node bermasalah dengan perintah `logs amf` untuk memastikan penyebab crash.',
        'Pulihkan layanan core 5G dengan mengetik `restart amf`.',
      ],
      resolved: false,
      requiresRestartOf: ['amf'],
    };

    return {
      level: 1,
      mode: 'CAMPAIGN',
      seed: 'TUTORIAL-01',
      title: 'Tutorial 01: Core Heartbeat Lost',
      briefing:
        'Selamat datang, Operator. AMF (otak registrasi 5G Core) baru saja mati mendadak. Diagnosa kondisi jaringan lewat terminal dan pulihkan layanan sebelum SLA habis.',
      timeLimitSec: esc.timeLimitSec,
      slaDrainPerSec: 0.25,
      integrityDrainPerSec: esc.integrityDrainPerSec,
      difficultyFactor: 0.8,
      attackSpeedMultiplier: esc.attackSpeedMultiplier,
      tier: esc.tier,
      isBoss: false,
      bossPhasesTotal: 1,
      isBreather: false,
      isTutorial: true,
      tutorialGuide: [
        '1. Ketik `status` untuk melihat kondisi seluruh node 5G.',
        '2. Ketik `logs amf` untuk membaca penyebab error.',
        '3. Ketik `restart amf` untuk menghidupkan ulang node.',
      ],
      incidents: [incident],
      chainedQueue: [],
    };
  }

  if (level === 2) {
    const incident: IncidentGoal = {
      id: 'L2-YAML',
      type: 'YAML_CORRUPT',
      targetNode: 'amf',
      title: 'Corrupt PLMN YAML Config',
      description: 'Deploy konfigurasi terbaru merusak nilai PLMN ID pada file YAML AMF sehingga koneksi ke gNB ditolak.',
      symptoms: [
        'Node amf berstatus CRIT / gagal handshake NGAP',
        'Packet loss meningkat di jalur N2',
      ],
      hints: [
        'Periksa isi konfigurasi AMF dengan `config show amf` dan baca `logs amf`.',
        'Log menunjukkan nilai `amf.plmn_id` tidak valid (seharusnya `510-10`).',
        'Ubah nilai dengan `config set amf.plmn_id 510-10` lalu jalankan `restart amf`.',
      ],
      resolved: false,
      expectedConfigFixes: [{ key: 'amf.plmn_id', validValues: ['510-10', '51010'] }],
      requiresRestartOf: ['amf'],
    };

    return {
      level: 2,
      mode: 'CAMPAIGN',
      seed: 'TUTORIAL-02',
      title: 'Tutorial 02: Broken Manifest',
      briefing:
        'Patch konfigurasi tengah malam merusak parameter identitas jaringan (PLMN) pada AMF. Perintah `config` kini terbuka. Perbaiki parameter yang korup dan restart komponennya.',
      timeLimitSec: esc.timeLimitSec,
      slaDrainPerSec: 0.28,
      integrityDrainPerSec: esc.integrityDrainPerSec,
      difficultyFactor: 0.9,
      attackSpeedMultiplier: esc.attackSpeedMultiplier,
      tier: esc.tier,
      isBoss: false,
      bossPhasesTotal: 1,
      isBreather: false,
      isTutorial: true,
      tutorialGuide: [
        '1. Ketik `logs amf` atau `config show amf` untuk menemukan kunci YAML yang rusak.',
        '2. Ketik `config set amf.plmn_id 510-10` untuk memperbaiki nilainya.',
        '3. Ketik `restart amf` agar konfigurasi baru aktif.',
      ],
      incidents: [incident],
      chainedQueue: [],
    };
  }

  if (level === 3) {
    const incident: IncidentGoal = {
      id: 'L3-UEFLOOD',
      type: 'UE_FLOOD',
      targetNode: 'gnb_01',
      title: 'Rogue UE RACH Flood',
      description: 'Dua perangkat UE nakal membanjiri kanal Random Access (RACH) di gnb_01 dan menyumbat trafik pelanggan lain.',
      symptoms: [
        'PRB Utilization di gnb_01 mendekati 98%',
        'Throughput jaringan turun drastis akibat antrean RACH',
      ],
      hints: [
        'Gunakan `grep RACH` atau `logs gnb_01` untuk melacak anomali trafik.',
        'Ketik `ue list` untuk melihat daftar UE aktif dan temukan UE dengan RACH/s ribuan & state FLOOD.',
        'Putuskan kedua UE perusuh dengan `ue detach UE-9041` dan `ue detach UE-9042`.',
      ],
      resolved: false,
      rogueUeIds: ['UE-9041', 'UE-9042'],
    };

    return {
      level: 3,
      mode: 'CAMPAIGN',
      seed: 'TUTORIAL-03',
      title: 'Tutorial 03: RACH Storm Containment',
      briefing:
        'Sel radio gnb_01 tiba-tiba macet total. Kemungkinan ada perangkat UE yang mengalami loop koneksi atau melakukan banjir sinyal. Perintah `ue` kini aktif.',
      timeLimitSec: esc.timeLimitSec,
      slaDrainPerSec: 0.3,
      integrityDrainPerSec: esc.integrityDrainPerSec,
      difficultyFactor: 1.0,
      attackSpeedMultiplier: esc.attackSpeedMultiplier,
      tier: esc.tier,
      isBoss: false,
      bossPhasesTotal: 1,
      isBreather: false,
      isTutorial: true,
      tutorialGuide: [
        '1. Ketik `grep RACH` atau `logs gnb_01` untuk identifikasi awal.',
        '2. Ketik `ue list` untuk mencari UE berstatus FLOOD.',
        '3. Ketik `ue detach <ID_UE>` untuk memutus setiap UE perusuh.',
      ],
      incidents: [incident],
      chainedQueue: [],
    };
  }

  if (level === 4) {
    const inc1: IncidentGoal = {
      id: 'L4-SUB',
      type: 'SUBSCRIBER_MISCONFIG',
      targetNode: 'smf',
      title: 'Subscriber Slice Mismatch',
      description: 'Pelanggan VIP (IMSI 5101000042) ditolak SMF karena data slice pada subscriber database rusak.',
      symptoms: [
        'Error PDU Session Reject muncul berulang di log SMF',
      ],
      hints: [
        'Cek `logs smf` untuk melihat IMSI mana yang ditolak dan slice apa yang diharapkan.',
        'Jalankan `subscriber list` untuk melihat status semua pelanggan.',
        'Perbaiki dengan `subscriber add 5101000042 eMBB-1 internet`.',
      ],
      resolved: false,
      expectedSubscriberFix: { imsi: '5101000042', slice: 'eMBB-1', dnn: 'internet' },
    };

    const inc2: IncidentGoal = {
      id: 'L4-GNB',
      type: 'GNB_DOWN',
      targetNode: 'gnb_02',
      title: 'gNB-02 F1-C Port Drift',
      description: 'Base station gnb_02 gagal tersambung ke CU-CP karena konfigurasi port F1-C bergeser.',
      symptoms: [
        'Node gnb_02 berstatus DOWN di topologi RAN',
        'Ping ke gnb_02 gagal / unreachable',
      ],
      hints: [
        'Jalankan `ping gnb_02` dan `logs gnb_02` untuk memeriksa status link F1-C.',
        'Periksa `config show gnb_02` — port F1-C standar adalah `38472`.',
        'Jalankan `config set gnb_02.f1_port 38472` lalu `restart gnb_02`.',
      ],
      resolved: false,
      expectedConfigFixes: [{ key: 'gnb_02.f1_port', validValues: ['38472'] }],
      requiresRestartOf: ['gnb_02'],
    };

    return {
      level: 4,
      mode: 'CAMPAIGN',
      seed: 'CAMPAIGN-04',
      title: 'Ops 04: Dual-Layer Outage',
      briefing:
        'Dua insiden terjadi bersamaan di Core dan RAN! Perintah `subscriber` dan `trace` sekarang terbuka. Diagnosa kedua alarm dan pulihkan jaringan.',
      timeLimitSec: esc.timeLimitSec,
      slaDrainPerSec: esc.slaDrainPerSec,
      integrityDrainPerSec: esc.integrityDrainPerSec,
      difficultyFactor: 1.1,
      attackSpeedMultiplier: esc.attackSpeedMultiplier,
      tier: esc.tier,
      isBoss: false,
      bossPhasesTotal: 1,
      isBreather: false,
      isTutorial: false,
      incidents: [inc1, inc2],
      chainedQueue: [],
    };
  }

  if (level === 5) {
    const inc1: IncidentGoal = {
      id: 'L5-E2',
      type: 'E2_DISCONNECT',
      targetNode: 'e2_node',
      title: 'Near-RT RIC E2 Link Lost',
      description: 'Koneksi E2AP antara Near-RT RIC dan e2_node terputus sehingga kontrol radio cerdas berhenti.',
      symptoms: [
        'e2_node DOWN & near_rt_ric DEGRADED',
        'Loop kontrol O-RAN terputus',
      ],
      hints: [
        'Baca `logs near_rt_ric` untuk melihat parameter E2AP yang gagal.',
        'Aktifkan reconnect dengan `ric control e2_reconnect true` dan cek `e2_node.e2_port` (harus `36421`).',
        'Jalankan `restart e2_node` setelah parameter sesuai.',
      ],
      resolved: false,
      expectedConfigFixes: [{ key: 'e2_node.e2_port', validValues: ['36421'] }],
      expectedRicControls: [{ param: 'e2_reconnect', validValues: ['true'] }],
      requiresRestartOf: ['e2_node'],
    };

    const inc2: IncidentGoal = {
      id: 'L5-RF',
      type: 'RF_INTERFERENCE',
      targetNode: 'ru_01',
      title: 'RF Co-Channel Interference',
      description: 'Interferensi kuat di Radio Unit ru_01 membuat SINR anjlok dan BLER melonjak.',
      symptoms: [
        'ru_01 DEGRADED, packet loss tinggi di fronthaul',
      ],
      hints: [
        'Periksa `logs ru_01` untuk melihat rekomendasi mitigasi RF.',
        'Aktifkan mitigasi lewat `ric control interference_mitigation on`.',
        'Pasang xApp pelindung dengan `xapp install interference-guard`.',
      ],
      resolved: false,
      expectedRicControls: [{ param: 'interference_mitigation', validValues: ['on'] }],
      requiredXApp: 'interference-guard',
    };

    return {
      level: 5,
      mode: 'CAMPAIGN',
      seed: 'CAMPAIGN-05',
      title: 'Ops 05 [Jeda Napas]: Near-RT RIC Calibration',
      briefing:
        'Level Jeda Napas: Pelatihan arsitektur O-RAN Near-RT RIC dengan tekanan serangan lebih ringan. Perintah `ric` dan `xapp` telah dibuka.',
      timeLimitSec: esc.timeLimitSec,
      slaDrainPerSec: esc.slaDrainPerSec,
      integrityDrainPerSec: esc.integrityDrainPerSec,
      difficultyFactor: 1.0,
      attackSpeedMultiplier: esc.attackSpeedMultiplier,
      tier: esc.tier,
      isBoss: false,
      bossPhasesTotal: 1,
      isBreather: true,
      isTutorial: false,
      incidents: [inc1, inc2],
      chainedQueue: [],
    };
  }

  return null;
}
