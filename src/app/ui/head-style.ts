import type { HumanParams } from '../../core/params';
import { packHead, packHeads } from '../../core/packs/heads';

/** A saved style can stay selected even while a missing pack or body variant falls back to Human. */
export const selectedHead = (p: HumanParams) => packHead(p.headStyle, p.gender >= 0.5 ? 'male' : 'female');
export const headKind = (p: HumanParams) => p.headStyle === 'anime' ? 'anime' : selectedHead(p) ? 'pack' : 'human';

export function headOptions() {
  return [
    { id: 'human', label: 'Human' }, { id: 'anime', label: 'Anime' },
    ...packHeads().map((s) => ({ id: s.id, label: `${s.name} · ${s.pack.name}` })),
  ];
}

export function headHint(p: HumanParams) {
  if (!p.headStyle?.includes('/')) return '';
  const body = p.gender >= 0.5 ? 'male' : 'female';
  const style = selectedHead(p);
  if (style) return style.head.variants[body]?.shapes?.length ? 'Adjust this style in Face details.' : '';
  return packHeads().some((s) => s.id === p.headStyle)
    ? `Using Human. This style has no ${body === 'male' ? 'masculine' : 'feminine'} version.`
    : `Using Human. Reload the pack for ${p.headStyle} to restore your style.`;
}
