import { describe, it, expect } from 'vitest';
import { voiceSnapshot, voiceCSV, summary } from './AcousticDataExporter';

describe('SoundForm downloads', () => {
  const reading: Parameters<typeof voiceSnapshot>[0] = {
    f0Hz: 220.5,
    pitchConfidence: 0.95,
    jitterPercent: 0.32,
    jitterRapPercent: 0.18,
    jitterPpq5Percent: 0.22,
    shimmerPercent: 1.45,
    shimmerDb: 0.12,
    shimmerApq11Percent: 1.1,
    hnrDb: 24.5,
    cppDb: 15.2,
    formantsHz: [500, 1500, 2500, 3500],
    fcr: 0.98,
    vocalTractRadiiCm: [0.8, 0.9, 1.1, 1.2],
    tremorFreqHz: 0,
    tremorDepthPercent: 0,
    diagnosticHallmarks: ['internal label'],
    healthStatus: 'pristine' as const,
    soundMedicinePrescription: {
      baseToneHz: 220,
      binauralBeatHz: 10,
      harmonicOvertones: [220, 440],
      isochronicPulseRateHz: 5,
      prescriptionTitle: 'Harmonic Calibration',
    },
  };

  it('exports acoustic data without diagnostic classifications or prescriptions', () => {
    const record = voiceSnapshot(reading, true);
    expect(record.source).toBe('Microphone');
    expect(record.pitchHz).toBe(220.5);
    expect(record.harmonicsToNoiseDb).toBe(24.5);
    for (const data of [JSON.stringify(record), voiceCSV(record), summary(record)]) {
      expect(data).not.toContain('pristine');
      expect(data).not.toContain('internal label');
      expect(data).not.toContain('Harmonic Calibration');
    }
  });

  it('labels simulated readings as simulated in every format', () => {
    const sample = voiceSnapshot(reading, false);
    expect(sample.source).toBe('Simulated voice');
    expect(voiceCSV(sample)).toContain(sample.source);
    expect(summary(sample)).toContain(sample.source);
  });
});
