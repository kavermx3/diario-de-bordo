// Guarda tudo neste celular (localStorage). O envio para o Drive é à parte, em nuvem.js. Uma chave por página: uma estragada não leva as outras.
import { dataValida, paginaNova, lerDuracao, idDe } from './regras.js';

const PRE = 'diario-bordo:';
const chave = d => PRE + 'dia:' + d;
let dias = null, cartaoMem = null;

const CFG = { nome: '', tema: 'auto', partida: { data: '', semana: '', anterior: '', dez: null, reduzidos: null }, ultimaCopia: '' };
let cfgMem = null;

const texto = (v, max = 200) => typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '';
const inteiro = (v, max) => Number.isInteger(v) && v >= 0 && v <= max ? v : null;

/** Aceita só os campos conhecidos: serve para o que está guardado e para a cópia reposta. */
export function limparDia(bruto) {
  if (!bruto || typeof bruto !== 'object' || !dataValida(bruto.data)) return null;
  const d = paginaNova(bruto.data + (bruto.parte === 2 ? '_2' : ''), []);
  for (const k of Object.keys(d)) {
    if (k === 'data' || k === 'parte' || k === 'cmrs' || k === 'condutores' || !(k in bruto)) continue;
    d[k] = typeof d[k] === 'boolean' ? bruto[k] === true : texto(bruto[k], k === 'notas' ? 10000 : 200);
  }
  for (const k of ['kmSaida', 'kmChegada']) d[k] = d[k].replace(/\D/g, '').slice(0, 8);
  if (!['', 'd11', 'd39', 'd9', 's45', 's24'].includes(d.repouso)) d.repouso = '';
  d.condutores = bruto.condutores === 2 ? 2 : 1;
  if (Array.isArray(bruto.cmrs)) {
    const vistos = new Set(), codigo = c => typeof c?.id === 'string' && /^[\w-]{1,40}$/.test(c.id) && !vistos.has(c.id) && vistos.add(c.id);
    const l = bruto.cmrs.slice(0, 50).map(c => ({ numero: texto(c?.numero), reservas: texto(c?.reservas, 1000), ...(codigo(c) ? { id: c.id } : {}) }));
    if (l.length) d.cmrs = l;
  }
  // o que veio do cartão: um arquivo mais novo pode atualizar isto, mas nunca o que foi escrito à mão
  if (bruto.doCartao && typeof bruto.doCartao === 'object') d.doCartao = Object.fromEntries(Object.entries(bruto.doCartao).filter(([k]) => k !== 'doCartao' && Object.hasOwn(d, k)).map(([k, v]) => [k, k === 'condutores' ? v : texto(v)]));
  // o que o cartão mostra, mesmo quando na página ficou outra coisa escrita à mão
  if (bruto.provado && typeof bruto.provado === 'object') d.provado = Object.fromEntries(['inicio', 'fim', 'conducao', 'martelos'].filter(k => texto(bruto.provado[k])).map(k => [k, texto(bruto.provado[k])]));
  // contagem ao vivo: só a última pausa pode estar aberta
  if (Array.isArray(bruto.pausas)) {
    const n = Number.isFinite, l = bruto.pausas.slice(-60).filter((x, i, t) => Array.isArray(x) && n(x[0]) && (n(x[1]) ? x[1] > x[0] : x[1] === null && i === t.length - 1)).map(([a, b]) => [a, b]);
    if (l.length) d.pausas = l;
  }
  if (Number.isFinite(bruto.acerto)) d.acerto = bruto.acerto;
  d.alterado = Number.isFinite(bruto.alterado) ? bruto.alterado : 0;
  return d;
}

function limparCfg(b) {
  const p = b?.partida ?? {};
  const dur = v => lerDuracao(texto(v)) == null ? '' : texto(v);
  return {
    nome: texto(b?.nome), tema: ['auto', 'claro', 'escuro'].includes(b?.tema) ? b.tema : 'auto', ultimaCopia: texto(b?.ultimaCopia),
    partida: { data: dataValida(p.data) ? p.data : '', semana: dur(p.semana), anterior: dur(p.anterior), dez: inteiro(p.dez, 2), reduzidos: inteiro(p.reduzidos, 3) },
  };
}

let mudou = () => {};
/** Chamado sempre que algo fica guardado: é assim que o envio para o Drive sabe que há novidade. */
export const quandoMudar = f => { mudou = f; };

// Páginas apagadas: ficam anotadas até o Drive saber, senão voltavam de lá ao trocar de celular.
const chaveFora = id => PRE + 'apagada:' + id;
export function apagadas() {
  const l = [];
  for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k.startsWith(chaveFora(''))) { const d = lerChave(k); if (d && Number.isFinite(d.alterado)) l.push({ ...d, id: k.slice(chaveFora('').length), apagada: true }); } }
  return l;
}
export function esquecerApagada(id, alterado) { if (!(lerChave(chaveFora(id))?.alterado > alterado)) localStorage.removeItem(chaveFora(id)); }

function lerChave(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }

