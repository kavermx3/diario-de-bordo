// Envia o diário para o Google Drive dele, por uma ponte que corre na conta dele (pasta "ponte", não publicada).
// Tudo fica primeiro no celular. Aqui só se compara o que há com o que já subiu e manda-se a diferença:
// sem internet nada se perde, sobe depois. No Drive nada é apagado.
import { idDe } from './regras.js';
import * as D from './dados.js';
import * as F from './fotos.js';

const K = 'diario-bordo:nuvem', CODIGO = /AKfy[\w-]{20,200}\.[0-9a-f]{64}(?![0-9a-f])/, LOTE = 100;
const VAZIO = () => ({ codigo: '', paginas: {}, soltos: {}, pdfs: {}, ultimo: 0 });
let est = VAZIO(), correndo = null, outraVez = false, erro = '', falhas = 0, relogio = 0, avisar = () => {}, fazerPdf = null;

export class Falha extends Error { constructor(tipo) { super(tipo); this.tipo = tipo; } }
export const ligado = () => !!est.codigo;
function lerEstado() {
  try { const e = JSON.parse(localStorage.getItem(K)); est = e && typeof e.codigo === 'string' ? { ...VAZIO(), ...e } : VAZIO(); } catch { est = VAZIO(); }
}
const guardarEstado = () => { if (est.codigo) localStorage.setItem(K, JSON.stringify(est)); else localStorage.removeItem(K); };

// ---------- falar com a ponte ----------
async function pedir(op, dados = {}, codigo = est.codigo) {
  const [id, chave] = codigo.split('.'), c = new AbortController(), t = setTimeout(() => c.abort(), op === 'arquivo' || op === 'tudo' ? 180000 : 60000);
  let texto, r;
  try {
    // text/plain: o Google não responde à pergunta prévia que o navegador faria com outro tipo
    const resp = await fetch(`https://script.google.com/macros/s/${id}/exec`, { method: 'POST', body: JSON.stringify({ chave, op, ...dados }), headers: { 'Content-Type': 'text/plain;charset=utf-8' }, credentials: 'omit', cache: 'no-store', signal: c.signal });
    texto = await resp.text();
  } catch { throw new Falha('rede'); } finally { clearTimeout(t); }
  try { r = JSON.parse(texto); } catch { throw new Falha('falhou'); } // uma página de erro do Google
  if (r?.ok !== true) throw new Falha(typeof r?.erro === 'string' ? r.erro : 'falhou');
  return r;
}
async function emBase64(blob) {
  const b = new Uint8Array(await blob.arrayBuffer()), p = [];
  for (let i = 0; i < b.length; i += 32768) p.push(String.fromCharCode(...b.subarray(i, i + 32768)));
  return btoa(p.join(''));
}

// ---------- o que falta subir ----------
/** Impressão curta de um valor, só para notar que mudou. */
function marca(v) { const s = JSON.stringify(v); let a = 5381, b = 52711; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = (a * 33 ^ c) >>> 0; b = (b * 31 + c) >>> 0; } return `${s.length}-${a}-${b}`; }
function soltos() {
  const { nome, partida } = D.cfg(), l = [];
  if (D.cartao()) l.push(['cartao', D.cartao()]);
  if (nome || partida.data) l.push(['ajustes', { nome, partida }]);
  return l.filter(([n, v]) => est.soltos[n] !== marca(v));
}
const paginasPorSubir = () => [...D.todos().filter(d => est.paginas[idDe(d)] !== d.alterado).map(d => ({ ...d, id: idDe(d) })), ...D.apagadas()];
const pdfsPorSubir = () => Object.keys(est.pdfs).filter(id => D.ler(id) && est.pdfs[id] !== D.ler(id).alterado);
const fotosPorSubir = () => F.todas().filter(f => !f.enviada);
export function falta() {
  const paginas = paginasPorSubir().length, fotos = fotosPorSubir().length;
  return { paginas, fotos, tudo: paginas + fotos + soltos().length + pdfsPorSubir().length };
}

/** O nome diz a data e o CMR; os códigos no fim ligam a foto à página e não deixam duas ficarem com o mesmo nome. */
const nomeDaFoto = f => F.nome(f, D.ler(f.pagina)?.cmrs).replace(/\.jpg$/, `-${String(f.cmrId ?? '').slice(0, 8)}-${f.id.slice(0, 4)}.jpg`);

