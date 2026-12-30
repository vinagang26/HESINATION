function fmt(value, digits = 1, suffix = '') {
  return Number.isFinite(value) ? value.toFixed(digits) + suffix : 'unavailable';
}

function pedalLabel(input) {
  if (!input) return 'unavailable';
  if (input.brake) return 'brake';
  if (input.gas) return 'gas';
  return 'lift';
}

function steerLabel(input) {
  if (!input) return 'unavailable';
  if (input.left && !input.right) return 'left';
  if (input.right && !input.left) return 'right';
  return 'center';
}

export function buildTelemetry(frame, scenarioId, seed, captureEnabled, trafficSeed) {
  if (!frame) return [];
  const p = frame.player;
  const c = frame.cop;
  const o = frame.officer;
  const trace = o.trace;
  const m = frame.measurements;
  const closingKmh = (c.speed - p.speed) * 3.6;
  const latSep = p.x - c.x;
  const commitRem = Math.max(0, o.until - frame.time);
  const decision = o.emergency ? 'emergency brake' : o.recovering ? 'countersteer' : o.reason;
  const confidence = trace?.player && o.playerVisible
    ? `${Math.round(trace.player.confidence * 100)}%`
    : (trace?.player ? `${Math.round(trace.player.confidence * 100)}% (mem)` : 'unavailable');

  // Identify nearest tracked civilian obstruction ahead of the officer.
  let obstruction = 'none';
  if (trace?.traffic?.length) {
    let best = null;
    for (const v of trace.traffic) {
      const dz = v.distance - c.distance;
      if (dz < -6 || dz > 80) continue;
      if (!best || dz < best.dz) best = { dz, dx: v.x - c.x };
    }
    if (best) obstruction = `${best.dz.toFixed(1)} m (dx ${best.dx >= 0 ? '+' : ''}${best.dx.toFixed(1)})`;
  } else if (c.zone === 'suspended') {
    obstruction = 'unavailable';
  }

  const holdSeconds = captureEnabled ? c.held : c.virtualHeld;
  const holdTarget = c.level?.catchHoldSeconds ?? 0.8;
  const holdText = `${holdSeconds.toFixed(2)} / ${holdTarget.toFixed(2)} s${captureEnabled ? '' : ' (off)'}`;

  return [
    ['Scenario', scenarioId],
    ['Officer / traffic seed', seed + ' / ' + (trafficSeed ?? '—')],
    ['Player speed', fmt(p.speed * 3.6, 1, ' km/h')],
    ['Police speed', fmt(c.speed * 3.6, 1, ' km/h')],
    ['Current police cap', fmt(c.level.topSpeedKmh, 0, ' km/h')],
    ['Pursuit zone', c.zone],
    ['Closing speed', `${closingKmh >= 0 ? '+' : ''}${fmt(closingKmh, 1, ' km/h')}`],
    ['Gap (center / bumper)', `${fmt(c.z, 2, ' m')} / ${fmt(c.gap, 2, ' m')}`],
    ['Lateral sep', `${latSep >= 0 ? '+' : ''}${fmt(latSep, 2, ' m')}`],
    ['Player lat vel', `${p.lateralSpeed >= 0 ? '+' : ''}${fmt(p.lateralSpeed, 2, ' m/s')}`],
    ['Police lat vel', `${c.lateralSpeed >= 0 ? '+' : ''}${fmt(c.lateralSpeed, 2, ' m/s')}`],
    ['Established path', m.established === 1 ? 'right' : m.established ? 'left' : '—'],
    ['Observed X / lat', trace?.player ? fmt(trace.player.x, 2, ' m') + ' / ' + fmt(trace.player.lateral, 2, ' m/s') : '—'],
    ['Predicted X', fmt(trace?.player?.aim, 2, ' m')],
    ['Police target', fmt(o.target, 2, ' m')],
    ['Decision', decision],
    ['Confidence', confidence],
    ['Commit start', fmt(m.commitmentStart, 3, ' s')],
    ['Elapsed / left', fmt(m.elapsed, 3) + ' / ' + fmt(commitRem, 3, ' s')],
    ['Opposed', (m.opposingTicks / 120).toFixed(3) + ' s / ' + fmt(m.opposingMetres, 2, ' m')],
    ['Player input', `${steerLabel(frame.playerInput)} · ${pedalLabel(frame.playerInput)}`],
    ['Police input', `${steerLabel(c.input)} · ${pedalLabel(c.input)}`],
    ['Officer slip', fmt(c.slip, 3)],
    ['Recovery', o.recovering ? 'active' : 'idle'],
    ['Capture hold', holdText],
    ['Obstruction', obstruction],
  ];
}
