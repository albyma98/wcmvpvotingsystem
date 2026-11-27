<script setup>
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { masterApi } from '../api';
import { stopPostHogOnUntrackedPage } from '../../lib/posthog';
import MasterDialog from '../ui/MasterDialog.vue';
import MasterIcon from '../ui/MasterIcon.vue';

stopPostHogOnUntrackedPage();

const url = '/admin/master/fan-stories';
const statuses = {
  available: 'Disponibile',
  contacted: 'Contattato',
  scheduled: 'Intervista programmata',
  interviewed: 'Intervistato',
  published: 'Pubblicato',
  not_selected: 'Non selezionato',
  withdrawn: 'Rinuncia',
};
const columns = [
  ['nickname', 'Nome e cognome'], ['organization', 'Società sportiva'], ['', 'Recapito'],
  ['joined_at', 'Adesione'], ['registered_at', 'Registrazione ABX'], ['matches', 'Partite digitali'],
  ['interactions', 'Interazioni'], ['last_activity', 'Ultima attività'], ['status', 'Stato'],
  ['', 'Note interne'], ['', 'Azioni'],
];
const kpis = [
  ['viewed', 'Tifosi raggiunti'], ['clicked', 'Tifosi che hanno cliccato'], ['joined', 'Disponibilità ricevute'],
  ['join_rate', 'Tasso di adesione'], ['contacted', 'Tifosi contattati'], ['interviewed', 'Interviste completate'],
];
const dateFormat = new Intl.DateTimeFormat('it-IT', { dateStyle: 'short', timeStyle: 'short' });
const percentFormat = new Intl.NumberFormat('it-IT', { style: 'percent', maximumFractionDigits: 1 });

const data = ref(null);
const loading = ref(true);
const error = ref('');
const notice = ref('');
const configOrganization = ref('');
const configBusy = ref(false);
const search = ref('');
const organization = ref('');
const status = ref('');
const sort = ref('joined_at');
const direction = ref('desc');
const page = ref(1);
const editing = ref(null);
const saveBusy = ref(false);
const saveError = ref('');
let controller;
let searchTimer;

const configClub = computed(() => data.value?.organizations.find(item => item.id === configOrganization.value));
const lastPage = computed(() => Math.max(1, Math.ceil((data.value?.total ?? 0) / 25)));
const needsEligibility = computed(() => ['scheduled', 'interviewed', 'published'].includes(editing.value?.status));

function formatDate(value) {
  if (!value) return '—';
  const date = new Date(value.includes('T') ? value : value.replace(' ', 'T') + 'Z');
  return Number.isNaN(date.getTime()) ? '—' : dateFormat.format(date);
}

async function load() {
  controller?.abort();
  const current = controller = new AbortController();
  loading.value = true;
  error.value = '';
  try {
    const result = await masterApi.get(url, {
      signal: current.signal, timeout: 15000,
      params: {
        q: search.value.trim(), organization_id: organization.value, status: status.value,
        sort: sort.value, direction: direction.value, page: page.value,
      },
    });
    if (current !== controller || current.signal.aborted) return;
    if (page.value > 1 && result.data.enrollments.length === 0) {
      page.value = 1;
      return load();
    }
    data.value = result.data;
  } catch {
    if (current === controller && !current.signal.aborted) error.value = 'Impossibile caricare Fan Stories. Riprova.';
  } finally {
    if (current === controller && !current.signal.aborted) loading.value = false;
  }
}

function applyFilters() {
  clearTimeout(searchTimer);
  page.value = 1;
  return load();
}

watch(search, () => {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(applyFilters, 250);
});
watch([organization, status], applyFilters);
onMounted(load);
onBeforeUnmount(() => {
  controller?.abort();
  clearTimeout(searchTimer);
});

function sortBy(column) {
  direction.value = sort.value === column && direction.value === 'asc' ? 'desc' : 'asc';
  sort.value = column;
  void applyFilters();
}

function changePage(step) {
  page.value += step;
  void load();
}

