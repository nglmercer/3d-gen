import type { Ctx } from '../ui/context';
import { openLab } from './lab';

export async function openAvatarLab(ctx: Ctx) {
  await ctx.whenIdle();
  const { current, imported } = ctx.store;
  if (imported || !current) throw Error('Build an Ara character first.');
  const params = structuredClone(ctx.store.params);
  const source = current.headSource;
  openLab({
    worker: () => new Worker(new URL('./convert.ts', import.meta.url), { type: 'module' }),
    cameraUrl: new URL(import.meta.env.BASE_URL + 'avatar-camera.js', location.href).href,
    spanish: navigator.language.startsWith('es'),
    sources: [{
      label: 'Ara',
      meta: {
        name: params.name || 'Avatar', author: source?.author || 'Anonymous',
        thirdPartyLicenses: ['MakeHuman character assets (CC0 1.0).',
          source && [source.name, source.author, source.license].filter(Boolean).join(' · ')].filter(Boolean).join(' '),
      },
      load: async () => (await ctx.engine.avatar(params)).data,
    }],
  });
}
