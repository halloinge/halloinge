// scripts/update-imports.js
import fs from 'fs/promises';
import path from 'path';

async function walk(dir) {
  for (const name of await fs.readdir(dir)) {
    const full = path.join(dir, name);
    const stat = await fs.stat(full);
    if (stat.isDirectory()) {
      if (name === 'node_modules') continue;
      await walk(full);
    } else if (/\.(js|cjs)$/.test(name)) {
      let src = await fs.readFile(full, 'utf8');
      const orig = src;
      // require('./foo') → require('./foo.cjs')
      src = src.replace(/(require\(['"])(\.\.?\/[^'"]+)(['"]\))/g, (_, p, rel, q) => `${p}${rel}.cjs${q}`);
      // import … from './foo'
      src = src.replace(/(from ['"])(\.\.?\/[^'"]+)(['"])/g, (_, p, rel, q) => `${p}${rel}.cjs${q}`);
      if (src !== orig) {
        await fs.writeFile(full, src, 'utf8');
        console.log(`✔ Updated imports in ${full}`);
      }
    }
  }
}

walk(process.argv[2] || './src').catch(console.error);
