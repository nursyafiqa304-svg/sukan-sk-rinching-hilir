import React, { useState, useEffect } from 'react';
import { Save, Settings as SettingsIcon, RotateCcw, Award, Users, Anchor, ClipboardList, Trophy, LayoutGrid, FileSpreadsheet, Trash2, Database, AlertTriangle, ShieldAlert, Download } from 'lucide-react';
import { PointsConfig, Participant, WinnerProfile, HouseColor, Gender, EventLimitsConfig, EventType, HouseStats } from '../types';
import { POINTS_INDIVIDUAL, POINTS_RELAY, POINTS_TARIK_TALI, EVENTS_TAHAP_1, EVENTS_TAHAP_2, EVENTS_TERBUKA, HOUSE_CONFIG } from '../constants';
import RegistrationForm from './RegistrationForm';
import ResultsEntry from './ResultsEntry';
import CsvImport from './CsvImport';

interface SettingsProps {
  pointsConfig: PointsConfig;
  onUpdatePoints: (config: PointsConfig) => void;
  eventLimits: EventLimitsConfig;
  onUpdateEventLimits: (config: EventLimitsConfig) => void;
  registrations: Record<string, Participant[]>;
  onUpdateRegistration: (key: string, participants: Participant[]) => void;
  onBulkRegistration: (newRegistrations: Record<string, Participant[]>) => void;
  results: Record<string, WinnerProfile[]>;
  onSaveResult: (eventId: string, year: number, gender: Gender, positions: WinnerProfile[]) => void;
  onClearData: (type: 'participants' | 'results' | 'all') => void;
  stats?: HouseStats[];
}

type AdminTab = 'registration' | 'import' | 'results_entry' | 'config' | 'limits' | 'system' | 'backup';

