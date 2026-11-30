import React, { useMemo, useState } from 'react';
import type { Lang } from '../../i18n';
import type { SimStateSnapshot, VirtualPacketEvent } from '../../types/simulator';

export interface BusSnifferPanelProps {
  snapshot: SimStateSnapshot | null;
  lang: Lang;
}

export const BusSnifferPanel: React.FC<BusSnifferPanelProps> = ({ snapshot, lang }) => {
  const [mediumFilter, setMediumFilter] = useState<'all' | VirtualPacketEvent['medium']>('all');

  const scannedSet = useMemo(() => {
    const s = new Set<number>();
    if (snapshot) {
      snapshot.mcuTelemetry.forEach((tel) => {
        for (const a of tel.i2cScanAddrs) s.add(a);
      });
    }
    return s;
  }, [snapshot]);

  const packets = useMemo(() => {
    const list = snapshot?.virtualPackets ?? [];
    const filtered = mediumFilter === 'all' ? list : list.filter((p) => p.medium === mediumFilter);
    return filtered.slice(-80).reverse();
  }, [snapshot?.virtualPackets, mediumFilter]);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', height: '100%', overflow: 'auto' }}>
      <div className="wb-section-head" style={{ padding: '5px 8px' }}>
        <span>{lang === 'tr' ? 'I2C 7-Bit Bus Tarayıcı (0x08–0x77)' : 'I2C 7-Bit Bus Scanner (0x08–0x77)'}</span>
        <span className="mono" style={{ color: 'var(--accent-signal)' }}>
          {scannedSet.size} {lang === 'tr' ? 'cihaz' : 'found'}
        </span>
      </div>

      <div className="wb-i2c-grid">
        {Array.from({ length: 112 }, (_, idx) => {
          const addr = 0x08 + idx;
          const hit = scannedSet.has(addr);
          return (
            <div
              key={addr}
              className={`wb-i2c-cell ${hit ? 'hit' : ''}`}
              title={`0x${addr.toString(16).toUpperCase().padStart(2, '0')}`}
            >
              {addr.toString(16).toUpperCase().padStart(2, '0')}
            </div>
          );
        })}
      </div>

      <div className="wb-inst-toolbar" style={{ justifyContent: 'space-between' }}>
        <span style={{ fontWeight: 700, textTransform: 'uppercase', fontSize: 10.5 }}>
          VirtualBus / VirtualEther Stream
        </span>
        <div style={{ display: 'flex', gap: 3, flexWrap: 'wrap' }}>
          {(['all', 'lora', 'can', 'rs485', 'espnow', 'mqtt', 'uart'] as const).map((m) => (
            <button
              key={m}
              type="button"
              className={`wb-pill ${mediumFilter === m ? 'active' : ''}`}
              onClick={() => setMediumFilter(m)}
            >
              {m.toUpperCase()}
            </button>
          ))}
        </div>
      </div>

      <div style={{ flex: '1 1 0', minHeight: 100, overflow: 'auto' }}>
        <table className="wb-table">
          <thead>
            <tr>
              <th>t (ms)</th>
              <th>Medium</th>
              <th>Src → Dst</th>
              <th>Summary / Payload</th>
              <th>RF / ID</th>
            </tr>
          </thead>
          <tbody>
            {packets.length === 0 ? (
              <tr>
                <td colSpan={5} style={{ textAlign: 'center', color: 'var(--ink-muted)', padding: 10 }}>
                  {lang === 'tr' ? 'Henüz sanal paket iletilmedi.' : 'No VirtualBus/Ether packets yet.'}
                </td>
              </tr>
            ) : (
              packets.map((pkt) => (
                <tr key={pkt.id}>
                  <td>{(pkt.timestampNs / 1e6).toFixed(2)}</td>
                  <td style={{ color: 'var(--accent-cyan)', fontWeight: 700 }}>
                    {pkt.medium.toUpperCase()}
                  </td>
                  <td>
                    {pkt.sourcePartId} → {pkt.targetPartId || '*'}
                  </td>
                  <td>
                    {pkt.summary} {pkt.payload ? `· ${pkt.payload}` : ''}
                  </td>
                  <td>
                    {pkt.rssiDbm !== undefined ? `${pkt.rssiDbm.toFixed(0)}dBm SNR:${pkt.snrDb?.toFixed(1) ?? '-'}` : ''}
                    {pkt.canId !== undefined ? `0x${pkt.canId.toString(16).toUpperCase()}${pkt.extendedId ? 'X' : ''}` : ''}
                    {pkt.topic ? pkt.topic : ''}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="wb-section-head" style={{ padding: '5px 8px' }}>
        <span>{lang === 'tr' ? 'Sanal MicroSD Dosyaları' : 'Virtual MicroSD Files'}</span>
        <span className="mono" style={{ color: 'var(--accent-signal)' }}>
          {snapshot?.sdFiles?.length ?? 0}
        </span>
      </div>

      {snapshot?.sdFiles && snapshot.sdFiles.length > 0 ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '0 8px 8px' }}>
          {snapshot.sdFiles.map((f) => (
            <div key={f.name} style={{ border: '1px solid var(--border-hairline)', padding: '5px 8px' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', gap: 6 }}>
                <span style={{ fontWeight: 700, fontSize: 11 }}>{f.name}</span>
                <span className="mono" style={{ color: 'var(--ink-muted)', fontSize: 10 }}>
                  {f.size} {lang === 'tr' ? 'bayt' : 'bytes'}
                </span>
              </div>
              <pre
                className="mono"
                style={{
                  margin: '4px 0 0',
                  fontSize: 10.5,
                  maxHeight: 96,
                  overflow: 'auto',
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  border: '1px solid var(--border-hairline)',
                  borderRadius: 3,
                  padding: '4px 6px',
                  color: 'var(--ink-muted)',
                }}
              >
                {f.content.trim() || '(empty)'}
              </pre>
            </div>
          ))}
        </div>
      ) : (
        <div style={{ padding: '4px 8px 10px', textAlign: 'center', color: 'var(--ink-muted)', fontSize: 11 }}>
          {lang === 'tr' ? 'Henüz SD dosya yazımı yok.' : 'No Virtual MicroSD files written yet.'}
        </div>
      )}
    </div>
  );
};
