import { openRoad, repeated, thread } from './main-feints.js';

const rounded = value => Number(value.toFixed(2));
function summary(label, run, direct) {
  const { frames, end, contacts, clean } = run;
  const last = frames.at(-1);
  const first = key => frames.find(f => f[key])?.tick;
  const pedal = name => frames.find(f => f.pedal === name)?.tick;
  const changed = direct && frames.find((v, i) => {
    const a = direct.frames[i];
    return a && (v.steer !== a.steer || v.pedal !== a.pedal);
  });
  const common = direct && Math.min(frames.length, direct.frames.length) - 1;
  return { label, end, ticks: frames.length, clean, contacts, gap: rounded(last.gap),
    range: rounded(last.range), command: changed?.tick, turn: first('turn'),
    follow: frames.find(v => v.line !== v.target)?.tick,
    lift: pedal('lift'), brake: pedal('brake'), breaks: frames.filter(v => v.lost).map(v => v.tick).join(','),
    gapDelta: direct && rounded(frames[common].gap - direct.frames[common].gap),
    rangeDelta: direct && rounded(frames[common].range - direct.frames[common].range) };
}

for (const [seed, sector, index] of [[474, null, 6], [1, null, 6], [396, null, 6], [661, null, 6],
  [126, 'dense', 4], [207, 'dense', 4], [75, 'dense', 4], [16, 'dense', 5]]) {
  const rows = [];
  for (const cut of [30, 36, 42, 48, 54]) {
    const run = (kind, ms) => thread(seed, sector, index, cut, kind, ms);
    const direct = run('direct', 50);
    if (cut === 30) rows.push(summary('early', run('early', 50)));
    rows.push(summary('direct ' + cut, direct));
    for (const ms of [0, 50, 100]) rows.push(summary(cut + ' / ' + ms + ' ms', run('sell', ms), direct));
  }
  console.log(sector ?? 'auto', seed, index);
  console.table(rows);
}

for (const [seed, start, side, ticks] of [[11, 4559, -1, 181], [204, 3118, 1, 330], [181, 3196, 1, 257]]) {
  console.log('On throttle', seed, start);
  console.table([24, 30, 36, 42, 48].flatMap(cut => {
    const direct = openRoad(seed, start, side, cut, ticks, 50, false);
    return [summary('direct ' + cut, direct), ...[0, 50, 100].map(ms =>
      summary(cut + ' / ' + ms + ' ms', openRoad(seed, start, side, cut, ticks, ms), direct))];
  }));
}

const triple = [48, 138, 126, 135];
for (const ms of [0, 50, 100]) {
  const run = repeated(triple, ms);
  console.log('Repeated', ms, 'ms', rounded(run.kmh), 'km/h');
  console.table([summary('triple', run), summary('double', repeated([48, 138, 261], ms)),
    summary('taps', repeated(Array(75).fill(6), ms)), summary('weave', repeated(Array(8).fill(60), ms)),
    ...triple.map((_, i) => summary('omit ' + (i + 1), repeated(triple, ms, i)))]);
  console.table(run.frames.filter(v => v.turn || v.lost).map(f => ({
    tick: f.tick, aim: rounded(f.aim), target: rounded(f.target), lateral: rounded(f.lateral),
    event: f.lost ? 'hold broken' : 'turn', confidence: f.turn && rounded(f.turn.confidence) })));
}
