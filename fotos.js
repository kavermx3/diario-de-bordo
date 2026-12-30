// Fotos dos CMR. Ficam só neste celular (IndexedDB), fora da cópia em texto, que seria grande demais.
// Cada foto pertence a uma página e a um CMR dessa página, pelo código do CMR ("cmrId"), que não muda de lugar.
import { agoraAbs, instante } from './regras.js';

let bd = null, lista = [];
const LADO = 2400; // chega para ler um CMR inteiro, com menos de 1 MB por foto

const pedido = r => new Promise((ok, mal) => { r.onsuccess = () => ok(r.result); r.onerror = () => mal(r.error); });
/** Só responde depois de estar mesmo gravado. */
async function gravar(mexer) {
  await pronto();
  if (!bd) return Promise.reject(new Error('Este celular não deixa guardar fotos aqui.'));
  return new Promise((ok, mal) => {
    const t = bd.transaction('fotos', 'readwrite');
    t.oncomplete = () => ok(); t.onerror = t.onabort = () => mal(t.error ?? new Error('Não gravou'));
    mexer(t.objectStore('fotos'));
  });
}

// As fotos apagadas saem logo da tela, mas só saem do celular na abertura seguinte, passado um dia:
// até lá, "Desfazer" não depende de haver espaço para as gravar outra vez.
const APAGADAS = 'diario-bordo:fotos-apagadas', UM_DIA = 864e5;
const lerApagadas = () => { try { const o = JSON.parse(localStorage.getItem(APAGADAS)); return o && typeof o === 'object' ? o : {}; } catch { return {}; } };
const guardarApagadas = o => localStorage.setItem(APAGADAS, JSON.stringify(o));

let abertura = null;
/** Quem tocar antes de o banco abrir espera por ele. Devolve false se este celular não o deixa abrir. */
export const pronto = () => (abertura ??= iniciar()).then(() => true, () => false);
export const abriu = () => !!bd;
export const abrir = () => abertura ??= iniciar();
async function iniciar() {
  const r = indexedDB.open('diario-bordo', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('fotos', { keyPath: 'id' });
  const b = await pedido(r);
  b.onversionchange = () => b.close();
  const tudo = (await pedido(b.transaction('fotos').objectStore('fotos').getAll())).sort((a, b) => a.feita - b.feita), fora = lerApagadas();
  lista = tudo.filter(f => !fora[f.id]);
  bd = b; // só agora: com a lista por ler, uma página com fotos pareceria não ter nenhuma
  const velhas = Object.keys(fora).filter(id => !(Date.now() - fora[id] < UM_DIA));
  if (velhas.length) limpar(velhas);
}
async function limpar(velhas) {
  try {
    await gravar(s => velhas.forEach(id => s.delete(id)));
    const resta = lerApagadas(); velhas.forEach(id => delete resta[id]); guardarApagadas(resta);
  } catch (e) { console.error('Fotos apagadas por limpar:', e); }
}
export const todas = () => lista;
export const daPagina = pagina => lista.filter(f => f.pagina === pagina);
export const doCmr = (pagina, c) => c?.id ? lista.filter(f => f.pagina === pagina && f.cmrId === c.id) : [];
/** Fotos da página cujo CMR já não está lá: continuam a ver-se, à parte. */
export const soltas = (pagina, cmrs) => lista.filter(f => f.pagina === pagina && !cmrs.some(c => c.id && c.id === f.cmrId));
/** Fotos da versão que as ligava pela posição do CMR. */
export const semCodigo = () => lista.filter(f => !f.cmrId);
export async function ligar(f, cmrId) { const { cmr, ...nova } = f; nova.cmrId = cmrId; await gravar(s => s.put(nova)); lista = lista.map(x => x.id === f.id ? nova : x); }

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
export async function juntar(pagina, cmrId, arquivo) {
  const f = { id: crypto.randomUUID(), pagina, cmrId, feita: agoraAbs(), enviada: false, arquivo: await reduzir(arquivo) };
  await gravar(s => s.put(f));
  lista.push(f);
  return f;
}
export function apagar(fotos) {
  const fora = lerApagadas(); fotos.forEach(f => { fora[f.id] = Date.now(); }); guardarApagadas(fora);
  lista = lista.filter(f => !fora[f.id]);
}
export function repor(fotos) {
  const fora = lerApagadas(); fotos.forEach(f => delete fora[f.id]); guardarApagadas(fora);
  lista = [...lista.filter(f => !fotos.some(x => x.id === f.id)), ...fotos].sort((a, b) => a.feita - b.feita);
}
// "enviada" = ele a entregou a algum aplicativo; "noDrive" = a ponte confirmou que a guardou, e em qual Drive.
const anotar = async (fotos, mais) => { await gravar(s => fotos.forEach(f => s.put({ ...f, ...mais }))); fotos.forEach(f => Object.assign(f, mais)); };
export const marcarEnviadas = fotos => anotar(fotos, { enviada: true });
export const marcarNoDrive = (fotos, destino) => anotar(fotos, { noDrive: destino });

/** CMR-2027-01-05-123456789-1812.jpg: dá para achar no Drive pela data ou pelo número. */
export function nome(f, cmrs = []) {
  const i = cmrs.findIndex(c => c.id === f.cmrId), irmas = lista.filter(x => x.pagina === f.pagina && x.cmrId === f.cmrId);
  const q = instante(f.feita), n = String(cmrs[i]?.numero ?? '').normalize('NFD').replace(/[^A-Za-z0-9]+/g, '').slice(0, 40);
  return ['CMR', f.pagina, n || `documento${i < 0 ? '' : i + 1}`, q.hora.replace(':', ''), irmas.length > 1 && irmas.indexOf(f) + 1].filter(Boolean).join('-') + '.jpg';
}
