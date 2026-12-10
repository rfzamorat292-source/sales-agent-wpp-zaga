// Carga los datos de ejemplo (data/ejemplo/*.csv) en la base.
import { readFileSync, existsSync } from 'node:fs';
import * as db from '../src/db.js';
import { parse } from '../src/csv.js';

for (const t of ['productos', 'precios', 'clientes'].filter((t) => existsSync(new URL(`../data/${process.argv[2] || 'ejemplo'}/${t}.csv`, import.meta.url))))
  console.log(t, db.importar(t, parse(readFileSync(new URL(`../data/${process.argv[2] || "ejemplo"}/${t}.csv`, import.meta.url), 'utf8'))));
