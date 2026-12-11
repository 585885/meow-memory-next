import fs from 'node:fs';
import path from 'node:path';
const src = 'C:/Users/Administrator/AppData/Roaming/npm/node_modules/@deepseek-ai/dsh/node_modules/@deepseek-ai';
const dst = 'C:/Agent/meow-memory-next/node_modules/@deepseek-ai';
for (const p of ['dsh-llm', 'dsh', 'dsh-app-boot']) {
  const t = path.join(dst, p);
  if (fs.existsSync(t)) { console.log('exists', p); continue; }
  fs.symlinkSync(path.join(src, p), t, 'junction');
  console.log('linked', p);
}
console.log(fs.readdirSync(dst).join(','));
