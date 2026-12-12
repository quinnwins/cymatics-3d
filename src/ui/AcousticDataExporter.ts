import type { VocalBiomarkerReport } from '../math/VoiceBiometricsPhysics';

export type ExportFormat = 'json' | 'md' | 'csv';

export function voiceSnapshot(report: VocalBiomarkerReport, live: boolean) {
  // Only include the acoustic readings shown in Voice Studio. In particular,
  // keep internal profile labels and simulated medical classifications out.
  const [formant1Hz, formant2Hz, formant3Hz] = report.formantsHz;
  return {
    studio: 'voice',
    timestampUtc: new Date().toISOString(),
    source: live ? 'Microphone' : 'Simulated voice',
    pitchHz: report.f0Hz,
    pitchConfidence: report.pitchConfidence,
    jitterPercent: report.jitterPercent,
    shimmerPercent: report.shimmerPercent,
    harmonicsToNoiseDb: report.hnrDb,
    cepstralPeakDb: report.cppDb,
    formant1Hz, formant2Hz, formant3Hz,
  };
}

function label(key: string): string {
  return key.replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/^(.)/, first => first.toUpperCase())
    .replace(/Db$/, '(dB)').replace(/ Hz$/, ' (Hz)').replace(/ Ms$/, ' (ms)')
    .replace(/Utc$/, '(UTC)').replace(/Percent$/, '(%)');
}

function rows(record: object): string[] {
  return Object.entries(record).flatMap(([key, value]) => {
    if (value == null) return [];
    if (typeof value === 'object') return [`\n## ${label(key)}\n`, ...rows(value)];
    const display = typeof value === 'boolean' ? (value ? 'On' : 'Off')
      : typeof value === 'number' ? Number(value.toFixed(3)) : value;
    return [`- **${label(key)}**  ${display}`];
  });
}

export function summary(record: object): string {
  return `# SoundForm 3D\n\n${rows(record).join('\n')}\n`;
}

// The voice CSV contains only numbers and the fixed labels constructed above.
export function voiceCSV(record: ReturnType<typeof voiceSnapshot>): string {
  return `${Object.keys(record).join(',')}\r\n${Object.values(record).join(',')}\r\n`;
}

export function saveData(name: string, format: ExportFormat, content: string): void {
  const types = { md: 'text/markdown', json: 'application/json', csv: 'text/csv' };
  const link = document.createElement('a');
  const blob = new Blob([content], { type: types[format] });
  link.href = URL.createObjectURL(blob);
  link.download = `soundform-${name}-${Date.now()}.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