async function passagem() {
  for (let l; (l = paginasPorSubir().slice(0, LOTE)).length;) {
    await pedir('paginas', { paginas: l });
    for (const d of l) if (d.apagada) { D.esquecerApagada(d.id, d.alterado); delete est.paginas[d.id]; delete est.pdfs[d.id]; } else est.paginas[d.id] = d.alterado;
    guardarEstado();
  }
  for (const [nome, valor] of soltos()) {
    await pedir('solto', { nome, valor: { ...valor, quando: Date.now() } });
    est.soltos[nome] = marca(valor); guardarEstado();
  }
  for (const id of pdfsPorSubir()) {
    const d = D.ler(id), alterado = d?.alterado;
    let pdf = null;
    try { pdf = d && fazerPdf?.(d); } catch (e) { console.error('PDF que não saiu:', e); } // não prende o resto
    if (!pdf) { est.pdfs[id] = alterado; continue; }
    await pedir('arquivo', { nome: `diario-${id}.pdf`, base64: await emBase64(new Blob([pdf])) });
    est.pdfs[id] = alterado; guardarEstado();
  }
  if (await F.pronto()) for (const f of fotosPorSubir()) {
    await pedir('arquivo', { nome: nomeDaFoto(f), base64: await emBase64(f.arquivo) });
    await F.marcarEnviadas([f]);
    avisar('foto');
  }
}

/** Sobe tudo o que falta. Responde true se ficou tudo no Drive. Nunca lança erro: o motivo fica em estado(). */
export function sincronizar() {
  if (!ligado()) return Promise.resolve(false);
  if (correndo) { outraVez = true; return correndo; }
  clearTimeout(relogio);
  const codigo = est.codigo;
  correndo = (async () => {
    try {
      do { outraVez = false; await passagem(); } while (outraVez);
      if (est.codigo !== codigo) return false; // desligado a meio
      est.ultimo = Date.now(); erro = ''; falhas = 0; guardarEstado();
      return true;
    } catch (e) {
      if (!(e instanceof Falha)) console.error(e);
      erro = e instanceof Falha ? e.tipo : 'falhou';
      if (erro !== 'chave') agendar(Math.min(9e5, 2e4 * 2 ** falhas++)); // com o código recusado, insistir não adianta
      return false;
    } finally { correndo = null; avisar('fim'); }
  })();
  avisar('inicio');
  return correndo;
}
function agendar(ms) { clearTimeout(relogio); relogio = setTimeout(sincronizar, ms); }

/** O botão Salvar: sobe já, com o PDF da página. O PDF acompanha as mudanças seguintes. */
export function salvar(id) { if (ligado() && !(id in est.pdfs)) { est.pdfs[id] = -1; guardarEstado(); } return sincronizar(); }

// ---------- ligar e trazer ----------
/** Junta o que está no Drive ao que está aqui: de cada página fica a mexida por último. */
async function puxar(codigo) {
  const t = await pedir('tudo', {}, codigo), l = (Array.isArray(t.paginas) ? t.paginas : []).filter(p => p && typeof p.id === 'string' && Number.isFinite(p.alterado));
  const fora = new Map(D.apagadas().map(a => [a.id, a.alterado])), paginas = {};
  const r = D.repor(JSON.stringify({ app: 'diario-de-bordo', dias: l.filter(p => !p.apagada && !(fora.get(p.id) >= p.alterado)), cfg: t.ajustes ?? {}, cartao: t.cartao ?? null }));
  for (const p of l) {
    const minha = D.ler(p.id);
    if (!p.apagada) paginas[p.id] = p.alterado;
    // apagada noutro celular depois da última mexida aqui; se tiver fotos, fica
    else if (minha && p.alterado > minha.alterado && !F.daPagina(p.id).length) D.tirar(p.id);
  }
  return { paginas, vieram: r.repostos, fotos: Array.isArray(t.fotos) ? t.fotos.length : 0 };
}
/** "texto" pode ser o código ou o conteúdo do arquivo do Drive. Lança Falha se não servir; nesse caso nada muda. */
export async function ligar(texto) {
  const codigo = CODIGO.exec(String(texto ?? '').replace(/\s+/g, ''))?.[0];
  if (!codigo) throw new Falha('codigo');
  await F.pronto();
  const r = await puxar(codigo);
  est = { ...VAZIO(), codigo, paginas: r.paginas }; erro = ''; falhas = 0;
  guardarEstado();
  sincronizar();
  return r;
}
export async function trazer() { const r = await puxar(est.codigo); Object.assign(est.paginas, r.paginas); guardarEstado(); sincronizar(); return r; }
export function desligar() { est = VAZIO(); erro = ''; clearTimeout(relogio); guardarEstado(); avisar('fim'); }
export const estado = () => ({ ligado: ligado(), correndo: !!correndo, erro, ultimo: est.ultimo, falta: ligado() ? falta() : null });

/** "aoAvisar" é chamado quando começa, quando sobe uma foto e quando acaba. "pdf" faz o PDF de uma página. */
export function iniciar({ aoAvisar, pdf }) {
  avisar = aoAvisar; fazerPdf = pdf;
  lerEstado();
  const jaSeFaltar = () => { if (ligado() && erro !== 'chave' && falta().tudo) sincronizar(); };
  D.quandoMudar(() => { if (ligado() && erro !== 'chave') { agendar(4000); avisar('mudou'); } });
  addEventListener('online', () => { falhas = 0; jaSeFaltar(); });
  // ao sair do app não se espera: é a última hipótese antes de o Android o parar
  document.addEventListener('visibilitychange', () => { if (!document.hidden && !correndo) lerEstado(); jaSeFaltar(); });
  F.pronto().then(jaSeFaltar);
}