export function carregar() {
  dias = new Map();
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k.startsWith(PRE + 'dia:')) continue;
    const d = limparDia(lerChave(k));
    if (d) dias.set(idDe(d), d);
  }
  cartaoMem = prepararCartao(lerChave(PRE + 'cartao'));
  cfgMem = limparCfg(lerChave(PRE + 'cfg') ?? CFG);
}
export const todos = () => [...dias.values()];
export const ler = id => dias.get(id) ?? null;
export const cfg = () => cfgMem;

/** Lança erro se o telemóvel recusar; quem chama mostra o aviso. "mesmaData" = mudança interna, que não conta como mexida. */
export function gravar(d, mesmaData = false) {
  const id = idDe(d);
  // sempre para a frente, mesmo que o relógio do celular ande para trás: no Drive fica a versão mais nova
  if (!mesmaData) d.alterado = Math.max(Date.now(), (dias.get(id)?.alterado ?? 0) + 1, (lerChave(chaveFora(id))?.alterado ?? 0) + 1);
  localStorage.setItem(chave(id), JSON.stringify(d));
  localStorage.removeItem(chaveFora(id));
  dias.set(id, d);
  mudou();
}
export function apagar(id) {
  const d = dias.get(id);
  localStorage.removeItem(chave(id)); dias.delete(id);
  try { if (d) localStorage.setItem(chaveFora(id), JSON.stringify({ ...d, alterado: Math.max(Date.now(), d.alterado + 1) })); } catch (e) { console.error(e); }
  mudou();
}
/** Tira daqui uma página que já foi apagada no Drive. */
export function tirar(id) { localStorage.removeItem(chave(id)); dias.delete(id); }

// Blocos de trabalho do último cartão lido, em minutos UTC: { de, ate, t: [[início, fim], …] }.
function prepararCartao(c) {
  const n = Number.isFinite;
  if (!c || !n(c.de) || !n(c.ate) || !Array.isArray(c.t)) return null;
  return { de: c.de, ate: c.ate, t: c.t.slice(-20000).filter(x => Array.isArray(x) && n(x[0]) && n(x[1]) && x[1] > x[0]).map(([a, b]) => [a, b]) };
}
export const cartao = () => cartaoMem;
export function gravarCartao(c) {
  const limpo = prepararCartao(c);
  if (limpo) localStorage.setItem(PRE + 'cartao', JSON.stringify(limpo)); else localStorage.removeItem(PRE + 'cartao');
  cartaoMem = limpo;
  mudou();
}
export function gravarCfg(novo) {
  cfgMem = { ...cfgMem, ...novo };
  localStorage.setItem(PRE + 'cfg', JSON.stringify(cfgMem));
  mudou();
}

export function exportar() {
  const lista = todos().sort((a, b) => idDe(a) < idDe(b) ? -1 : 1);
  return JSON.stringify({ app: 'diario-de-bordo', versao: 1, feitaEm: new Date().toISOString(), cfg: cfgMem, dias: lista, cartao: cartaoMem && JSON.stringify(cartaoMem) }, null, 1);
}

/** Repõe uma cópia sem perder nada: em cada dia fica a versão mexida por último. */
export function repor(conteudo) {
  let b;
  try { b = JSON.parse(conteudo.replace(/^\uFEFF/, '')); } catch { throw new Error('Este arquivo não é uma cópia do Diário de Bordo.'); }
  if (b?.app !== 'diario-de-bordo' || !Array.isArray(b.dias)) throw new Error('Este arquivo não é uma cópia do Diário de Bordo.');
  const r = { repostos: 0, mantidos: 0, recusados: 0, cartao: false };
  for (const bruto of b.dias) {
    const d = limparDia(bruto);
    if (!d) { r.recusados++; continue; }
    const aqui = dias.get(idDe(d));
    if (aqui && aqui.alterado >= d.alterado) { r.mantidos++; continue; }
    // as fotos deste celular estão ligadas ao código de cada CMR: o mesmo número continua com o mesmo código
    for (const c of d.cmrs) {
      const meu = c.numero && aqui?.cmrs.find(x => x.id && x.numero === c.numero);
      if (meu && !d.cmrs.some(x => x !== c && x.id === meu.id)) c.id = meu.id;
    }
    localStorage.setItem(chave(idDe(d)), JSON.stringify(d));
    localStorage.removeItem(chaveFora(idDe(d)));
    dias.set(idDe(d), d);
    r.repostos++;
  }
  const c = limparCfg(b.cfg);
  if (!cfgMem.partida.data && c.partida.data) gravarCfg({ partida: c.partida });
  if (!cfgMem.nome && c.nome) gravarCfg({ nome: c.nome });
  // sem os blocos do cartão, as contas da noite ficariam folgadas demais
  let k = null;
  try { k = prepararCartao(typeof b.cartao === 'string' ? JSON.parse(b.cartao) : b.cartao); } catch { /* cópia sem cartão que se leia */ }
  if (k && (!cartaoMem || k.ate > cartaoMem.ate)) gravarCartao(k);
  r.cartao = !!cartaoMem;
  mudou();
  return r;
}
