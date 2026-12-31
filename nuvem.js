// Envia o diário para o Google Drive dele, por uma ponte que corre na conta dele (pasta "ponte", não publicada).
// Tudo fica primeiro no celular. Aqui só se compara o que há com o que já subiu e manda-se a diferença:
// sem internet nada se perde, sobe depois. No Drive nada é apagado.
import { idDe } from './regras.js';
import * as D from './dados.js';
import * as F from './fotos.js';

const K = 'diario-bordo:nuvem', CODIGO = /AKfy[\w-]{20,200}\.[0-9a-f]{64}/, LOTE = 100;
const VAZIO = () => ({ codigo: '', paginas: {}, soltos: {}, pdfs: {}, ultimo: 0 });
let vez = 0; // sobe quando se liga ou desliga: uma leitura que começou antes já não se aplica
let est = VAZIO(), correndo = null, outraVez = false, erro = '', falhas = 0, relogio = 0, avisar = () => {}, recarregar = D.carregar, fazerPdf = null;

export class Falha extends Error { constructor(tipo) { super(tipo); this.tipo = tipo; } }
export const ligado = () => !!est.codigo;
function lerEstado() {
  try { const e = JSON.parse(localStorage.getItem(K)); est = e && typeof e.codigo === 'string' ? { ...VAZIO(), ...e } : VAZIO(); } catch { est = VAZIO(); }
}
const guardarEstado = () => { if (est.codigo) localStorage.setItem(K, JSON.stringify(est)); else localStorage.removeItem(K); };
/** Muda o estado a partir do que está guardado agora: outra janela pode ter anotado outra coisa entretanto. */
const anotar = f => { lerEstado(); f(est); guardarEstado(); };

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
const destino = () => est.codigo.split('.')[0]; // a implantação, sem a chave
/** A ponte confirmou que esta foto está no Drive a que este celular está ligado? Ter sido enviada por outro aplicativo não conta. */
export const noDrive = f => ligado() && f?.noDrive === destino();
const fotosPorSubir = () => F.todas().filter(f => !noDrive(f));
export function falta() {
  const paginas = paginasPorSubir().length, fotos = fotosPorSubir().length;
  return { paginas, fotos, tudo: paginas + fotos + soltos().length + pdfsPorSubir().length };
}

/** O nome diz a data e o CMR; os códigos no fim ligam a foto à página e não deixam duas ficarem com o mesmo nome. */
const nomeDaFoto = f => F.nome(f, D.ler(f.pagina)?.cmrs).replace(/\.jpg$/, `-${String(f.cmrId ?? '').slice(0, 8)}-${f.id.slice(0, 4)}.jpg`);