async function toggleSetting(path, enabled) {
  if (configBusy.value) return;
  configBusy.value = true;
  notice.value = '';
  try {
    await masterApi.put(url + path, { enabled }, { timeout: 12000 });
    await load();
    notice.value = 'Configurazione salvata.';
  } catch {
    notice.value = 'Impossibile salvare la configurazione. Riprova.';
  } finally {
    configBusy.value = false;
  }
}

function edit(row) {
  editing.value = { ...row };
  saveError.value = '';
}

async function save() {
  if (saveBusy.value || (needsEligibility.value && !editing.value.eligibility_confirmed)) return;
  saveBusy.value = true;
  saveError.value = '';
  const { id, revision, status, notes, eligibility_confirmed } = editing.value;
  try {
    await masterApi.patch(url + '/enrollments/' + id, { revision, status, notes, eligibility_confirmed }, { timeout: 12000 });
    editing.value = null;
    await load();
  } catch (error) {
    if (error.response?.status === 409) {
      editing.value = null;
      await load();
      notice.value = 'La scheda è cambiata. Verifica lo stato aggiornato prima di modificarla.';
    } else {
      saveError.value = 'Impossibile salvare la scheda. Riprova.';
    }
  } finally {
    saveBusy.value = false;
  }
}
</script>

<template>
  <div class="m-stack">
    <p v-if="notice" class="fs-notice" role="status">{{ notice }}</p>
    <div v-if="error" class="m-panel m-table-state" role="alert">
      <p>{{ error }}</p>
      <button type="button" class="m-btn" @click="load">Riprova</button>
    </div>
    <p v-if="loading && !data" class="m-muted-text" role="status">Caricamento Fan Stories…</p>

    <template v-if="data">
      <section class="m-panel" aria-labelledby="fan-stories-config">
        <div class="m-panel-head">
          <div>
            <h2 id="fan-stories-config">Disponibilità del banner</h2>
            <p>Il banner è visibile ai profili tifoso delle società abilitate quando Fan Stories è attivo.</p>
          </div>
        </div>
        <div class="fs-configuration">
          <div class="fs-setting">
            <span>Funzionalità globale <strong>{{ data.enabled ? 'Attiva' : 'Disattivata' }}</strong></span>
            <button type="button" class="m-btn" :disabled="configBusy || loading" @click="toggleSetting('/settings', !data.enabled)">
              {{ data.enabled ? 'Disattiva' : 'Attiva' }}
            </button>
          </div>
          <div class="fs-setting">
            <label class="m-field">Società sportiva
              <select v-model="configOrganization">
                <option value="">Scegli una società</option>
                <option v-for="org in data.organizations" :key="org.id" :value="org.id">{{ org.name }} · {{ org.enabled ? 'abilitata' : 'disabilitata' }}{{ org.active ? '' : ' (società inattiva)' }}</option>
              </select>
            </label>
            <button type="button" class="m-btn" :disabled="!configClub || configBusy || loading"
              @click="toggleSetting('/organizations/' + configClub.id, !configClub.enabled)">
              {{ configClub?.enabled ? 'Disabilita banner' : 'Abilita banner' }}
            </button>
          </div>
        </div>
      </section>

      <section class="m-panel" aria-labelledby="fan-stories-people" :aria-busy="loading">
        <div class="m-panel-head">
          <div>
            <h2 id="fan-stories-people">Adesioni</h2>
            <p>Il filtro società si applica anche agli indicatori. I recapiti sono riservati a questa iniziativa.</p>
          </div>
        </div>
        <div class="m-table-tools fs-filters">
          <label class="m-field">Cerca per nickname o società
            <input v-model="search" type="search" maxlength="100" placeholder="Cerca adesioni" />
          </label>
          <label class="m-field">Società
            <select v-model="organization">
              <option value="">Tutte le società</option>
              <option v-for="org in data.organizations" :key="org.id" :value="org.id">{{ org.name }}</option>
            </select>
          </label>
          <label class="m-field">Stato
            <select v-model="status">
              <option value="">Tutti gli stati</option>
              <option v-for="(label, value) in statuses" :key="value" :value="value">{{ label }}</option>
            </select>
          </label>
        </div>

        <div v-if="!loading && !error" class="m-stack">
          <dl class="fs-metrics">
            <div v-for="[key, label] in kpis" :key="key">
              <dt>{{ label }}</dt>
              <dd>{{ data.metrics[key] === null ? '—' : key === 'join_rate' ? percentFormat.format(data.metrics[key]) : data.metrics[key] }}</dd>
            </div>
          </dl>
          <div class="m-table-scroll" tabindex="0" role="region" aria-label="Elenco adesioni">
            <table class="m-table fs-table">
              <thead><tr>
                <th v-for="[key, label] in columns" :key="label" scope="col"
                  :aria-sort="key === sort ? (direction === 'asc' ? 'ascending' : 'descending') : undefined">
                  <button v-if="key" type="button" class="fs-sort" @click="sortBy(key)">
                    {{ label }} <span v-if="key === sort" aria-hidden="true">{{ direction === 'asc' ? '↑' : '↓' }}</span>
                  </button>
                  <template v-else>{{ label }}</template>
                </th>
              </tr></thead>
              <tbody>
                <tr v-for="row in data.enrollments" :key="row.id">
                  <td><strong>{{ row.nickname }}</strong><small class="fs-dim">Nickname</small></td>
                  <td>{{ row.organization }}</td>
                  <td>{{ row.contact || '—' }}</td>
                  <td>{{ formatDate(row.joined_at) }}</td>
                  <td>{{ formatDate(row.registered_at) }}</td>
                  <td class="m-numeric">{{ row.matches }}</td>
                  <td class="m-numeric">{{ row.interactions ?? '—' }}</td>
                  <td>{{ formatDate(row.last_activity) }}</td>
                  <td><span :class="['fs-status', 'fs-status-' + row.status]">{{ statuses[row.status] }}</span></td>
                  <td><span class="fs-notes">{{ row.notes || '—' }}</span></td>
                  <td>
                    <button v-if="row.status !== 'withdrawn'" type="button" class="m-btn m-subtle"
                      :aria-label="'Modifica adesione di ' + row.nickname" @click="edit(row)">
                      <MasterIcon name="edit" :size="16" /> Modifica
                    </button>
                  </td>
                </tr>
                <tr v-if="!data.enrollments.length"><td colspan="11" class="fs-empty">Nessuna adesione corrispondente.</td></tr>
              </tbody>
            </table>
          </div>
          <div v-if="lastPage > 1" class="fs-pager">
            <span>{{ data.total }} adesioni · Pagina {{ page }} di {{ lastPage }}</span>
            <button type="button" class="m-btn" :disabled="page <= 1" @click="changePage(-1)">Precedente</button>
            <button type="button" class="m-btn" :disabled="page >= lastPage" @click="changePage(1)">Successiva</button>
          </div>
        </div>
        <p v-else-if="loading" class="m-muted-text" role="status">Aggiornamento adesioni…</p>
      </section>
    </template>

    <MasterDialog v-if="editing" title="Modifica adesione" :description="editing.nickname + ' · ' + editing.organization"
      :busy="saveBusy" @close="editing = null">
      <form id="fan-stories-edit" class="m-stack" @submit.prevent="save">
        <label class="m-field">Stato
          <select v-model="editing.status" :disabled="saveBusy">
            <option v-for="(label, value) in statuses" :key="value" :value="value">{{ label }}</option>
          </select>
        </label>
        <p v-if="editing.status === 'withdrawn'" class="m-muted-text">La rinuncia chiude la scheda, rimuove il recapito dall’elenco e cancella le note interne.</p>
        <template v-else>
          <label class="m-field">Note interne
            <textarea v-model="editing.notes" maxlength="1500" rows="4" :disabled="saveBusy" />
          </label>
          <label v-if="needsEligibility || editing.eligibility_confirmed" class="fs-verify">
            <input v-model="editing.eligibility_confirmed" type="checkbox" :disabled="saveBusy" />
            <span>Ho verificato che il tifoso è maggiorenne oppure ho coinvolto un genitore o tutore e raccolto la sua autorizzazione all’intervista.</span>
          </label>
          <p v-if="editing.status === 'published'" class="m-muted-text">Prima della pubblicazione, raccogli separatamente le autorizzazioni all’uso di immagini, voce e intervista.</p>
        </template>
        <p v-if="saveError" role="alert" class="fs-notice">{{ saveError }}</p>
      </form>
      <template #actions>
        <button type="button" class="m-btn" :disabled="saveBusy" @click="editing = null">Annulla</button>
        <button type="submit" class="m-btn m-primary" form="fan-stories-edit"
          :disabled="saveBusy || (needsEligibility && !editing.eligibility_confirmed)">
          {{ saveBusy ? 'Salvataggio…' : 'Salva' }}
        </button>
      </template>
    </MasterDialog>
  </div>
