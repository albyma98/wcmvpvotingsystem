import { computed, nextTick, ref, watch } from 'vue';
import { useFanMotion } from './fanLiveMotion.js';

// The public response has no participant ID. Rank is a slot, not a person.
// Never infer continuity for a missing nickname or for names shared by two rows.
export function rankingKeys(rows) {
  const count = new Map();
  for (const row of rows) count.set(row.name, (count.get(row.name) || 0) + 1);
  const singleSelf = rows.filter(row => row.is_me).length === 1;
  return rows.map(row => {
    if (row.is_me && singleSelf) return 'self';
    if (!row.is_me && row.name && row.name !== 'Tifoso' && count.get(row.name) === 1) return 'name:' + row.name;
    return 'slot:' + row.rank;
  });
}

function visibleRows(list, rows, keys) {
  const bounds = list.parentElement.getBoundingClientRect();
  const result = new Map();
  // Large lists retain normal DOM order and only highlight the current fan.
  const indexes = rows.length > 80 ? [keys.indexOf('self')] : rows.keys();
  for (const i of indexes) {
    const node = list.children[i];
    if (!node || keys[i].startsWith('slot:')) continue;
    const rect = node.getBoundingClientRect();
    if (rect.bottom <= bounds.top || rect.top >= bounds.bottom) continue;
    result.set(keys[i], { node, top: rect.top, row: rows[i] });
    if (result.size === 14) break;
  }
  return result;
}

export function useFanRanking(rows, context) {
  const list = ref(null);
  const keys = computed(() => rankingKeys(rows.value));
  const motion = useFanMotion();
  watch([rows, context], async ([next, scope], [previous, oldScope], cleanup) => {
    const el = list.value;
    if (!el || !scope || scope !== oldScope || !previous.length || !next.length || !motion.allowed()) {
      motion.cancel();
      return;
    }
    if (previous.length === next.length && previous.every((row, i) =>
      row.name === next[i].name && row.rank === next[i].rank &&
      row.points === next[i].points && row.is_me === next[i].is_me)) return;
    const before = visibleRows(el, previous, rankingKeys(previous));
    // Capture the current interpolated positions before measuring the new layout.
    motion.cancel();
    const scroll = el.parentElement.scrollTop;
    let stale = false;
    cleanup(() => { stale = true; });
    await nextTick();
    if (stale || list.value !== el || !el.isConnected || scroll !== el.parentElement.scrollTop) return;
    const after = visibleRows(el, next, keys.value);
    for (const [key, current] of after) {
      const prior = before.get(key);
      if (!prior || prior.node !== current.node) continue;
      const { node, row } = current;
      if (row.rank !== prior.row.rank) {
        const delta = prior.top - current.top;
        if (Math.abs(delta) > 1 && next.length <= 80) {
          motion.play(node, [{ transform: `translateY(${delta}px)` }, { transform: 'none' }], 320);
        }
        if (row.is_me) {
          motion.play(node.querySelector('.leaderboard-rank'), [
            { transform: 'scale(.9)', opacity: .6 }, { transform: 'scale(1.09)' }, { transform: 'none', opacity: 1 },
          ], 280);
          motion.play(node.querySelector('.rank-accent'), [{ opacity: 0 }, { opacity: .22 }, { opacity: 0 }], 400);
        }
      }
      if (row.points !== prior.row.points) {
        motion.play(node.querySelector('.row-pts'), [
          { transform: 'translateY(3px) scale(.97)', opacity: .55 }, { transform: 'none', opacity: 1 },
        ], 200);
      }
    }
  });
  return { list, keys, cancel: motion.cancel };
}
