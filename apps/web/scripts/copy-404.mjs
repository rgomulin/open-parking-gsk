import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

/**
 * GitHub Pages отдаёт 404.html на неизвестные пути. Копия готового index.html
 * (с уже подставленным VITE_BASE_PATH) заставляет SPA открыть нужный маршрут.
 */
const here = path.dirname(fileURLToPath(import.meta.url));
const dist = path.resolve(here, '..', 'dist');
const indexHtml = await readFile(path.join(dist, 'index.html'), 'utf8');
await writeFile(path.join(dist, '404.html'), indexHtml);
console.log('demo: dist/404.html created from dist/index.html');
