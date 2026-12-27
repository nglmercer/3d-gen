import type { HeadVariant } from '../../core/packs/format';
import { headShapeValue, setHeadShape, type LoadedHead } from '../../core/packs/heads';
import { onPacksChange } from '../../core/packs/registry';
import type { Ctx } from './context';
import { sliderControl } from './controls';
import { el } from './dom';
import { headHint, headOptions, selectedHead } from './head-style';

/** The requested style stays selected when the body changes, even if only one variant exists. */
export function packHeadPanel({ store }: Ctx) {
  const box = el('div', { id: 'head-styles' });
  const shapes = el('div', { id: 'head-shapes' });
  const select = el('select', { id: 'head-style' });
  const row = el('label', { className: 'ctl wide' }, el('span', { textContent: 'Head style' }), select);
  const hint = el('div', { className: 'hint', role: 'status' });
  select.addEventListener('change', () => store.replaceAll({ ...store.params, headStyle: select.value, headShapes: undefined }));
  box.append(row, hint);

  // Reuse the current rows while dragging. Discard old ones on a style, body or pack change.
  let active: LoadedHead | undefined;
  let variant: HeadVariant | undefined;
  let sliders: ReturnType<typeof sliderControl>[] = [];
  const showShapes = (next: HeadVariant | undefined) => {
    if (next === variant) {
      for (const s of sliders) s.show();
      return;
    }
    variant = next;
    const controls = variant?.shapes ?? [];
    sliders = controls.map((shape) => sliderControl(
      shape.name, () => headShapeValue(shape, store.params.headShapes),
      (value) => store.set({ headShapes: setHeadShape(controls, store.params.headShapes, shape.id, value) }),
      shape.min, shape.max, 'any', undefined, shape.default,
    ));
    shapes.replaceChildren();
    if (sliders.length && active) shapes.append(el('div', { className: 'sub', textContent: active.name }), ...sliders.map((s) => s.row));
  };

  const show = () => {
    const p = store.params;
    active = selectedHead(p);
    showShapes(active?.head.variants[p.gender >= 0.5 ? 'male' : 'female']);
    const id = p.headStyle ?? 'human';
    if (select.value !== id) {
      select.querySelector('option:disabled')?.remove();
      select.value = id;
      if (!select.value) {
        // Keep the missing ID visible and let the user explicitly pick Human instead.
        const missing = new Option(`${id} (unavailable)`, id, false, true);
        missing.disabled = true;
        select.append(missing);
      }
    }
    const message = headHint(p);
    if (hint.textContent !== message) hint.textContent = message;
  };
  const render = () => {
    select.replaceChildren(...headOptions().map((o) => new Option(o.label, o.id)));
    show();
  };
  render();
  store.on('sync', show);
  store.on('params', () => {
    // A gender slider can change which controls are available, even without a style change.
    const previous = variant;
    show();
    if (previous !== variant) store.emit('sync');
  });
  onPacksChange(() => {
    const previous = active;
    render();
    // A new version can replace the geometry even if the style ID stayed the same.
    if (active !== previous) { store.emit('sync'); store.emit('params'); }
  });
  return { box, shapes };
}