/** Uma volta completa, sempre com o mesmo código: se ele desligar ou trocar a meio, para sem anotar nada. */
async function passagem(codigo) {
  const pede = async (op, dados) => { const r = await pedir(op, dados, codigo); lerEstado(); if (est.codigo !== codigo) throw new Falha('trocou'); return r; };
  for (let l; (l = paginasPorSubir().slice(0, LOTE)).length;) {
    // o que o Drive não aceitou, por já ter mais novo, volta na resposta e junta-se ao daqui: nada se perde, e sobe na volta seguinte
    const r = await pede('paginas', { paginas: l }), velhas = new Map((Array.isArray(r.velhas) ? r.velhas : []).map(p => [p.id, p]));
    anotar(e => {
      for (const d of l) {
        const v = velhas.get(d.id);
        if (v) { if (D.conciliar(v)) { if (D.ler(d.id)) e.paginas[d.id] = v.alterado; else delete e.paginas[d.id]; } }
        else if (d.apagada) { D.esquecerApagada(d.id, d.alterado); delete e.paginas[d.id]; delete e.pdfs[d.id]; }
        else e.paginas[d.id] = d.alterado;
      }
    });
    if (velhas.size) avisar('pagina');
  }
  for (const [nome, valor] of soltos()) {
    await pede('solto', { nome, valor: { ...valor, quando: Date.now() } });
    anotar(e => { e.soltos[nome] = marca(valor); });
  }
  for (const id of pdfsPorSubir()) {
    const d = D.ler(id), alterado = d?.alterado;
    let pdf = null;
    try { pdf = d && fazerPdf?.(d); } catch (e) { console.error('PDF que não saiu:', e); } // não prende o resto
    // com a versão da página: se entretanto o Drive já tiver outra mais nova, a ponte não troca o PDF por este
    const r = pdf && await pede('arquivo', { nome: `diario-${id}.pdf`, base64: await emBase64(new Blob([pdf])), pagina: { id, alterado } });
    if (!r?.velha) { anotar(e => { e.pdfs[id] = alterado; }); continue; }
    // recusado: outro celular mandou uma versão mais nova da página enquanto isto corria. Junta-se, e o PDF sai na volta seguinte
    if (r.pagina?.id !== id) throw new Falha('falhou');
    anotar(e => { if (D.conciliar(r.pagina)) e.paginas[id] = r.pagina.alterado; });
    avisar('pagina'); outraVez = true;
  }
  if (await F.pronto()) for (const f of fotosPorSubir()) {
    await pede('arquivo', { nome: nomeDaFoto(f), base64: await emBase64(f.arquivo) });
    await F.marcarNoDrive([f], codigo.split('.')[0]);
    avisar('foto');
  }
}

/** Sobe tudo o que falta. Responde true se ficou tudo no Drive. Nunca lança erro: o motivo fica em estado(). */
export function sincronizar() {
  if (!ligado()) return Promise.resolve(false);
  if (correndo) { outraVez = true; return correndo; }
  clearTimeout(relogio);
  recarregar(); lerEstado(); // outra janela pode ter mudado, enviado ou desligado
  const codigo = est.codigo;
  if (!codigo) return Promise.resolve(false);
  correndo = (async () => {
    try {
      do { outraVez = false; await passagem(codigo); } while (outraVez);
      erro = ''; falhas = 0; anotar(e => { if (e.codigo === codigo) e.ultimo = Date.now(); });
      return est.codigo === codigo;
    } catch (e) {
      if (!(e instanceof Falha)) console.error(e);
      if (est.codigo !== codigo) return false; // desligado ou trocado a meio: este erro já não interessa
      erro = e instanceof Falha ? e.tipo : 'falhou';
      if (erro !== 'chave') agendar(Math.min(9e5, 2e4 * 2 ** falhas++)); // com o código recusado, insistir não adianta
      return false;
    } finally { correndo = null; avisar('fim'); if (est.codigo && est.codigo !== codigo) sincronizar(); }
  })();
  avisar('inicio');
  return correndo;
}
function agendar(ms) { clearTimeout(relogio); relogio = setTimeout(sincronizar, ms); }

/** O botão Salvar: sobe já, com o PDF da página. O PDF acompanha as mudanças seguintes. */
export function salvar(id) { if (ligado() && !(id in est.pdfs)) anotar(e => { if (e.codigo) e.pdfs[id] = -1; }); return sincronizar(); }

/** O PDF desta página mudou sem a página mudar: volta a subir, se já lá estava. */
export function refazerPdf(id) { if (ligado() && id in est.pdfs) anotar(e => { if (id in e.pdfs) e.pdfs[id] = -1; }); }