</template>

<style scoped>
.fs-configuration { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 330px), 1fr)); gap: 12px; }
.fs-setting { display: flex; align-items: end; justify-content: space-between; gap: 12px; padding: 12px; border: 1px solid var(--m-line); border-radius: 10px; }
.fs-setting > span { display: grid; gap: 4px; font-size: 13px; }
.fs-setting > label { flex: 1; }
.fs-setting button { flex: none; }
.fs-filters > label { min-width: min(100%, 172px); }
.fs-filters > label:first-child { flex: 1; }
.fs-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 125px), 1fr)); gap: 8px; margin: 0; }
.fs-metrics > div { display: flex; flex-direction: column; gap: 5px; padding: 10px; border: 1px solid var(--m-line); border-radius: 9px; background: var(--m-canvas, #f8fafc); }
.fs-metrics dt, .fs-dim { color: var(--m-muted); font-size: 12px; }
.fs-metrics dd { margin: auto 0 0; color: var(--m-ink); font-size: 22px; font-weight: 760; font-variant-numeric: tabular-nums; }
.fs-table { min-width: 910px; }
.fs-table th, .fs-table td { min-width: 52px; padding-inline: 8px; overflow-wrap: normal; }
.fs-table th:nth-child(7) { min-width: 77px; }
.fs-table td:nth-child(3) { white-space: nowrap; }
.fs-table th:last-child, .fs-table td:last-child:not([colspan]) {
  position: sticky;
  right: 0;
  min-width: 92px;
  border-left: 1px solid var(--m-line);
}
.fs-table td:last-child:not([colspan]) { background: var(--m-surface); }
.fs-table td:last-child .m-btn { white-space: nowrap; }
.fs-sort { padding: 0; border: 0; background: transparent; color: inherit; text-align: left; font: inherit; cursor: pointer; }
.fs-sort:hover { text-decoration: underline; }
.fs-dim { display: block; margin-top: 2px; }
.fs-notes { display: -webkit-box; overflow: hidden; max-width: 18ch; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.fs-status { display: inline-block; min-width: max-content; padding: 4px 7px; border-radius: 6px; color: var(--m-ink); background: #edf0f5; font-size: 12px; font-weight: 675; }
.fs-status-available, .fs-status-contacted, .fs-status-scheduled { color: #244b92; background: #eaf0fd; }
.fs-status-interviewed, .fs-status-published { color: #145143; background: #e7f7f0; }
.fs-status-withdrawn { color: #8d3140; background: #fcecef; }
.fs-pager { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; font-size: 13px; }
.fs-pager > span { margin-right: auto; }
.fs-verify { display: flex; align-items: flex-start; gap: 8px; font-size: 13px; }
.fs-verify input { margin-top: 3px; flex: none; }
.fs-notice { padding: 8px 11px; border-left: 3px solid var(--m-accent); background: var(--m-accent-soft); }
.fs-empty { height: 100px; text-align: center; color: var(--m-muted); }
</style>