// ── EXCEL EXPORT ──────────────────────────────────────────────────────────────
function exportToExcel(
  registrations: Record<string, Participant[]>,
  results: Record<string, WinnerProfile[]>,
  pointsConfig: PointsConfig
) {
  const allEvents = [...EVENTS_TAHAP_1, ...EVENTS_TAHAP_2, ...EVENTS_TERBUKA];
  const now = new Date().toLocaleDateString('ms-MY', { day: '2-digit', month: 'long', year: 'numeric' });
  const dateStr = new Date().toISOString().slice(0, 10);

  // ── Escape XML special chars ──
  const esc = (v: string | number) =>
    String(v ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');

  // ── House colour maps ──
  const HOUSE_BG: Record<string, string> = {
    MERAH: '#fee2e2', BIRU: '#dbeafe', HIJAU: '#dcfce7',
    KUNING: '#fef9c3', UNGU: '#f3e8ff', OREN: '#ffedd5',
  };
  const HOUSE_FG: Record<string, string> = {
    MERAH: '#991b1b', BIRU: '#1e40af', HIJAU: '#166534',
    KUNING: '#854d0e', UNGU: '#6b21a8', OREN: '#9a3412',
  };
  const HOUSE_HDR: Record<string, string> = {
    MERAH: '#ef4444', BIRU: '#3b82f6', HIJAU: '#22c55e',
    KUNING: '#ca8a04', UNGU: '#a855f7', OREN: '#f97316',
  };

  // ── Pre-sort keys once — used across all sheets ──
  const sortedRegKeys = Object.keys(registrations).sort();
  const sortedResultKeys = Object.keys(results).sort();

  // ── Medal labels ──
  const MEDAL_LABELS = ['Emas (1)', 'Perak (2)', 'Gangsa (3)', 'Ke-4', 'Ke-5', 'Ke-6'];
  const MEDAL_STYLES = ['Gold', 'Silver', 'Bronze', 'Center', 'Center', 'Center'];

  // ─────────────────────────────────────────────────
  // PRE-COMPUTE: Mata setiap rumah (Sheet 3 & 4)
  // ─────────────────────────────────────────────────
  const houseStats: Record<string, {
    total: number; gold: number; silver: number; bronze: number;
    individu: number; relay: number; khas: number;
  }> = {};
  Object.values(HouseColor).forEach(h => {
    houseStats[h] = { total: 0, gold: 0, silver: 0, bronze: 0, individu: 0, relay: 0, khas: 0 };
  });

  sortedResultKeys.forEach(key => {
    const parts = key.split('_');
    const eventId = parts.slice(0, parts.length - 2).join('_');
    const eventDef = allEvents.find(e => e.id === eventId);
    const isRelay = eventDef?.type === EventType.RELAY;
    const isTarikTali = eventDef?.id === 'khas_tariktali';
    const isKhusus = eventDef?.type === EventType.KHUSUS;

    (results[key] || []).forEach((w, idx) => {
      if (!w?.house) return;
      let pts = 0;
      if (w.customScore !== undefined) {
        pts = w.customScore;
      } else {
        const sys = isTarikTali ? pointsConfig.tarikTali : isRelay ? pointsConfig.relay : pointsConfig.individu;
        pts = sys[idx] || 0;
      }
      houseStats[w.house].total += pts;
      if (idx === 0) houseStats[w.house].gold++;
      else if (idx === 1) houseStats[w.house].silver++;
      else if (idx === 2) houseStats[w.house].bronze++;
      if (isRelay || isTarikTali) houseStats[w.house].relay += pts;
      else if (isKhusus) houseStats[w.house].khas += pts;
      else houseStats[w.house].individu += pts;
    });
  });

  const sortedHouses = Object.values(HouseColor).sort((a, b) => houseStats[b].total - houseStats[a].total);
  const grandTotal  = Object.values(houseStats).reduce((a, s) => a + s.total, 0);
  const grandGold   = Object.values(houseStats).reduce((a, s) => a + s.gold, 0);
  const grandSilver = Object.values(houseStats).reduce((a, s) => a + s.silver, 0);
  const grandBronze = Object.values(houseStats).reduce((a, s) => a + s.bronze, 0);
  const houseList   = Object.values(HouseColor);

  // ─────────────────────────────────────────────────
  // SHEET 1 — SENARAI PESERTA
  // ─────────────────────────────────────────────────
  const buildSheet1 = () => {
    let rows = '';
    let bil = 1;
    sortedRegKeys.forEach(key => {
      const parts = key.split('_');
      const house    = parts[0];
      const year     = parts[1];
      const gender   = parts[2];
      const eventId  = parts.slice(3).join('_');
      const eventDef = allEvents.find(e => e.id === eventId);
      const eventName  = eventDef ? eventDef.name : eventId;
      const eventType  = eventDef ? eventDef.type : '-';
      const yearLabel  = year === '0' ? 'Terbuka' : `Tahun ${year}`;
      const genderLabel = gender === 'L' ? 'Lelaki' : gender === 'P' ? 'Perempuan' : 'Campuran';

      (registrations[key] || []).forEach(p => {
        if (!p?.name) return;
        rows += `<Row>
          <Cell ss:StyleID="Center"><Data ss:Type="Number">${bil++}</Data></Cell>
          <Cell ss:StyleID="Bold"><Data ss:Type="String">${esc(p.name)}</Data></Cell>
          <Cell><Data ss:Type="String">${esc(p.className || '-')}</Data></Cell>
          <Cell ss:StyleID="${house}"><Data ss:Type="String">${esc(HOUSE_CONFIG[house as HouseColor]?.name || house)}</Data></Cell>
          <Cell><Data ss:Type="String">${esc(eventName)}</Data></Cell>
          <Cell ss:StyleID="Center"><Data ss:Type="String">${esc(yearLabel)}</Data></Cell>
          <Cell ss:StyleID="Center"><Data ss:Type="String">${esc(genderLabel)}</Data></Cell>
          <Cell ss:StyleID="Center"><Data ss:Type="String">${esc(eventType)}</Data></Cell>
        </Row>`;
      });
    });
    return rows;
  };

  // ─────────────────────────────────────────────────
  // SHEET 2 — KEPUTUSAN PEMENANG
  // ─────────────────────────────────────────────────
  const buildSheet2 = () => {
    let rows = '';
    let bil = 1;
    sortedResultKeys.forEach(key => {
      const parts     = key.split('_');
      const yearStr   = parts[parts.length - 2];
      const genderStr = parts[parts.length - 1];
      const eventId   = parts.slice(0, parts.length - 2).join('_');
      const eventDef  = allEvents.find(e => e.id === eventId);
      const eventName = eventDef ? eventDef.name : eventId;
      const isRelay     = eventDef?.type === EventType.RELAY;
      const isTarikTali = eventDef?.id === 'khas_tariktali';
      const yearLabel   = yearStr === '0' ? 'Terbuka' : `Tahun ${yearStr}`;
      const genderLabel = genderStr === 'L' ? 'Lelaki' : genderStr === 'P' ? 'Perempuan' : 'Campuran';

      (results[key] || []).forEach((w, idx) => {
        if (!w) return;
        let pts = 0;
        if (w.customScore !== undefined) {
          pts = w.customScore;
        } else {
          const sys = isTarikTali ? pointsConfig.tarikTali : isRelay ? pointsConfig.relay : pointsConfig.individu;
          pts = sys[idx] || 0;
        }
        const namaDisplay  = w.teamMembers?.length ? w.teamMembers.map(m => m.name).join(', ') : w.name || '-';
        const kelasDisplay = w.teamMembers?.length ? w.teamMembers.map(m => m.className).filter(Boolean).join(', ') : w.className || '-';

        rows += `<Row>
          <Cell ss:StyleID="Center"><Data ss:Type="Number">${bil++}</Data></Cell>
          <Cell ss:StyleID="Bold"><Data ss:Type="String">${esc(eventName)}</Data></Cell>
          <Cell ss:StyleID="Center"><Data ss:Type="String">${esc(yearLabel)}</Data></Cell>
          <Cell ss:StyleID="Center"><Data ss:Type="String">${esc(genderLabel)}</Data></Cell>
          <Cell ss:StyleID="${MEDAL_STYLES[idx] || 'Center'}"><Data ss:Type="String">${esc(MEDAL_LABELS[idx] || `Ke-${idx + 1}`)}</Data></Cell>
          <Cell ss:StyleID="Bold"><Data ss:Type="String">${esc(namaDisplay)}</Data></Cell>
          <Cell><Data ss:Type="String">${esc(kelasDisplay)}</Data></Cell>
          <Cell ss:StyleID="${w.house}"><Data ss:Type="String">${esc(HOUSE_CONFIG[w.house as HouseColor]?.name || w.house)}</Data></Cell>
          <Cell ss:StyleID="Center"><Data ss:Type="Number">${pts}</Data></Cell>
        </Row>`;
      });
    });
    return rows;
  };

  // ─────────────────────────────────────────────────
  // SHEET 3 — MATA RUMAH SUKAN
  // ─────────────────────────────────────────────────
  const buildSheet3 = () => {
    let rows = '';
    sortedHouses.forEach((house, idx) => {
      const s = houseStats[house];
      const rankStyle = idx === 0 ? 'Gold' : idx === 1 ? 'Silver' : idx === 2 ? 'Bronze' : 'Center';
      rows += `<Row>
        <Cell ss:StyleID="${rankStyle}"><Data ss:Type="Number">${idx + 1}</Data></Cell>
        <Cell ss:StyleID="${house}"><Data ss:Type="String">${esc(HOUSE_CONFIG[house as HouseColor]?.name || house)}</Data></Cell>
        <Cell ss:StyleID="Gold"><Data ss:Type="Number">${s.gold}</Data></Cell>
        <Cell ss:StyleID="Silver"><Data ss:Type="Number">${s.silver}</Data></Cell>
        <Cell ss:StyleID="Bronze"><Data ss:Type="Number">${s.bronze}</Data></Cell>
        <Cell ss:StyleID="Center"><Data ss:Type="Number">${s.individu}</Data></Cell>
        <Cell ss:StyleID="Center"><Data ss:Type="Number">${s.relay + s.khas}</Data></Cell>
        <Cell ss:StyleID="${house}"><Data ss:Type="Number">${s.total}</Data></Cell>
      </Row>`;
    });
    // Footer
    rows += `<Row>
      <Cell ss:StyleID="Footer"><Data ss:Type="String">JUMLAH</Data></Cell>
      <Cell ss:StyleID="Footer"><Data ss:Type="String">KESELURUHAN</Data></Cell>
      <Cell ss:StyleID="Footer"><Data ss:Type="Number">${grandGold}</Data></Cell>
      <Cell ss:StyleID="Footer"><Data ss:Type="Number">${grandSilver}</Data></Cell>
      <Cell ss:StyleID="Footer"><Data ss:Type="Number">${grandBronze}</Data></Cell>
      <Cell ss:StyleID="Footer"><Data ss:Type="String">-</Data></Cell>
      <Cell ss:StyleID="Footer"><Data ss:Type="String">-</Data></Cell>
      <Cell ss:StyleID="Footer"><Data ss:Type="Number">${grandTotal}</Data></Cell>
    </Row>`;
    return rows;
  };

  // ─────────────────────────────────────────────────
  // SHEET 4 — RINGKASAN ACARA
  // ─────────────────────────────────────────────────
  const buildSheet4 = () => {
    let rows = '';
    sortedResultKeys.forEach(key => {
      const parts     = key.split('_');
      const yearStr   = parts[parts.length - 2];
      const genderStr = parts[parts.length - 1];
      const eventId   = parts.slice(0, parts.length - 2).join('_');
      const eventDef  = allEvents.find(e => e.id === eventId);
      const eventName   = eventDef ? eventDef.name : eventId;
      const isRelay     = eventDef?.type === EventType.RELAY;
      const isTarikTali = eventDef?.id === 'khas_tariktali';
      const yearLabel   = yearStr === '0' ? 'Terbuka' : `Tahun ${yearStr}`;
      const genderLabel = genderStr === 'L' ? 'Lelaki' : genderStr === 'P' ? 'Perempuan' : 'Campuran';
      const positions   = results[key] || [];
      const isCompleted = positions.length > 0;

      // Mata setiap rumah untuk acara ini
      const acaraPts: Record<string, number> = {};
      houseList.forEach(h => { acaraPts[h] = 0; });
      positions.forEach((w, idx) => {
        if (!w?.house) return;
        let pts = 0;
        if (w.customScore !== undefined) {
          pts = w.customScore;
        } else {
          const sys = isTarikTali ? pointsConfig.tarikTali : isRelay ? pointsConfig.relay : pointsConfig.individu;
          pts = sys[idx] || 0;
        }
        acaraPts[w.house] = (acaraPts[w.house] || 0) + pts;
      });

      rows += `<Row>
        <Cell ss:StyleID="Bold"><Data ss:Type="String">${esc(eventName)}</Data></Cell>
        <Cell ss:StyleID="Center"><Data ss:Type="String">${esc(yearLabel)}</Data></Cell>
        <Cell ss:StyleID="Center"><Data ss:Type="String">${esc(genderLabel)}</Data></Cell>
        <Cell ss:StyleID="${isCompleted ? 'Complete' : 'Pending'}"><Data ss:Type="String">${isCompleted ? 'Selesai' : 'Belum'}</Data></Cell>
        ${houseList.map(h => {
          const pts = acaraPts[h];
          return pts > 0
            ? `<Cell ss:StyleID="${h}"><Data ss:Type="Number">${pts}</Data></Cell>`
            : `<Cell ss:StyleID="Center"><Data ss:Type="String">-</Data></Cell>`;
        }).join('')}
      </Row>`;
    });
    return rows;
  };

  // ─────────────────────────────────────────────────
  // BINA XML WORKBOOK
  // ─────────────────────────────────────────────────
  const titleRow = (colspan: number, text: string) =>
    `<Row><Cell ss:MergeAcross="${colspan}" ss:StyleID="Title"><Data ss:Type="String">${esc(text)}</Data></Cell></Row>`;
  const subtitleRow = (colspan: number, text: string) =>
    `<Row><Cell ss:MergeAcross="${colspan}" ss:StyleID="Header"><Data ss:Type="String">${esc(text)}</Data></Cell></Row>`;
  const emptyRow = (colspan: number) =>
    `<Row><Cell ss:MergeAcross="${colspan}"><Data ss:Type="String"></Data></Cell></Row>`;

  const xlsContent = `<?xml version="1.0" encoding="UTF-8"?>
<?mso-application progid="Excel.Sheet"?>
<Workbook xmlns="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:ss="urn:schemas-microsoft-com:office:spreadsheet"
  xmlns:html="http://www.w3.org/TR/REC-html40">
  <Styles>
    <Style ss:ID="Default"><Font ss:FontName="Calibri" ss:Size="11"/></Style>
    <Style ss:ID="Header"><Font ss:FontName="Calibri" ss:Size="11" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#1E293B" ss:Pattern="Solid"/><Alignment ss:Horizontal="Center" ss:Vertical="Center" ss:WrapText="1"/></Style>
    <Style ss:ID="Title"><Font ss:FontName="Calibri" ss:Size="14" ss:Bold="1" ss:Color="#FFFFFF"/><Interior ss:Color="#0F172A" ss:Pattern="Solid"/></Style>
    <Style ss:ID="Bold"><Font ss:Bold="1"/></Style>
    <Style ss:ID="Center"><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="Gold"><Interior ss:Color="#FEF9C3" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#92400E"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="Silver"><Interior ss:Color="#F1F5F9" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#475569"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="Bronze"><Interior ss:Color="#FFF7ED" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#9A3412"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="MERAH"><Interior ss:Color="#FEE2E2" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#991B1B"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="BIRU"><Interior ss:Color="#DBEAFE" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#1E40AF"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="HIJAU"><Interior ss:Color="#DCFCE7" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#166534"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="KUNING"><Interior ss:Color="#FEF9C3" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#854D0E"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="UNGU"><Interior ss:Color="#F3E8FF" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#6B21A8"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="OREN"><Interior ss:Color="#FFEDD5" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#9A3412"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="Footer"><Interior ss:Color="#1E293B" ss:Pattern="Solid"/><Font ss:Bold="1" ss:Color="#FBB024"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="Complete"><Interior ss:Color="#DCFCE7" ss:Pattern="Solid"/><Font ss:Color="#166534"/><Alignment ss:Horizontal="Center"/></Style>
    <Style ss:ID="Pending"><Interior ss:Color="#FEF9C3" ss:Pattern="Solid"/><Font ss:Color="#92400E"/><Alignment ss:Horizontal="Center"/></Style>
  </Styles>

  <!-- SHEET 1: SENARAI PESERTA -->
  <Worksheet ss:Name="Senarai Peserta">
    <Table ss:DefaultColumnWidth="80">
      <Column ss:Width="40"/>
      <Column ss:Width="160"/>
      <Column ss:Width="100"/>
      <Column ss:Width="80"/>
      <Column ss:Width="140"/>
      <Column ss:Width="80"/>
      <Column ss:Width="80"/>
      <Column ss:Width="80"/>
      ${titleRow(7, 'SK BANDAR SERI PUTRA — KEJOHANAN OLAHRAGA TAHUNAN 2026')}
      ${subtitleRow(7, `SENARAI PESERTA PENUH | Dicetak: ${now}`)}
      ${emptyRow(7)}
      <Row>
        <Cell ss:StyleID="Header"><Data ss:Type="String">BIL</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">NAMA</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">KELAS</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">RUMAH</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">ACARA</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">TAHUN</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">JANTINA</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">JENIS</Data></Cell>
      </Row>
      ${buildSheet1()}
    </Table>
  </Worksheet>

  <!-- SHEET 2: KEPUTUSAN PEMENANG -->
  <Worksheet ss:Name="Keputusan Pemenang">
    <Table ss:DefaultColumnWidth="80">
      <Column ss:Width="40"/>
      <Column ss:Width="140"/>
      <Column ss:Width="80"/>
      <Column ss:Width="80"/>
      <Column ss:Width="90"/>
      <Column ss:Width="180"/>
      <Column ss:Width="120"/>
      <Column ss:Width="80"/>
      <Column ss:Width="60"/>
      ${titleRow(8, 'SK BANDAR SERI PUTRA — KEJOHANAN OLAHRAGA TAHUNAN 2026')}
      ${subtitleRow(8, `KEPUTUSAN PEMENANG | Dicetak: ${now}`)}
      ${emptyRow(8)}
      <Row>
        <Cell ss:StyleID="Header"><Data ss:Type="String">BIL</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">ACARA</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">TAHUN</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">JANTINA</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">TEMPAT</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">NAMA / PASUKAN</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">KELAS</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">RUMAH</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">MATA</Data></Cell>
      </Row>
      ${buildSheet2()}
    </Table>
  </Worksheet>

  <!-- SHEET 3: MATA RUMAH SUKAN -->
  <Worksheet ss:Name="Mata Rumah Sukan">
    <Table ss:DefaultColumnWidth="100">
      <Column ss:Width="80"/>
      <Column ss:Width="120"/>
      <Column ss:Width="80"/>
      <Column ss:Width="80"/>
      <Column ss:Width="80"/>
      <Column ss:Width="120"/>
      <Column ss:Width="120"/>
      <Column ss:Width="120"/>
      ${titleRow(7, 'SK BANDAR SERI PUTRA — KEJOHANAN OLAHRAGA TAHUNAN 2026')}
      ${subtitleRow(7, `KEDUDUKAN MATA RUMAH SUKAN | Dicetak: ${now}`)}
      ${emptyRow(7)}
      <Row>
        <Cell ss:StyleID="Header"><Data ss:Type="String">KEDUDUKAN</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">RUMAH SUKAN</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">EMAS</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">PERAK</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">GANGSA</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">MATA INDIVIDU</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">MATA RELAY/KHAS</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">JUMLAH MATA</Data></Cell>
      </Row>
      ${buildSheet3()}
    </Table>
  </Worksheet>

  <!-- SHEET 4: RINGKASAN ACARA -->
  <Worksheet ss:Name="Ringkasan Acara">
    <Table ss:DefaultColumnWidth="80">
      <Column ss:Width="140"/>
      <Column ss:Width="80"/>
      <Column ss:Width="80"/>
      <Column ss:Width="90"/>
      ${houseList.map(() => '<Column ss:Width="70"/>').join('')}
      ${titleRow(3 + houseList.length, 'SK BANDAR SERI PUTRA — KEJOHANAN OLAHRAGA TAHUNAN 2026')}
      ${subtitleRow(3 + houseList.length, `RINGKASAN MATA SETIAP ACARA | Dicetak: ${now}`)}
      ${emptyRow(3 + houseList.length)}
      <Row>
        <Cell ss:StyleID="Header"><Data ss:Type="String">ACARA</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">TAHUN</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">JANTINA</Data></Cell>
        <Cell ss:StyleID="Header"><Data ss:Type="String">STATUS</Data></Cell>
        ${houseList.map(h => `<Cell ss:StyleID="${h}"><Data ss:Type="String">${esc(HOUSE_CONFIG[h as HouseColor]?.name || h)}</Data></Cell>`).join('')}
      </Row>
      ${buildSheet4()}
    </Table>
  </Worksheet>

</Workbook>`;

  // ── Download ──
  const blob = new Blob([xlsContent], { type: 'application/vnd.ms-excel;charset=utf-8;' });
  const url  = URL.createObjectURL(blob);
  const a    = document.createElement('a');
  a.href     = url;
  a.download = `Backup_Sukan_SKBSP_${dateStr}.xls`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

// ── MAIN COMPONENT ────────────────────────────────────────────────────────────
const Settings: React.FC<SettingsProps> = ({
  pointsConfig, onUpdatePoints, eventLimits, onUpdateEventLimits,
  registrations, onUpdateRegistration, onBulkRegistration,
  results, onSaveResult, onClearData, stats
}) => {
  const [activeSubTab, setActiveSubTab] = useState<AdminTab>('registration');
  const [localConfig, setLocalConfig]   = useState<PointsConfig>(pointsConfig);
  const [isSaved, setIsSaved]           = useState(false);
  const [isExporting, setIsExporting]   = useState(false);

  useEffect(() => { setLocalConfig(pointsConfig); }, [pointsConfig]);

  const handleChange = (type: keyof PointsConfig, index: number, value: string) => {
    const numValue = parseInt(value) || 0;
    setLocalConfig(prev => { const a = [...prev[type]]; a[index] = numValue; return { ...prev, [type]: a }; });
    setIsSaved(false);
  };

  const handleSavePoints = () => {
    onUpdatePoints(localConfig);
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2000);
  };

  const handleResetPoints = () => {
    if (confirm('Adakah anda pasti mahu mengembalikan markah kepada asal?')) {
      const def = { individu: POINTS_INDIVIDUAL, relay: POINTS_RELAY, tarikTali: POINTS_TARIK_TALI };
      setLocalConfig(def);
      onUpdatePoints(def);
    }
  };

  const [localLimits, setLocalLimits]     = useState<EventLimitsConfig>(eventLimits);
  const [isLimitsSaved, setIsLimitsSaved] = useState(false);
  useEffect(() => { setLocalLimits(eventLimits); }, [eventLimits]);

  const handleLimitsChange = (field: keyof EventLimitsConfig, value: string) => {
    setLocalLimits(prev => ({ ...prev, [field]: parseInt(value) || 0 }));
    setIsLimitsSaved(false);
  };
  const handleSaveLimits = () => {
    onUpdateEventLimits(localLimits);
    setIsLimitsSaved(true);
    setTimeout(() => setIsLimitsSaved(false), 2000);
  };

  const handleExport = () => {
    setIsExporting(true);
    setTimeout(() => { exportToExcel(registrations, results, pointsConfig); setIsExporting(false); }, 300);
  };

  // ── Violations (had acara) ──
  const violations = React.useMemo(() => {
    const allEvts = [...EVENTS_TAHAP_1, ...EVENTS_TAHAP_2, ...EVENTS_TERBUKA];
    const map = new Map<string, { name:string; className:string; house:string; individualCount:number; relayCount:number; events:string[] }>();
    Object.entries(registrations).forEach(([key, participants]) => {
      const parts = key.split('_');
      const house = parts[0]; const eventId = parts.slice(3).join('_');
      const eventDef = allEvts.find(e => e.id === eventId);
      if (!eventDef) return;
      (participants as Participant[]).forEach(p => {
        if (!p?.name) return;
        const k = `${p.name.toLowerCase().trim()}_${house}`;
        if (!map.has(k)) map.set(k, { name:p.name, className:p.className, house, individualCount:0, relayCount:0, events:[] });
        else {
          const s = map.get(k)!;
          if (p.className && s.className && !s.className.includes(p.className)) s.className += ` / ${p.className}`;
          else if (!s.className && p.className) s.className = p.className;
        }
        const s = map.get(k)!;
        s.events.push(eventDef.name);
        if (eventDef.type === EventType.INDIVIDU) s.individualCount++;
        else if (eventDef.type === EventType.RELAY) s.relayCount++;
      });
    });
    return Array.from(map.values()).filter(s => s.individualCount > eventLimits.maxIndividual || s.relayCount > eventLimits.maxRelay);
  }, [registrations, eventLimits]);

  // ── Data conflicts ──
  const dataConflicts = React.useMemo(() => {
    const allEvts = [...EVENTS_TAHAP_1, ...EVENTS_TAHAP_2, ...EVENTS_TERBUKA];
    const map = new Map<string, Array<{ house:string; year:number; gender:string; eventName:string; className:string; rawKey:string }>>();
    Object.entries(registrations).forEach(([key, participants]) => {
      const parts = key.split('_');
      const house = parts[0]; const year = parseInt(parts[1]); const gender = parts[2];
      const eventId = parts.slice(3).join('_');
      const eventDef = allEvts.find(e => e.id === eventId);
      if (!eventDef) return;
      (participants as Participant[]).forEach(p => {
        if (!p?.name) return;
        const n = p.name.toLowerCase().trim();
        if (!map.has(n)) map.set(n, []);
        map.get(n)!.push({ house, year, gender, eventName: eventDef.name, className: p.className, rawKey: key });
      });
    });
    const conflicts: Array<{ name:string; issues:string[]; records:any[] }> = [];
    map.forEach((records, name) => {
      if (records.length <= 1) return;
      const issues: string[] = [];
      const houses  = new Set(records.map(r => r.house));
      const classes  = new Set(records.map(r => r.className?.toLowerCase().trim()));
      if (houses.size > 1)  issues.push(`Berbeza Rumah Sukan (${Array.from(houses).join(', ')})`);
      if (classes.size > 1) issues.push(`Berbeza Kelas (${Array.from(new Set(records.map(r => r.className))).join(', ')})`);
      const evCounts = new Map<string, number>();
      records.forEach(r => { const k = `${r.eventName} (Tahun ${r.year} ${r.gender})`; evCounts.set(k, (evCounts.get(k) || 0) + 1); });
      evCounts.forEach((cnt, k) => { if (cnt > 1) issues.push(`Didaftar ${cnt} kali: ${k}`); });
      if (issues.length > 0) {
        const originalName = registrations[records[0].rawKey]?.find(p => p.name?.toLowerCase().trim() === name)?.name || name;
        conflicts.push({ name: originalName, issues, records });
      }
    });
    return conflicts;
  }, [registrations]);

  // ── Stats untuk backup ──
  const totalPeserta = React.useMemo(() => {
    const names = new Set<string>();
    Object.entries(registrations).forEach(([key, ps]) => {
      const house = key.split('_')[0];
      (ps as Participant[]).forEach(p => { if (p?.name) names.add(`${p.name.toLowerCase().trim()}_${house}`); });
    });
    return names.size;
  }, [registrations]);
  const totalAcara       = Object.keys(results).length;
  const totalPendaftaran = Object.values(registrations).reduce((a: number, b: any) => a + (Array.isArray(b) ? b.length : 0), 0);

  const renderPointsInputs = (type: keyof PointsConfig, title: string, icon: React.ReactNode) => (
    <div className="bg-white p-6 rounded-xl shadow-sm border border-gray-200 mb-6">
      <div className="flex items-center gap-3 mb-4">
        <div className={`p-2 rounded-lg ${type==='individu'?'bg-blue-100 text-blue-600':type==='relay'?'bg-purple-100 text-purple-600':'bg-orange-100 text-orange-600'}`}>{icon}</div>
        <h3 className="text-lg font-bold text-gray-800">{title}</h3>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
        {[0,1,2,3,4,5].map(i => (
          <div key={i} className="flex flex-col">
            <label className="text-xs font-bold text-gray-500 uppercase mb-1">
              Tempat Ke-{i+1}{i<3&&<span className="ml-1 text-yellow-500">★</span>}
            </label>
            <input type="number" min="0" value={localConfig[type]?.[i]||0}
              onChange={e=>handleChange(type,i,e.target.value)}
              className="border border-gray-300 rounded-lg p-3 text-center text-lg font-bold focus:ring-2 focus:ring-blue-500 outline-none"/>
          </div>
        ))}
      </div>
    </div>
  );

  const houseColor = (house: string) =>
    house==='MERAH'?'bg-red-100 text-red-700':house==='BIRU'?'bg-blue-100 text-blue-700':
    house==='HIJAU'?'bg-green-100 text-green-700':house==='KUNING'?'bg-yellow-100 text-yellow-700':
    house==='UNGU'?'bg-purple-100 text-purple-700':'bg-orange-100 text-orange-700';

  const houseDot = (house: string) =>
    house==='MERAH'?'bg-red-500':house==='BIRU'?'bg-blue-500':house==='HIJAU'?'bg-green-500':
    house==='KUNING'?'bg-yellow-400':house==='UNGU'?'bg-purple-500':'bg-orange-500';

  return (
    <div className="max-w-7xl mx-auto p-4 md:p-6 min-h-screen">
      <div className="flex flex-col lg:flex-row gap-6">

        {/* Sidebar */}
        <div className="w-full lg:w-64 flex-shrink-0">
          <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden sticky top-24">
            <div className="p-4 bg-slate-900 text-white">
              <h2 className="text-lg font-bold flex items-center gap-2"><SettingsIcon className="w-5 h-5"/> Panel Admin</h2>
              <p className="text-xs text-slate-400 mt-1">Pengurusan data & sistem</p>
            </div>
            <nav className="p-2 space-y-1">
              {[
                { id:'registration', icon:<ClipboardList className="w-5 h-5"/>, label:'Pendaftaran (Manual)' },
                { id:'import',       icon:<FileSpreadsheet className="w-5 h-5"/>, label:'Import CSV (Pukal)' },
                { id:'results_entry',icon:<Trophy className="w-5 h-5"/>,        label:'Masuk Keputusan' },
              ].map(tab=>(
                <button key={tab.id} onClick={()=>setActiveSubTab(tab.id as AdminTab)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-bold rounded-lg transition-colors ${activeSubTab===tab.id?'bg-blue-50 text-blue-700':'text-gray-600 hover:bg-gray-50'}`}>
                  {tab.icon}{tab.label}
                </button>
              ))}
              <div className="h-px bg-gray-200 my-2 mx-4"/>
              {[
                { id:'config', icon:<LayoutGrid className="w-5 h-5"/>, label:'Sistem Mata' },
                { id:'limits', icon:<ShieldAlert className="w-5 h-5"/>, label:'Had Acara Murid' },
              ].map(tab=>(
                <button key={tab.id} onClick={()=>setActiveSubTab(tab.id as AdminTab)}
                  className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-bold rounded-lg transition-colors ${activeSubTab===tab.id?'bg-blue-50 text-blue-700':'text-gray-600 hover:bg-gray-50'}`}>
                  {tab.icon}{tab.label}
                </button>
              ))}
              <div className="h-px bg-gray-200 my-2 mx-4"/>
              <button onClick={()=>setActiveSubTab('backup')}
                className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-bold rounded-lg transition-colors ${activeSubTab==='backup'?'bg-green-50 text-green-700':'text-gray-600 hover:bg-green-50 hover:text-green-600'}`}>
                <Download className="w-5 h-5"/> Backup Excel
              </button>
              <button onClick={()=>setActiveSubTab('system')}
                className={`w-full flex items-center gap-3 px-4 py-3 text-sm font-bold rounded-lg transition-colors ${activeSubTab==='system'?'bg-red-50 text-red-700':'text-gray-600 hover:bg-red-50 hover:text-red-600'}`}>
                <Database className="w-5 h-5"/> Pengurusan Data
              </button>
            </nav>
          </div>
        </div>

        {/* Main Content */}
        <div className="flex-1">
          {activeSubTab==='registration'  && <div className="animate-fadeIn"><RegistrationForm registrations={registrations} onUpdateRegistration={onUpdateRegistration}/></div>}
          {activeSubTab==='import'        && <div className="animate-fadeIn"><CsvImport onBulkRegistration={onBulkRegistration}/></div>}
          {activeSubTab==='results_entry' && <div className="animate-fadeIn"><ResultsEntry existingResults={results} registrations={registrations} onSaveResult={onSaveResult} stats={stats} pointsConfig={pointsConfig}/></div>}

          {/* BACKUP EXCEL */}
          {activeSubTab==='backup'&&(
            <div className="animate-fadeIn space-y-6">
              <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden">
                <div className="p-6 bg-slate-900 text-white">
                  <h2 className="text-xl font-bold flex items-center gap-2"><Download className="w-6 h-6 text-green-400"/> Backup Data ke Excel</h2>
                  <p className="text-slate-400 text-sm mt-1">Export semua data sistem ke dalam fail Excel (.xls)</p>
                </div>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 p-6 bg-gray-50 border-b border-gray-200">
                  {[
                    { label:'Jumlah Murid',    value:totalPeserta,     color:'blue',   icon:'👤' },
                    { label:'Rekod Daftar',    value:totalPendaftaran, color:'purple', icon:'📋' },
                    { label:'Acara Selesai',   value:totalAcara,       color:'green',  icon:'🏆' },
                    { label:'Sheet Excel',     value:4,                color:'orange', icon:'📊' },
                  ].map(s=>(
                    <div key={s.label} className={`bg-${s.color}-50 border border-${s.color}-200 rounded-xl p-4 text-center`}>
                      <div className="text-2xl mb-1">{s.icon}</div>
                      <div className={`text-2xl font-black text-${s.color}-700`}>{s.value}</div>
                      <div className={`text-xs font-bold text-${s.color}-600 uppercase tracking-wider`}>{s.label}</div>
                    </div>
                  ))}
                </div>
                <div className="p-6 space-y-4">
                  <h3 className="font-black text-gray-800 text-lg">📁 Kandungan Fail Excel:</h3>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {[
                      { sheet:'Sheet 1', name:'Senarai Peserta',     desc:'Nama, kelas, rumah, acara, tahun, jantina',          color:'blue',   icon:'👥' },
                      { sheet:'Sheet 2', name:'Keputusan Pemenang',  desc:'Tempat 1-6, nama pemenang, rumah, dan mata',         color:'yellow', icon:'🏅' },
                      { sheet:'Sheet 3', name:'Mata Rumah Sukan',    desc:'Kedudukan, jumlah pingat dan mata setiap rumah',     color:'green',  icon:'📊' },
                      { sheet:'Sheet 4', name:'Ringkasan Acara',     desc:'Mata setiap rumah untuk setiap acara',              color:'purple', icon:'📋' },
                    ].map(s=>(
                      <div key={s.sheet} className={`flex gap-3 p-4 bg-${s.color}-50 border border-${s.color}-200 rounded-xl`}>
                        <div className="text-2xl flex-shrink-0">{s.icon}</div>
                        <div>
                          <div className={`font-black text-${s.color}-800 text-sm`}>{s.sheet}: {s.name}</div>
                          <div className="text-xs text-gray-600 mt-0.5">{s.desc}</div>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
                <div className="p-6 border-t border-gray-200 bg-green-50">
                  <div className="flex flex-col md:flex-row items-center justify-between gap-4">
                    <div>
                      <div className="font-bold text-green-800">Sedia untuk diexport!</div>
                      <div className="text-sm text-green-700">Fail: <code className="bg-green-100 px-1 rounded">Backup_Sukan_SKBSP_{new Date().toISOString().slice(0,10)}.xls</code></div>
                    </div>
                    <button onClick={handleExport} disabled={isExporting}
                      className={`flex items-center gap-3 px-8 py-4 rounded-xl font-black text-lg text-white shadow-xl transition-all transform hover:-translate-y-1 ${isExporting?'bg-gray-400 cursor-wait':'bg-green-600 hover:bg-green-700'}`}>
                      <Download className="w-6 h-6"/>
                      {isExporting?'Menjana...':'Export Excel Sekarang'}
                    </button>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* SISTEM MATA */}
          {activeSubTab==='config'&&(
            <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden animate-fadeIn">
              <div className="p-6 border-b border-gray-200 bg-slate-50 flex justify-between items-center">
                <div>
                  <h2 className="text-xl font-bold text-gray-900">Konfigurasi Sistem Mata</h2>
                  <p className="text-sm text-gray-500">Tetapkan markah bagi setiap kedudukan.</p>
                </div>
                <button onClick={handleResetPoints} className="text-sm flex items-center gap-2 text-red-500 hover:text-red-700 font-medium">
                  <RotateCcw className="w-4 h-4"/> Reset Asal
                </button>
              </div>
              <div className="p-6 bg-gray-50">
                {renderPointsInputs('individu', 'Acara Individu', <Award className="w-6 h-6"/>)}
                {renderPointsInputs('relay', 'Acara Relay (Berpasukan)', <Users className="w-6 h-6"/>)}
                {renderPointsInputs('tarikTali', 'Acara Tarik Tali', <Anchor className="w-6 h-6"/>)}
                <div className="flex justify-end pt-4">
                  <button onClick={handleSavePoints}
                    className={`flex items-center px-8 py-3 rounded-lg text-white font-bold text-lg shadow-lg transition-all transform hover:-translate-y-1 ${isSaved?'bg-green-600':'bg-slate-900 hover:bg-slate-800'}`}>
                    <Save className="w-5 h-5 mr-2"/>{isSaved?'Disimpan!':'Simpan Perubahan'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* HAD ACARA */}
          {activeSubTab==='limits'&&(
            <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden animate-fadeIn">
              <div className="p-6 border-b border-gray-200 bg-slate-50">
                <h2 className="text-xl font-bold text-gray-900">Tetapan Had Acara Murid</h2>
                <p className="text-sm text-gray-500">Tetapkan bilangan maksimum acara yang boleh disertai.</p>
              </div>
              <div className="p-6 bg-white border-b border-gray-200">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div className="flex flex-col">
                    <label className="text-sm font-bold text-gray-700 mb-2">Had Maksimum Acara Individu</label>
                    <input type="number" min="0" value={localLimits.maxIndividual} onChange={e=>handleLimitsChange('maxIndividual',e.target.value)}
                      className="border border-gray-300 rounded-lg p-3 text-lg font-bold focus:ring-2 focus:ring-blue-500 outline-none"/>
                    <p className="text-xs text-gray-500 mt-1">Contoh: 2 atau 3 acara individu seorang.</p>
                  </div>
                  <div className="flex flex-col">
                    <label className="text-sm font-bold text-gray-700 mb-2">Had Maksimum Acara Kumpulan (Relay)</label>
                    <input type="number" min="0" value={localLimits.maxRelay} onChange={e=>handleLimitsChange('maxRelay',e.target.value)}
                      className="border border-gray-300 rounded-lg p-3 text-lg font-bold focus:ring-2 focus:ring-blue-500 outline-none"/>
                    <p className="text-xs text-gray-500 mt-1">Contoh: 1 atau 2 acara kumpulan seorang.</p>
                  </div>
                </div>
                <div className="flex justify-end pt-6">
                  <button onClick={handleSaveLimits}
                    className={`flex items-center px-6 py-2 rounded-lg text-white font-bold shadow-md transition-all ${isLimitsSaved?'bg-green-600':'bg-blue-600 hover:bg-blue-700'}`}>
                    <Save className="w-4 h-4 mr-2"/>{isLimitsSaved?'Disimpan!':'Simpan Tetapan'}
                  </button>
                </div>
              </div>
              <div className="p-6 bg-gray-50">
                <h3 className="text-lg font-bold text-red-700 flex items-center gap-2 mb-4"><AlertTriangle className="w-5 h-5"/> Senarai Pelanggaran Had Acara</h3>
                {violations.length===0?(
                  <div className="bg-green-50 text-green-700 p-4 rounded-lg border border-green-200 flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"/>
                    <p className="font-medium">Tiada murid yang melebihi had acara yang ditetapkan.</p>
                  </div>
                ):(
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse bg-white rounded-lg overflow-hidden shadow-sm">
                      <thead className="bg-red-50 text-red-800 text-sm">
                        <tr><th className="p-3 font-bold">Nama</th><th className="p-3 font-bold">Kelas</th><th className="p-3 font-bold">Rumah</th><th className="p-3 font-bold text-center">Individu</th><th className="p-3 font-bold text-center">Kumpulan</th><th className="p-3 font-bold">Acara</th></tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 text-sm">
                        {violations.map((v,i)=>(
                          <tr key={i} className="hover:bg-red-50/50">
                            <td className="p-3 font-medium text-gray-900">{v.name}</td>
                            <td className="p-3 text-gray-600">{v.className}</td>
                            <td className="p-3"><span className={`px-2 py-1 rounded text-xs font-bold ${houseColor(v.house)}`}>{v.house}</span></td>
                            <td className="p-3 text-center"><span className={`font-bold ${v.individualCount>eventLimits.maxIndividual?'text-red-600':'text-gray-600'}`}>{v.individualCount}</span><span className="text-gray-400 text-xs ml-1">/ {eventLimits.maxIndividual}</span></td>
                            <td className="p-3 text-center"><span className={`font-bold ${v.relayCount>eventLimits.maxRelay?'text-red-600':'text-gray-600'}`}>{v.relayCount}</span><span className="text-gray-400 text-xs ml-1">/ {eventLimits.maxRelay}</span></td>
                            <td className="p-3 text-gray-600 text-xs">{v.events.join(', ')}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* PENGURUSAN DATA */}
          {activeSubTab==='system'&&(
            <div className="bg-white rounded-xl shadow-lg border border-gray-200 overflow-hidden animate-fadeIn flex flex-col gap-6">
              <div className="p-6 border-b border-gray-200 bg-slate-50">
                <h2 className="text-xl font-bold text-gray-900 flex items-center gap-2"><Database className="w-6 h-6"/> Pengurusan Data</h2>
                <p className="text-sm text-gray-500">Semak ralat data dan urus pangkalan data sistem.</p>
              </div>
              <div className="p-6 bg-white">
                <h3 className="text-lg font-bold text-orange-700 flex items-center gap-2 mb-4"><AlertTriangle className="w-5 h-5"/> Semakan Data Bertindan (Konflik)</h3>
                <p className="text-sm text-gray-600 mb-4">Sistem menyemak jika terdapat murid yang didaftarkan dalam pelbagai rumah sukan, kelas yang berbeza, atau didaftarkan berulang kali dalam acara yang sama.</p>
                {dataConflicts.length===0?(
                  <div className="bg-green-50 text-green-700 p-4 rounded-lg border border-green-200 flex items-center gap-3">
                    <div className="w-2 h-2 bg-green-500 rounded-full animate-pulse"/>
                    <p className="font-medium">Tiada data bertindan atau konflik dikesan.</p>
                  </div>
                ):(
                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse bg-white rounded-lg overflow-hidden shadow-sm border border-orange-100">
                      <thead className="bg-orange-50 text-orange-800 text-sm">
                        <tr><th className="p-3 font-bold">Nama</th><th className="p-3 font-bold">Isu</th><th className="p-3 font-bold">Butiran</th></tr>
                      </thead>
                      <tbody className="divide-y divide-orange-100 text-sm">
                        {dataConflicts.map((c,i)=>(
                          <tr key={i} className="hover:bg-orange-50/30">
                            <td className="p-3 font-bold text-gray-900 align-top">{c.name}</td>
                            <td className="p-3 align-top"><ul className="list-disc list-inside text-red-600 font-medium text-xs space-y-1">{c.issues.map((iss,ii)=><li key={ii}>{iss}</li>)}</ul></td>
                            <td className="p-3 align-top">
                              <div className="flex flex-col gap-1">
                                {c.records.map((r,ri)=>(
                                  <div key={ri} className="text-xs text-gray-600 bg-gray-50 p-1.5 rounded border border-gray-100">
                                    <span className={`inline-block w-2 h-2 rounded-full mr-1 ${houseDot(r.house)}`}/>
                                    <strong>{r.house}</strong> | {r.className} | {r.eventName} (Thn {r.year} {r.gender})
                                  </div>
                                ))}
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
              <div className="p-6 border-t border-gray-200 bg-red-50">
                <h3 className="font-bold text-red-900 text-lg mb-4 flex items-center gap-2"><Trash2 className="w-5 h-5"/> Pemadaman Data (Zon Kritikal)</h3>
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                  {/* PESERTA */}
                  <div className="bg-white border-2 border-orange-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                    <h4 className="font-bold text-orange-800 text-base mb-2">Padam Data Peserta</h4>
                    <p className="text-gray-600 text-xs mb-4 min-h-[48px]">
                      Hanya akan memadam <strong>semua rekod pendaftaran peserta</strong>. Acara, rumah sukan dan keputusan markah dikekalkan.
                      <br /><strong className="text-red-600 mt-1 inline-block">PERINGATAN: Tindakan ini tidak boleh diundur.</strong>
                    </p>
                    <ResetButton type="participants" label="Padam Peserta" confirmLabel="Sahkan Padam Peserta" color="orange" onConfirm={() => onClearData('participants')} />
                  </div>
                  
                  {/* KEPUTUSAN */}
                  <div className="bg-white border-2 border-red-200 rounded-xl p-5 shadow-sm hover:shadow-md transition-shadow">
                    <h4 className="font-bold text-red-800 text-base mb-2">Padam Data Keputusan</h4>
                    <p className="text-gray-600 text-xs mb-4 min-h-[48px]">
                      Hanya akan memadam <strong>semua rekod dan pemenang</strong> acara. Senarai peserta akan dikekalkan dan markah kembali ke 0.
                      <br /><strong className="text-red-600 mt-1 inline-block">PERINGATAN: Tindakan ini tidak boleh diundur.</strong>
                    </p>
                    <ResetButton type="results" label="Padam Keputusan" confirmLabel="Sahkan Padam Keputusan" color="red" onConfirm={() => onClearData('results')} />
                  </div>
                  
                  {/* KESELURUHAN */}
                  <div className="bg-slate-900 border-2 border-red-600 rounded-xl p-5 shadow-lg">
                    <h4 className="font-bold text-white text-base mb-2 flex items-center gap-2"><ShieldAlert className="w-4 h-4 text-red-500" /> Padam Semua</h4>
                    <p className="text-slate-300 text-xs mb-4 min-h-[48px]">
                      Tindakan ini akan memadamkan <strong>SEMUA</strong> data peserta dan keputusan. Data tidak boleh dikembalikan lagi.
                      <br /><strong className="text-red-400 mt-1 inline-block">PERINGATAN: PADAM SEMUA DATA.</strong>
                    </p>
                    <ResetButton type="all" label="Padam Semua Data" confirmLabel="YA, PADAM SEMUA DATA!" color="red-dark" onConfirm={() => onClearData('all')} />
                  </div>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

const ResetButton = ({ onConfirm, type, label, confirmLabel, color }: { onConfirm: () => void, type: string, label: string, confirmLabel: string, color: 'orange' | 'red' | 'red-dark' }) => {
  const [step, setStep] = useState<'idle'|'confirm'>('idle');
  
  useEffect(() => {
    if (step==='confirm') { const t = setTimeout(()=>setStep('idle'), 3000); return ()=>clearTimeout(t); }
  }, [step]);
  
  const getStyle = (isConfirm: boolean) => {
    switch (color) {
      case 'orange': return isConfirm ? 'bg-orange-800 hover:bg-orange-900 text-white animate-pulse' : 'bg-orange-100 hover:bg-orange-200 text-orange-700 border border-orange-300';
      case 'red': return isConfirm ? 'bg-red-800 hover:bg-red-900 text-white animate-pulse' : 'bg-red-100 hover:bg-red-200 text-red-700 border border-red-300';
      case 'red-dark': return isConfirm ? 'bg-red-600 hover:bg-red-700 text-white shadow-[0_0_15px_rgba(220,38,38,0.5)] animate-pulse' : 'bg-red-900/50 hover:bg-red-800 text-red-200 border border-red-700';
      default: return '';
    }
  };

  if (step==='confirm') return (
    <button type="button" onClick={onConfirm}
      className={`w-full font-bold py-2.5 px-4 rounded-lg flex justify-center items-center gap-2 text-sm transition-all ${getStyle(true)}`}>
      <AlertTriangle className="w-4 h-4"/> {confirmLabel}
    </button>
  );
  
  return (
    <button type="button" onClick={()=>setStep('confirm')}
      className={`w-full font-bold py-2.5 px-4 rounded-lg flex justify-center items-center gap-2 text-sm transition-transform transform active:scale-95 ${getStyle(false)}`}>
      <Trash2 className="w-4 h-4"/> {label}
    </button>
  );
};

export default Settings;
