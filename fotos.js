// Fotos dos CMR. Ficam só neste celular (IndexedDB), fora da cópia em texto, que seria grande demais.
// Cada foto pertence a uma página e a um CMR dessa página (pela posição).
import { agoraAbs, instante } from './regras.js';

let bd = null, lista = [];
const LADO = 2400; // chega para ler um CMR inteiro, com menos de 1 MB por foto

const pedido = r => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
/** Só responde depois de estar mesmo gravado. */
function gravar(mexer) {
  if (!bd) return Promise.reject(new Error('Este celular não deixa guardar fotos aqui.'));
  return new Promise((ok, mal) => {
    const t = bd.transaction('fotos', 'readwrite');
    t.oncomplete = () => ok(); t.onerror = t.onabort = () => mal(t.error ?? new Error('Não gravou'));
    mexer(t.objectStore('fotos'));
  });
}

export async function iniciar() {
  const r = indexedDB.open('diario-bordo', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('fotos', { keyPath: 'id' });
  bd = await pedido(r);
  bd.onversionchange = () => bd.close();
  lista = (await pedido(bd.transaction('fotos').objectStore('fotos').getAll())).sort((a, b) => a.feita - b.feita);
}
export const todas = () => lista;
export const daPagina = pagina => lista.filter(f => f.pagina === pagina);
export const doCmr = (pagina, cmr) => lista.filter(f => f.pagina === pagina && f.cmr === cmr);

async function reduzir(arquivo) {
  let img;
  try { img = await createImageBitmap(arquivo); } catch { throw new Error('Não consegui abrir esta foto. Tente tirar outra.'); }
  const k = Math.min(1, LADO / Math.max(img.width, img.height)), c = document.createElement('canvas');
  c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); img.close();
  const b = await new Promise(ok => c.toBlob(ok, 'image/jpeg', .85));
  if (!b) throw new Error('Não consegui preparar esta foto. Tente outra vez.');
  return b;
}
export async function juntar(pagina, cmr, arquivo) {
  const f = { id: crypto.randomUUID(), pagina, cmr, feita: agoraAbs(), enviada: false, arquivo: await reduzir(arquivo) };
  await gravar(s => s.put(f));
  lista.push(f);
  return f;
}
export async function repor(fotos) { await gravar(s => fotos.forEach(f => s.put(f))); lista = [...lista.filter(f => !fotos.some(x => x.id === f.id)), ...fotos].sort((a, b) => a.feita - b.feita); }
export async function apagar(fotos) { await gravar(s => fotos.forEach(f => s.delete(f.id))); lista = lista.filter(f => !fotos.some(x => x.id === f.id)); }
export async function marcarEnviadas(fotos) { await gravar(s => fotos.forEach(f => s.put({ ...f, enviada: true }))); fotos.forEach(f => { f.enviada = true; }); }

/** CMR-2027-01-05-123456789-1812.jpg: dá para achar no Drive pela data ou pelo número. */
export function nome(f, numero) {
  const q = instante(f.feita), n = String(numero ?? '').normalize('NFD').replace(/[^A-Za-z0-9]+/g, '').slice(0, 40), irmas = doCmr(f.pagina, f.cmr);
  return ['CMR', f.pagina, n || `documento${f.cmr + 1}`, q.hora.replace(':', ''), irmas.length > 1 && irmas.indexOf(f) + 1].filter(Boolean).join('-') + '.jpg';
}
