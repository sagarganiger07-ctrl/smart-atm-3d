import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { viteSingleFile } from 'vite-plugin-singlefile';

// Decode embedded data: fonts directly; XHR to data: URLs is blocked on hosted pages.
const inlineSceneFont = {
  name: 'inline-scene-font',
  transform(code: string, id: string) {
    if (!id.includes('troika-three-text')) return;
    const at = 'const request = new XMLHttpRequest();';
    if (!code.includes(at)) throw new Error('troika font loader changed');
    return code.replace(at, `if (url.startsWith('data:')) {
      Promise.resolve().then(() => {
        const f = fontParser(Uint8Array.from(atob(url.split(',')[1]), c => c.charCodeAt(0)).buffer);
        f.src = url;
        callback(f);
      }).catch(onError);
      return;
    }
    ${at}`);
  },
};
const searchMeta = {
  name: 'search-meta',
  transformIndexHtml: (h: string) => h.replace('</title>', '</title>\n    <meta name="claude:search" content="Interactive 3D ATM simulator. Insert a card, enter the PIN and withdraw rupee notes, then see how a bounded dynamic programming algorithm picks the fewest notes. Compares it with a greedy method and lets you edit the cartridge stock. Dark interface with an orange 3D cash machine.">'),
};
export default defineConfig({ plugins: [searchMeta, inlineSceneFont, react(), viteSingleFile()] });