// ---------- ligar e trazer ----------
/** Junta o que está no Drive ao que está aqui: de cada página fica a mexida por último. */
async function puxar(codigo) {
  const minhaVez = vez, antes = est.codigo;
  await F.pronto(); // sem a lista das fotos, uma página com fotos pareceria não ter nenhuma
  const t = await pedir('tudo', {}, codigo);
  lerEstado();
  // enquanto a resposta vinha, desligou ou ligou outro Drive, aqui ou em outra janela: as páginas de um não passam para o outro
  if (vez !== minhaVez || est.codigo !== antes) throw new Falha('trocou');
  const l = (Array.isArray(t.paginas) ? t.paginas : []).filter(p => p && typeof p.id === 'string' && Number.isFinite(p.alterado));
  const fora = new Map(D.apagadas().map(a => [a.id, a.alterado])), paginas = {};
  // páginas daqui com mudanças que esse Drive nunca viu, e que lá têm outra versão mais nova: juntam-se, não se trocam
  const subiu = id => codigo === est.codigo && est.paginas[id] === D.ler(id).alterado, juntas = new Set();
  let vieram = 0;
  for (const p of l) if (D.ler(p.id) && p.alterado > D.ler(p.id).alterado && !subiu(p.id)) { juntas.add(p.id); if (D.conciliar(p)) vieram++; }
  const r = D.repor(JSON.stringify({ app: 'diario-de-bordo', dias: l.filter(p => !p.apagada && !juntas.has(p.id) && !(fora.get(p.id) >= p.alterado)), cfg: t.ajustes ?? {}, cartao: t.cartao ?? null }));
  for (const p of l) {
    const minha = D.ler(p.id);
    if (!p.apagada) paginas[p.id] = p.alterado;
    // apagada noutro celular depois da última mexida aqui; se tiver fotos, fica
    else if (minha && !juntas.has(p.id) && p.alterado > minha.alterado && !F.daPagina(p.id).length && (F.abriu() || !minha.cmrs.some(c => c.id))) D.tirar(p.id);
  }
  return { paginas, vieram: vieram + r.repostos, fotos: Array.isArray(t.fotos) ? t.fotos.length : 0 };
}
/** "texto" pode ser o código ou o conteúdo do arquivo do Drive. Lança Falha se não servir; nesse caso nada muda. */
export async function ligar(texto) {
  const t = String(texto ?? ''), codigo = (CODIGO.exec(t) ?? CODIGO.exec(t.replace(/\s+/g, '')))?.[0]; // colado, pode vir partido em linhas
  if (!codigo) throw new Falha('codigo');
  vez++; lerEstado();
  const r = await puxar(codigo);
  vez++; est = { ...VAZIO(), codigo, paginas: r.paginas }; erro = ''; falhas = 0;
  guardarEstado();
  sincronizar();
  return r;
}
export async function trazer() {
  lerEstado();
  const codigo = est.codigo, r = await puxar(codigo);
  anotar(e => { if (e.codigo === codigo) Object.assign(e.paginas, r.paginas); });
  sincronizar();
  return r;
}
export function desligar() { vez++; est = VAZIO(); erro = ''; clearTimeout(relogio); guardarEstado(); avisar('fim'); }
export const estado = () => ({ ligado: ligado(), correndo: !!correndo, erro, ultimo: est.ultimo, falta: ligado() ? falta() : null });

/**
 * "aoAvisar" é chamado quando começa, quando sobe uma foto, quando uma página muda pelo Drive ('pagina') e quando acaba.
 * "pdf" faz o PDF de uma página. "reler" lê outra vez o que está guardado, antes de decidir o que falta subir.
 */
export function iniciar({ aoAvisar, pdf, reler = D.carregar }) {
  avisar = aoAvisar; fazerPdf = pdf; recarregar = reler;
  lerEstado();
  const jaSeFaltar = () => { if (ligado() && erro !== 'chave' && falta().tudo) sincronizar(); };
  D.quandoMudar(() => { if (ligado() && erro !== 'chave') { agendar(4000); avisar('mudou'); } });
  addEventListener('online', () => { falhas = 0; jaSeFaltar(); });
  // ao sair do app não se espera: é a última hipótese antes de o Android o parar
  document.addEventListener('visibilitychange', () => { if (!correndo) { if (!document.hidden) recarregar(); lerEstado(); } jaSeFaltar(); });
  F.pronto().then(jaSeFaltar);
}
