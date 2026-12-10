/**
 * Diálogo "Importar / exportar": copia de seguridad y marcadores del navegador.
 */
import { html, raw, setLoading } from '../utils/dom.js';
import { modal } from '../components/modal.js';
import { icon } from '../components/icons.js';
import { plural } from '../utils/format.js';
import { sortCollections } from '../core/selectors.js';
import { readImportFile, buildImportPayload, exportJson, exportCsv, exportBookmarks } from '../services/import-export.js';

const radio = (name, value, label, hint, checked) => html`
  <label class="choice">
    <input type="radio" name="${name}" value="${value}" ${raw(checked ? 'checked' : '')} />
    <span><strong>${label}</strong><span class="choice__hint">${hint}</span></span>
  </label>
`;

/**
 * @param {object} args
 * @param {() => object} args.getState
 * @param {boolean} args.canImport false sin conexión
 * @param {(payload: object) => Promise} args.onImport
 */
export function openDataDialog({ getState, canImport, onImport }) {
  const state = getState();
  const collections = sortCollections(state.collections);

  modal.open({
    title: 'Importar y exportar',
    content: html`
      <div class="modal__body stack data-dialog">
        <section class="stack">
          <h3 class="data-dialog__title">${icon('download', 'sm')} Exportar</h3>
          <p class="text-sm text-muted">Descarga una copia de tus ${plural(state.resources.length, 'recurso', 'recursos')} y ${plural(state.collections.length, 'colección', 'colecciones')}.</p>
          <div class="data-dialog__exports">
            <button class="btn" type="button" data-export="json">${icon('database', 'sm')} Copia de seguridad (JSON)</button>
            <button class="btn" type="button" data-export="csv">${icon('list', 'sm')} Hoja de cálculo (CSV)</button>
            <button class="btn" type="button" data-export="html">${icon('star', 'sm')} Marcadores (HTML)</button>
          </div>
        </section>

        <hr class="divider" />

        <section class="stack">
          <h3 class="data-dialog__title">${icon('upload', 'sm')} Importar</h3>
          <p class="text-sm text-muted">
            Marcadores exportados desde Chrome, Edge, Firefox o Safari (<code>.html</code>) o una copia de seguridad de LinkManager (<code>.json</code>).
          </p>
          ${canImport
            ? html`<label class="dropzone">
                <input type="file" accept=".html,.htm,.json,text/html,application/json" data-import-file />
                ${icon('upload')}
                <span data-file-label>Elige un archivo o arrástralo aquí</span>
              </label>
              <form class="stack" data-import-form hidden>
                <p class="banner" data-import-summary></p>
                <fieldset class="choices">
                  <legend class="field__label">¿Dónde los guardo?</legend>
                  ${radio('mode', 'folders', 'Respetar carpetas', 'Cada carpeta se convierte en una colección y sus subcarpetas en categorías. Se fusionan con las colecciones del mismo nombre.', true)}
                  ${radio('mode', 'inbox', 'Bandeja de entrada', 'Todo sin colección, para organizarlo después. Las carpetas se añaden como tags.', false)}
                  ${collections.length > 0 &&
                  html`${radio('mode', 'collection', 'En una colección', 'Todo dentro de la colección elegida; las carpetas se convierten en categorías.', false)}
                    <select class="select" name="collectionId" aria-label="Colección de destino" disabled>
                      ${collections.map((c) => html`<option value="${c.id}">${c.name}</option>`)}
                    </select>`}
                </fieldset>
                <label class="checkbox"><input type="checkbox" name="skipDuplicates" checked /> Omitir links que ya tengo guardados</label>
                <p class="text-sm text-muted" data-import-preview></p>
                <div class="flex" style="justify-content: flex-end">
                  <button class="btn btn--primary" type="submit">${icon('upload', 'sm')} Importar</button>
                </div>
              </form>`
            : html`<p class="alert">Necesitas conexión para importar.</p>`}
        </section>
      </div>
    `,
    onMount(dialog) {
      const exporters = { json: exportJson, csv: exportCsv, html: exportBookmarks };
      dialog.querySelectorAll('[data-export]').forEach((btn) =>
        btn.addEventListener('click', () => exporters[btn.dataset.export](getState()))
      );

      const fileInput = dialog.querySelector('[data-import-file]');
      if (!fileInput) return;
      const form = dialog.querySelector('[data-import-form]');
      const summary = dialog.querySelector('[data-import-summary]');
      const previewEl = dialog.querySelector('[data-import-preview]');
      const fileLabel = dialog.querySelector('[data-file-label]');
      const dropzone = fileInput.closest('.dropzone');
      let parsed = null;

      const options = () => ({
        mode: form.elements.mode.value,
        collectionId: form.elements.collectionId?.value || '',
        skipDuplicates: form.elements.skipDuplicates.checked,
      });

      function refreshPreview() {
        if (form.elements.collectionId) form.elements.collectionId.disabled = form.elements.mode.value !== 'collection';
        const { payload, duplicates } = buildImportPayload(parsed, getState(), options());
        const parts = [plural(payload.resources.length, 'recurso nuevo', 'recursos nuevos')];
        if (payload.collections.length) parts.push(plural(payload.collections.length, 'colección nueva', 'colecciones nuevas'));
        const newCategories = payload.categories.length + payload.collections.reduce((n, c) => n + c.categories.length, 0);
        if (newCategories) parts.push(plural(newCategories, 'categoría nueva', 'categorías nuevas'));
        if (duplicates) parts.push(`${plural(duplicates, 'duplicado omitido', 'duplicados omitidos')}`);
        previewEl.textContent = `Se crearán: ${parts.join(' · ')}.`;
        form.querySelector('[type="submit"]').disabled = !payload.resources.length && !payload.collections.length;
      }

      async function loadFile(file) {
        if (!file) return;
        fileLabel.textContent = file.name;
        try {
          parsed = await readImportFile(file);
        } catch (error) {
          parsed = null;
          form.hidden = true;
          fileLabel.textContent = error.message || 'No se pudo leer el archivo.';
          return;
        }
        const folders = new Set(parsed.items.map((i) => i.folders[0]).filter(Boolean));
        summary.textContent = `${parsed.format === 'backup' ? 'Copia de seguridad' : 'Marcadores'}: ${plural(parsed.items.length, 'link', 'links')}${
          folders.size ? ` en ${plural(folders.size, 'carpeta', 'carpetas')}` : ''
        }.`;
        form.hidden = false;
        refreshPreview();
      }

      fileInput.addEventListener('change', () => loadFile(fileInput.files[0]));
      ['dragenter', 'dragover'].forEach((type) =>
        dropzone.addEventListener(type, (event) => {
          event.preventDefault();
          dropzone.classList.add('is-over');
        })
      );
      ['dragleave', 'drop'].forEach((type) => dropzone.addEventListener(type, () => dropzone.classList.remove('is-over')));
      dropzone.addEventListener('drop', (event) => {
        event.preventDefault();
        loadFile(event.dataTransfer.files[0]);
      });
      form.addEventListener('change', () => parsed && refreshPreview());

      form.addEventListener('submit', async (event) => {
        event.preventDefault();
        if (!parsed) return;
        const { payload } = buildImportPayload(parsed, getState(), options());
        const button = form.querySelector('[type="submit"]');
        setLoading(button, true);
        try {
          await onImport(payload);
        } catch {
          /* El error ya se notificó. */
        } finally {
          if (button.isConnected) setLoading(button, false);
        }
      });
    },
  });
}
