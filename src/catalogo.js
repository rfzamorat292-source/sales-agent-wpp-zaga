// Sincroniza el catálogo desde archivos .xls (listados del sistema) alojados en Google Drive.
import * as XLSX from 'xlsx';
import * as db from './db.js';

const MARCAS = { VOLVO: 'Volvo', SCANIA: 'Scania', MB: 'Mercedes-Benz', MERCEDES: 'Mercedes-Benz', MACK: 'Mack', KENWORTH: 'Kenworth', KW: 'Kenworth',
  FREIGHTLINER: 'Freightliner', FL: 'Freightliner', INTER: 'International', INTERNATIONAL: 'International', VW: 'Volkswagen', IVECO: 'Iveco',
  HINO: 'Hino', ISUZU: 'Isuzu', FORD: 'Ford', PETERBILT: 'Peterbilt', DAF: 'DAF', MAN: 'MAN', HYUNDAI: 'Hyundai' };
const UBIC = { DEL: 'delantero', POST: 'posterior', AUX: 'auxiliar', TRAS: 'posterior' };
const ORD = { 1: 'primera', 2: 'segunda', 3: 'tercera', 4: 'cuarta', 5: 'quinta', 6: 'sexta' };
const lim = (x) => x.toUpperCase().replace(/^[.,()]+|[.,()]+$/g, '');

export function analizar(desc) {
  const w = desc.replace(/\s+/g, ' ').trim().replace(/^[?"]+/, '').split(' ');
  const i = w.findIndex((x) => MARCAS[lim(x)]);
  const resto = i >= 0 ? w.slice(i + 1) : w;
  const ub = UBIC[lim(resto.find((x) => UBIC[lim(x)]) || '')] || '';
  const modelo = []; for (const x of resto) { if (UBIC[lim(x)]) break; modelo.push(x); }
  const m = w.join(' ').match(/(\d)\s*[°º]/);
  const marca = i >= 0 ? MARCAS[lim(w[i])] : '';
  const comp = [marca && `Vehículo: ${marca} ${modelo.slice(0, 3).join(' ')}`.trim(), ub && `Ubicación: ${ub}`,
    m && `Posición en paquete: ${ORD[m[1]] || m[1]}${m[1] === '1' ? ' (hoja madre)' : ''}`].filter(Boolean).join(' | ');
  return { nombre: w.join(' '), parte: i > 0 ? w.slice(0, i).join(' ') : '', comp };
}

// Filas del listado: [codVolvo, codMarca, descripción, marca, _, UM, ubicación, stock, costo, P.Vta1 USD]
export function leerListado(buf) {
  const h = XLSX.read(buf, { type: 'buffer' });
  const filas = XLSX.utils.sheet_to_json(h.Sheets[h.SheetNames[0]], { header: 1, defval: '' });
  const out = [];
  for (const r of filas.slice(8)) {
    const usd = parseFloat(r[9]);
    if (!r[2] || !r[3] || !(usd >= 0) || r[9] === '') continue;
    out.push({ cv: String(r[0]).trim(), cm: String(r[1]).trim(), desc: String(r[2]), marca: String(r[3]).trim(), ubic: String(r[6] || '-'), stock: parseInt(r[7]) || 0, usd });
  }
  return out;
}

export function aplicar(items, tc) {
  const vistos = new Set(), prod = [], precios = [];
  for (const x of items) {
    const base = x.cv || x.cm; const sku = vistos.has(base) ? `${base}-${x.cm}` : base; vistos.add(sku);
    const a = analizar(x.desc);
    prod.push({ sku, nombre: a.nombre, descripcion: `Marca ${x.marca} | Cód. marca ${x.cm} | Ubic. ${x.ubic}`, categoria: a.parte || x.marca, compatibilidad: a.comp, stock: x.stock, activo: '1' });
    precios.push({ sku, lista: 'general', precio: (Math.round(x.usd * tc * 100) / 100).toFixed(2) });
  }
  const viejos = db.exportar('productos').filter((p) => p.activo && !vistos.has(p.sku)).map((p) => ({ ...p, activo: '0' }));
  db.importar('productos', [...prod, ...viejos.map((p) => ({ ...p, stock: String(p.stock) }))]);
  db.importar('precios', precios);
  return { activos: prod.length, desactivados: viejos.length };
}

const idDrive = (u) => /[-\w]{25,}/.exec(String(u).replace(/^.*\/d\//, ''))?.[0];

async function descargar(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(60000) });
  const buf = Buffer.from(await r.arrayBuffer());
  if (!r.ok || !['d0cf11e0', '504b0304'].includes(buf.subarray(0, 4).toString('hex'))) throw new Error(`No pude descargar un .xls válido (${r.status}).`);
  return buf;
}

export async function sincronizar(cfg, env = process.env) {
  const c = cfg.catalogo; let urls = [];
  if (c?.carpeta) {
    const key = env.GOOGLE_API_KEY; if (!key) throw new Error('Falta GOOGLE_API_KEY en el entorno.');
    const fid = idDrive(c.carpeta); if (!fid) throw new Error('Enlace de carpeta inválido.');
    const r = await fetch(`https://www.googleapis.com/drive/v3/files?q=${encodeURIComponent(`'${fid}' in parents and trashed=false`)}&fields=files(id,name,mimeType)&pageSize=100&supportsAllDrives=true&includeItemsFromAllDrives=true&key=${key}`, { signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`No pude leer la carpeta de Drive (${r.status}). ¿Está compartida con "cualquiera con el enlace" y la clave es válida?`);
    const files = (await r.json()).files;
    const GS = 'application/vnd.google-apps.spreadsheet';
    urls = files.filter((f) => f.mimeType === GS || /\.xlsx?$/i.test(f.name)).map((f) => f.mimeType === GS
      ? `https://www.googleapis.com/drive/v3/files/${f.id}/export?mimeType=application/vnd.openxmlformats-officedocument.spreadsheetml.sheet&key=${key}`
      : `https://www.googleapis.com/drive/v3/files/${f.id}?alt=media&supportsAllDrives=true&key=${key}`);
    if (!urls.length) throw new Error(`La carpeta no tiene archivos Excel directos. Veo: ${files.map((f) => `${f.name} [${f.mimeType}]`).join(', ') || '(vacía)'}`);
  } else urls = (c?.archivos || []).map((u) => `https://drive.google.com/uc?export=download&id=${idDrive(u)}`);
  if (!urls.length) throw new Error('No hay archivos .xls en catalogo.carpeta / catalogo.archivos');
  let items = [];
  for (const u of urls) items = items.concat(leerListado(await descargar(u)));
  if (items.length < (c.minimo_productos ?? 100)) throw new Error(`Solo ${items.length} productos; abortado para no dañar el catálogo.`);
  return aplicar(items, c.tipo_cambio_referencial ?? 3.7);
}

export function programar(config, log = console) {
  let ultimo = '';
  const tick = async () => {
    const cfg = config(), c = cfg.catalogo; if (!c?.carpeta && !c?.archivos?.length) return;
    const f = new Intl.DateTimeFormat('en-CA', { timeZone: cfg.negocio.zona_horaria, dateStyle: 'short', timeStyle: 'short', hourCycle: 'h23' }).format(new Date());
    const [dia, hora] = f.split(', '); if (hora.slice(0, 2) < (c.hora ?? 7) || ultimo === dia) return;
    ultimo = dia;
    try { log.log('Catálogo actualizado:', await sincronizar(cfg)); } catch (e) { ultimo = ''; log.error('Sync catálogo falló:', e.message); }
  };
  tick(); return setInterval(tick, 30 * 60e3);
}
