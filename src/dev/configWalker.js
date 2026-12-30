// Only cache exceptions belong here. Discovery and binding are independent
// of these paths, so new settings are live by default.
function cacheFor(path) {
  if (path === 'traffic.joinBuffer') return 'module'; // scatter.js
  if (/^traffic\.(models\.|vehicles\.\w+\.(label|width|length|height|roofEnd)$)/.test(path)) return 'scene';
  if (/^camera\.(vignette\.clear|blur\.(percent|antialiasSamples)|highSpeed\.percent|roll\.(percent|maxPercent))$/.test(path)) return 'scene';
  if (/^cluster\.(width|bottom|positions\.|panel\.|fadeMs|arc\.(segments|tickWidth|tickLength|tickOffset|unlitOpacity|flashOpacity))/.test(path)) return 'scene';
  if (path.startsWith('cockpit.hands.') && !/\.regrip\.(startDeg|switchDeg|endDeg|lift|pull\.)/.test(path)) return 'scene';
  if (/^wind\.(count|color|streakScale)$/.test(path)) return 'scene';
  if (/^sound\.(master|softKnee|ceiling|noiseSeconds|harmonics\.|flutterHz|flutterCents|rumbleQ|rumbleLevel|windLowHz|windBassHz)/.test(path)) return 'scene';
  if (/^sound\.manual\.(exhaust|clunk|grind)\./.test(path) && !/\.(level|bangChance|popLevel|pitchVariation)$/.test(path)) return 'scene';
  if (/^police\.levels\.\d+\.startGapM$/.test(path)) return 'run';
  if (path.startsWith('police.patrol.')) return 'run';
  // The current schedule, approach and reference speed survive edits.
  if (/^traffic\.(?!minimap\.|label|overlay)/.test(path)) return 'run';
}

export function* walkConfig(object, parents = []) {
  for (const [key, value] of Object.entries(object)) {
    const parts = [...parents, key];
    if (value && typeof value === 'object') {
      yield* walkConfig(value, parts);
    } else if (parents.length && (value === null || ['number', 'string', 'boolean'].includes(typeof value))) {
      const path = parts.join('.');
      if (path.startsWith('traffic.order.')) continue; // IDs are wired to keyboard controls.
      const field = { object, key, parents, path, initial: value, cache: cacheFor(path) };
      if (value === null) {
        // Optional numbers (vehicle speed) inherit when the editor is empty.
        field.binding = {
          get value() { return String(object[key] ?? ''); },
          set value(text) {
            if (!text.trim()) object[key] = null;
            else if (Number.isFinite(Number(text))) object[key] = Number(text);
          },
        };
      }
      if (typeof value === 'number' && !Array.isArray(object)) {
        field.range = value === 0 ? [-1, 1] : [Math.min(0, 3 * value), Math.max(0, 3 * value)];
        if (path.startsWith('police.driver.')) {
          field.range = ({ perceptionHz: [3, 30], reactionSeconds: [0, 0.5], memorySeconds: [0.6, 3],
            commitmentSeconds: [0, 1.5], interceptSeconds: [0, 0.1] })[key] ?? [0, 1];
        }
        if (/^police\.levels\.\d+\.topSpeedKmh$/.test(path)) field.range = [250, 420];
        if (path.startsWith('police.patrol.')) field.range = key === 'breakaway' ? [0.6, 1] : [value / 3, value * 2];
        if (path === 'scoring.distancePointsPerMetre') field.range = [0, 3];
        if (path === 'scoring.distanceThresholdKmh') field.range = [0, 325];
        if (path === 'scoring.streakBonusPerPass') field.range = [0, 100];
        // These feed loop increments and the wind buffer allocation.
        if (['traffic.siteStep', 'traffic.models.pillarSpacing', 'traffic.models.ribSpacing'].includes(path)) {
          field.range[0] = value / 10;
        }
        if (/\.(threadChance|requiredShare|brakeChance|liftChance|repeatWeight)$/.test(path)) field.range = [0, 1];
        if (path === 'traffic.minimap.left') field.range = [0, 60];
        if (path === 'wind.streakScale') field.range[0] = 1;
      }
      yield field;
    }
  }
}
