export const chartTypes = new Set([
  'line', 'area', 'bar', 'grouped-bar', 'stacked-bar', 'sparkline', 'donut',
  'scatter', 'funnel', 'heatmap', 'distribution', 'coverage',
]);

const colors = ['#5632c6', '#0c7865', '#245e9c', '#9c3d21', '#654565'];
const statusColors = {
  published: '#0c7865', partial: '#8b5a06', missing: '#6b7584',
  suppressed: '#654565', not_aggregable: '#9c3d21',
};
const strokes = ['', '8 4', '3 3', '11 4 3 4', '2 5'];
const stateTitles = {
  it: { published: 'Pubblicato', partial: 'Parziale', missing: 'Mancante', suppressed: 'Soppresso', not_aggregable: 'Non aggregabile' },
  en: { published: 'Published', partial: 'Partial', missing: 'Missing', suppressed: 'Suppressed', not_aggregable: 'Not aggregable' },
};

export function escape(text) {
  return String(text ?? '').replace(/[&<>"']/g, char => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
}

export function statusLabel(status, lang) {
  return stateTitles[lang][status] ?? status;
}

export function unitLabel(unit, lang) {
  const known = {
    count: lang === 'it' ? 'conteggio' : 'count', percent: '%', seconds: 's', minutes: 'min', hours: 'h',
    percentage_points: 'pp', points: lang === 'it' ? 'punti' : 'points', ratio: lang === 'it' ? 'rapporto' : 'ratio',
  };
  return known[unit] ?? unit;
}

export function formatValue(value, unit, lang) {
  const number = new Intl.NumberFormat(lang === 'it' ? 'it-IT' : 'en', { maximumSignificantDigits: 9 }).format(value);
  const suffix = unit === 'count' || !unit ? '' : ` ${unitLabel(unit, lang)}`;
  return `${number}${suffix}`;
}

function valueFor(result, component) {
  if (!['published', 'partial'].includes(result.status)) return null;
  const value = result[component ?? 'value'];
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function signature(result, unit) {
  return JSON.stringify([result.metric, unit, result.version, result.method, result.population, result.kind]);
}

export function chartData(block, get) {
  const series = block.series.map(({ label, points }) => ({ label, points: points.map(point => {
    const result = get(point.ref);
    const xResult = point.xRef === undefined ? undefined : get(point.xRef);
    return {
      ...point, result, xResult,
      value: valueFor(result, point.component),
      unit: point.component ? 'count' : result.unit,
      x: xResult ? valueFor(xResult) : undefined,
    };
  }) }));
  const points = series.flatMap(item => item.points);
  const measured = points.filter(point => point.value !== null);
  const fail = reason => { throw new Error(`Grafico ${block.type}: ${reason}.`); };
  const groupedByLabel = Map.groupBy(points, point => point.label);
  const categoryLabels = [...groupedByLabel.keys()];
  let timeByLabel;
  if (!['scatter', 'distribution'].includes(block.type) && categoryLabels.length > 18) fail('troppe categorie, scegliere una finestra o un aggregato');
  if (block.type === 'donut' && points.length > colors.length) fail('massimo cinque componenti leggibili');
  if (new Set(series.map(item => item.label)).size !== series.length) fail('legenda duplicata');
  if (new Set(points.map(p => `${p.ref}::${p.component ?? ''}::${p.xRef ?? ''}`)).size !== points.length) fail('riferimenti duplicati');
  if (!['scatter', 'distribution'].includes(block.type) && series.some(item => new Set(item.points.map(point => point.label)).size !== item.points.length)) fail('categorie duplicate nella serie');
  if (block.type !== 'coverage' && new Set(points.map(point => point.unit)).size > 1) fail('unità incompatibili');
  if (block.type !== 'coverage' && series.some(item => new Set(item.points.map(point => signature(point.result, point.unit))).size > 1)) fail('definizioni diverse nella stessa serie');
  if (!['grouped-bar', 'stacked-bar', 'line', 'area', 'scatter', 'heatmap', 'coverage'].includes(block.type) && series.length !== 1) fail('serve una sola serie');
  if (!['funnel'].includes(block.type) && points.some(point => point.component !== undefined)) fail('componenti della frazione riservati al funnel');
  if (block.type !== 'scatter' && points.some(point => point.xRef !== undefined)) fail('riferimenti X ammessi solo nello scatter');
  if (block.type === 'scatter') {
    if (points.some(point => !point.xResult)) fail('manca un riferimento X');
    if (new Set(points.map(point => signature(point.xResult, point.xResult.unit))).size > 1) fail('definizioni diverse sull’asse X');
    for (const { result, xResult } of points) {
      if (result.kind === 'derived' || xResult.kind === 'derived' || !result.period || !xResult.period ||
          result.orgId !== xResult.orgId || result.eventId !== xResult.eventId ||
          result.period.from !== xResult.period.from || result.period.to !== xResult.period.to) fail('coppie X/Y fuori dallo stesso scope');
    }
  }
  if (['line', 'area', 'sparkline'].includes(block.type)) {
    const dateFor = label => groupedByLabel.get(label)[0].result.period?.from;
    if (points.every(point => point.result.period?.from)) {
      if (categoryLabels.some(label => new Set(groupedByLabel.get(label).map(point => point.result.period.from)).size > 1)) fail('un’etichetta temporale combina date diverse');
      categoryLabels.sort((a, b) => dateFor(a).localeCompare(dateFor(b)));
      const positions = categoryLabels.map(label => Date.parse(dateFor(label)));
      if (new Set(positions).size === categoryLabels.length && categoryLabels.length > 1) timeByLabel = new Map(categoryLabels.map((label, i) => [label, positions[i]]));
    }
  }
  if (block.type === 'funnel') {
    const [opening, outcome] = points;
    if (points.length !== 2 || opening.ref !== outcome.ref || opening.unit !== 'count' ||
        opening.result.unit !== 'percent' || opening.result.aggregation !== 'weighted_ratio' ||
        opening.component !== 'denominator' || outcome.component !== 'numerator' ||
        opening.result.op && opening.result.op !== 'aggregate' ||
        (measured.length && (measured.length !== 2 || opening.value <= 0 || outcome.value < 0 || outcome.value > opening.value))) {
      fail('usare solo i due componenti pubblicati di uno stesso rapporto percentuale, prima il denominatore');
    }
  }
  if (['donut', 'stacked-bar'].includes(block.type)) {
    if (new Set(points.map(point => signature(point.result, point.unit))).size > 1 ||
        points.some(point => point.result.aggregation !== 'sum' || point.result.kind === 'derived') ||
        measured.some(point => point.value < 0)) fail('servono componenti additivi della stessa metrica');
    const groups = block.type === 'donut' ? [points] : categoryLabels.map(label => points.filter(point => point.label === label));
    for (const group of groups) {
      if (new Set(group.map(point => point.ref)).size !== group.length) fail('la stessa osservazione non è una parte distinta');
      for (let i = 0; i < group.length; i++) {
        const lhs = group[i].result;
        for (const { result: rhs } of group.slice(i + 1)) {
          if (lhs.orgId === rhs.orgId && lhs.period.from < rhs.period.to && rhs.period.from < lhs.period.to &&
              (!lhs.eventId || !rhs.eventId || lhs.eventId === rhs.eventId)) fail('componenti sovrapposti');
        }
      }
    }
  }
  return { series, points, measured, categoryLabels, timeByLabel, unit: points[0].unit };
}

const H = 270;
const W = 760;
const L = 65;
const R = 738;
const T = 31;
const B = 226;

function shortened(value, maxLength) {
  const chars = [...value];
  return chars.length <= maxLength ? value : `${chars.slice(0, maxLength - 1).join('')}…`;
}

function span(values, zero = false) {
  const max = Math.max(...values, ...(zero ? [0] : []));
  const min = Math.min(...values, ...(zero ? [0] : []));
  if (max !== min) return [min, max];
  if (zero && min === 0) return [0, 1];
  const margin = Math.max(Math.abs(min) * .1, 1);
  return [min - margin, max + margin];
}

function linear([min, max], a, b) {
  return value => a + (b - a) * (value - min) / (max - min);
}

function axisText(x, y, value, align = 'middle') {
  return `<text x="${x}" y="${y}" text-anchor="${align}">${escape(value)}</text>`;
}

function tickValue(value, lang) {
  return new Intl.NumberFormat(lang === 'it' ? 'it-IT' : 'en', {
    maximumSignificantDigits: 5, notation: Math.abs(value) >= 1e6 ? 'compact' : 'standard',
  }).format(value);
}

function grid(domain, y, unit, lang) {
  const [a, b] = domain;
  return axisText(L, 17, unitLabel(unit, lang), 'start') + Array.from({ length: 5 }, (_, i) => {
    const val = a + (b - a) * i / 4;
    const pos = y(val);
    return `<line x1="${L}" x2="${R}" y1="${pos}" y2="${pos}"/>${axisText(L - 9, pos + 4, tickValue(val, lang), 'end')}`;
  }).join('');
}

function filledRect(x, y, width, height, fill, title, extra = '') {
  return `<rect x="${x}" y="${y}" width="${width}" height="${height}" fill="${fill}" ${extra}><title>${escape(title)}</title></rect>`;
}

function marker(x, y, color, index, partial, title) {
  const data = `<title>${escape(title)}</title>`;
  const style = `fill="${partial ? '#fff' : color}" stroke="${color}" stroke-width="2"`;
  if (index % 3 === 1) return `<rect x="${x - 3.5}" y="${y - 3.5}" width="7" height="7" ${style}>${data}</rect>`;
  if (index % 3 === 2) return `<path d="M ${x} ${y - 5} L ${x + 5} ${y} L ${x} ${y + 5} L ${x - 5} ${y} Z" ${style}>${data}</path>`;
  return `<circle cx="${x}" cy="${y}" r="3.5" ${style}>${data}</circle>`;
}

function pointTitle(point, lang) {
  const value = point.value === null ? statusLabel(point.result.status, lang) : formatValue(point.value, point.unit, lang);
  return `${point.label} · ${value}`;
}

function paths(points, draw) {
  const groups = [];
  let current = [];
  for (const point of [...points, null]) {
    if (point?.value != null) current.push(point);
    else if (current.length) { groups.push(current); current = []; }
  }
  return groups.map(draw).join('');
}

function cartesian(type, data, lang, id) {
  const { series, measured, categoryLabels: labels, unit } = data;
  const byCategory = series.map(line => new Map(line.points.map(point => [point.label, point])));
  const stacked = type === 'stacked-bar';
  const step = (R - L) / labels.length;
  const when = data.timeByLabel;
  const timeScale = when && linear([when.get(labels[0]), when.get(labels.at(-1))], L + 15, R - 15);
  const x = label => timeScale ? timeScale(when.get(label)) : L + (labels.indexOf(label) + .5) * step;
  const compatibleStack = label => byCategory.every(group => group.get(label)?.result.status === 'published' && group.get(label).value !== null);
  const totals = stacked ? labels.filter(compatibleStack).map(label => byCategory.reduce((sum, group) => sum + group.get(label).value, 0)) : [];
  if (stacked && !totals.length) return { body: '', blocked: true };
  const range = span([...measured.map(point => point.value), ...totals], !['line', 'sparkline'].includes(type));
  const y = linear(range, B, T);
  const yBase = y(Math.min(Math.max(0, range[0]), range[1]));
  let lastLabel = -Infinity;
  const axes = grid(range, y, unit, lang) + labels.map((label, index) => {
    const position = x(label);
    if (timeScale && (position - lastLabel < 75 || (index !== labels.length - 1 && x(labels.at(-1)) - position < 75))) return '';
    if (!timeScale && labels.length > 10 && index % 2 !== 0 && index !== labels.length - 1) return '';
    lastLabel = position;
    return axisText(position, B + 22, shortened(label, Math.max(8, Math.floor(step / 6) - 1)));
  }).join('');
  const stacks = new Map(labels.map(label => [label, 0]));
  const plot = series.map((line, index) => {
    const color = colors[index];
    const pattern = `url(#${id}-stripe-${index})`;
    const map = byCategory[index];
    if (['line', 'area', 'sparkline'].includes(type)) {
      const points = labels.map(label => map.get(label));
      const lines = paths(points, run => {
        if (run.length < 2) return '';
        const coords = run.map(point => `${x(point.label)} ${y(point.value)}`);
        const d = `M ${coords.join(' L ')}`;
        const fill = type === 'area' ? `<path d="${d} L ${x(run.at(-1).label)} ${yBase} L ${x(run[0].label)} ${yBase} Z" fill="${color}" fill-opacity=".15"/>` : '';
        return `${fill}<path d="${d}" fill="none" stroke="${color}" stroke-dasharray="${strokes[index]}" stroke-width="2.5"/>`;
      });
      return lines + line.points.filter(point => point.value !== null).map(point => marker(x(point.label), y(point.value), color, index,
        point.result.status === 'partial', pointTitle(point, lang))).join('');
    }
    const width = Math.min(70, (step * .77) / (stacked ? 1 : series.length));
    return line.points.map(point => {
      if (point.value === null || (stacked && !compatibleStack(point.label))) return '';
      const previous = stacked ? stacks.get(point.label) : 0;
      const next = previous + point.value;
      if (stacked) stacks.set(point.label, next);
      const a = y(previous);
      const b = y(next);
      const offset = stacked ? -.5 : index - series.length / 2;
      const xPos = x(point.label) + offset * width;
      if (a === b) return `<line x1="${xPos}" x2="${xPos + width - 2}" y1="${a}" y2="${a}" stroke="${color}" stroke-width="2"><title>${escape(pointTitle(point, lang))}</title></line>`;
      return filledRect(xPos, Math.min(a, b), width - 2, Math.abs(b - a), point.result.status === 'partial' || index % 2 ? pattern : color, pointTitle(point, lang));
    }).join('');
  }).join('');
  return { body: axes + plot, blocked: stacked && labels.some(label => !compatibleStack(label)) };
}

function scatter(data, lang) {
  const usable = data.measured.filter(point => point.x !== null);
  if (!usable.length) return '';
  const xDomain = span(usable.map(point => point.x));
  const yDomain = span(usable.map(point => point.value));
  const x = linear(xDomain, L, R);
  const y = linear(yDomain, B, T);
  const ticks = Array.from({ length: 5 }, (_, i) => {
    const value = xDomain[0] + (xDomain[1] - xDomain[0]) * i / 4;
    return axisText(x(value), B + 19, tickValue(value, lang));
  });
  return grid(yDomain, y, data.unit, lang) + ticks.join('') + axisText((L + R) / 2, B + 38, unitLabel(usable[0].xResult.unit, lang)) +
    data.series.flatMap((item, index) => item.points.filter(point => point.value !== null && point.x !== null).map(point =>
      marker(x(point.x), y(point.value), colors[index], index, point.result.status === 'partial' || point.xResult.status === 'partial',
        `${pointTitle(point, lang)} · ${formatValue(point.x, point.xResult.unit, lang)}`))).join('');
}

function donut(data, lang) {
  if (data.points.some(point => point.result.status !== 'published' || point.value === null)) return '';
  const total = data.measured.reduce((sum, point) => sum + point.value, 0);
  if (total === 0) return '';
  let start = 0;
  const radius = 68;
  const circumference = 2 * Math.PI * radius;
  return data.points.map((point, index) => {
    const length = circumference * point.value / total;
    const color = colors[index % colors.length];
    const segment = length ? `<circle cx="160" cy="132" r="${radius}" fill="none" stroke="${color}" stroke-width="34" stroke-dasharray="${length} ${circumference}" stroke-dashoffset="${-start}" transform="rotate(-90 160 132)"><title>${escape(pointTitle(point, lang))}</title></circle>` : '';
    start += length;
    const x = index < 9 ? 295 : 512;
    const y = 33 + (index % 9) * 23;
    return segment + filledRect(x, y - 10, 10, 10, color, point.label) + axisText(x + 19, y, shortened(point.label, 23), 'start');
  }).join('');
}

function funnel(data, lang, id) {
  if (data.points.some(point => point.value === null)) return '';
  const [opening] = data.points;
  return data.points.map((point, index) => {
    const max = 500;
    const width = point.value / opening.value * max;
    const y = 48 + 99 * index;
    const fill = point.result.status === 'partial' ? `url(#${id}-stripe-${index})` : colors[index];
    return filledRect((W - width) / 2, y + 12, width, 43, fill, pointTitle(point, lang), 'rx="4"') +
      axisText(W / 2, y, shortened(point.label, 56)) + axisText(W / 2, y + 76, formatValue(point.value, 'count', lang));
  }).join('');
}

function tiled(data, lang, coverage, id) {
  const { series, categoryLabels: labels, measured } = data;
  const first = 155;
  const step = (R - first) / labels.length;
  const domain = measured.length ? span(measured.map(point => point.value)) : [0, 1];
  const intensity = linear(domain, .20, .95);
  const top = 52;
  const stepY = Math.min(39, 183 / series.length);
  const colLabels = labels.map((label, index) => axisText(first + (index + .5) * step, top - 13, shortened(label, Math.max(7, Math.floor(step / 6))))).join('');
  const tiles = series.map((line, index) => {
    const map = new Map(line.points.map(point => [point.label, point]));
    const y = top + index * stepY;
    return axisText(first - 12, y + stepY / 2 + 4, shortened(line.label, 22), 'end') + labels.map((category, column) => {
      const point = map.get(category);
      const status = point?.result.status ?? 'missing';
      const present = point?.value != null;
      const fill = coverage ? statusColors[status] : present ? colors[0] : `url(#${id}-missing)`;
      const title = point ? pointTitle(point, lang) : `${category} · ${statusLabel('missing', lang)}`;
      return filledRect(first + column * step, y, step - 3, stepY - 5, fill, title,
        !coverage && present ? `fill-opacity="${intensity(point.value)}"` : '') +
        (coverage ? `<text class="tile-symbol" x="${first + (column + .5) * step - 1}" y="${y + stepY / 2 + 2}" text-anchor="middle">${({ published: '✓', partial: '≈', missing: '?', suppressed: '×', not_aggregable: '∅' })[status] ?? '?'}</text>` :
          status === 'partial' ? axisText(first + (column + .5) * step - 1, y + stepY / 2 + 2, '≈') : '');
    }).join('');
  }).join('');
  const scale = coverage || !measured.length ? '' : axisText(first, 254, `${tickValue(domain[0], lang)} - ${tickValue(domain[1], lang)} ${unitLabel(data.unit, lang)}`, 'start');
  return colLabels + tiles + scale;
}

function distribution(data, lang, id) {
  const values = data.measured.map(point => point.value);
  const naturalMin = Math.min(...values);
  const naturalMax = Math.max(...values);
  const count = naturalMin === naturalMax ? 1 : Math.min(7, Math.ceil(Math.sqrt(values.length)));
  const labels = Array.from({ length: count }, (_, i) => {
    const width = (naturalMax - naturalMin) / count;
    const a = naturalMin + i * width;
    const b = i === count - 1 ? naturalMax : naturalMin + (i + 1) * width;
    return {
      label: a === b ? formatValue(a, data.unit, lang) : `${tickValue(a, lang)}${i === count - 1 ? '–' : '–<'}${tickValue(b, lang)}`,
      points: data.measured.filter(p => p.value >= a && (i === count - 1 ? p.value <= b : p.value < b)),
    };
  });
  const max = Math.max(1, ...labels.map(bin => bin.points.length));
  const x = index => L + (index + .5) * (R - L) / count;
  const y = linear([0, max], B, T);
  const bars = labels.map((bin, i) => {
    const width = Math.min(90, (R - L) / count - 18);
    const fill = bin.points.some(point => point.result.status === 'partial') ? `url(#${id}-stripe-0)` : colors[0];
    const bar = filledRect(x(i) - width / 2, y(bin.points.length), width, B - y(bin.points.length), fill, `${bin.label} · ${bin.points.length}`);
    return bar + axisText(x(i), B + 20, bin.label) + axisText(x(i), y(bin.points.length) - 8, bin.points.length);
  }).join('');
  const axes = `<line x1="${L}" x2="${R}" y1="${B}" y2="${B}"/>${axisText(L, T - 10, lang === 'it' ? 'Osservazioni' : 'Observations', 'start')}` +
    axisText((L + R) / 2, B + 38, unitLabel(data.unit, lang));
  return { body: axes + bars, bins: labels };
}

export function drawChart(type, data, id, lang, label) {
  let body = '';
  let blocked = false;
  let bins;
  if (type === 'coverage' || type === 'heatmap' && data.measured.length) body = tiled(data, lang, type === 'coverage', id);
  else if (data.measured.length) {
    if (type === 'scatter') body = scatter(data, lang);
    else if (type === 'donut') body = donut(data, lang);
    else if (type === 'funnel') body = funnel(data, lang, id);
    else if (type === 'distribution') ({ body, bins } = distribution(data, lang, id));
    else ({ body, blocked } = cartesian(type, data, lang, id));
  }
  const patterns = colors.map((color, i) => `<pattern id="${id}-stripe-${i}" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="${color}"/><path d="M-1 1L1 -1M0 6L6 0M5 7L7 5" stroke="#fff" stroke-opacity=".65" stroke-width="1"/></pattern>`).join('');
  const svg = body ? `<svg class="plot ${type === 'sparkline' ? 'sparkline' : ''}" viewBox="0 0 ${W} ${H}" role="img" aria-labelledby="${id}-title"><title id="${id}-title">${escape(label)}</title><defs>${patterns}<pattern id="${id}-missing" width="6" height="6" patternUnits="userSpaceOnUse"><path d="M-1 1L1 -1M0 6L6 0M5 7L7 5" stroke="#848d9c" stroke-width="1"/></pattern></defs>${body}</svg>` : '';
  const legend = type === 'coverage' ? Object.entries(statusColors).map(([status, color]) => [statusLabel(status, lang), color]) :
    ['donut', 'funnel', 'heatmap', 'distribution'].includes(type) ? [] : data.series.map((series, i) => [series.label, colors[i]]);
  return { svg, blocked, bins, legend };
}
