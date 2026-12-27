export function microphoneLevel(samples) {
  const rms = Math.sqrt(samples.reduce((sum, sample) => sum + sample * sample, 0) / (samples.length || 1));
  const db = rms > 0 ? 20 * Math.log10(rms) : -Infinity;
  return {
    value: Math.max(0, Math.min(1, (db + 90) / 90)),
    text: !Number.isFinite(db) || db < -90 ? "Kein messbares Signal" : `${db < -50 ? "Sehr leises Signal" : "Signal vorhanden"} · ${Math.round(db)} dBFS`,
  };
}
