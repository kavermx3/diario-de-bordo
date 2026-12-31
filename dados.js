// Guarda tudo neste celular (localStorage). O envio para o Drive é à parte, em nuvem.js. Uma chave por página: uma estragada não leva as outras.
import { dataValida, paginaNova, lerDuracao, idDe, tempoTrabalho, trabalhoAoVivo, supostoSemFim, tirarFimDoCartao, usarCartao, usarPaginas, agoraAbs } from './regras.js';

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
  // contagem ao vivo: só a última pausa pode estar aberta. Com as duas horas iguais, voltou e não marcou quando
  if (Array.isArray(bruto.pausas)) {
    const n = Number.isFinite, l = bruto.pausas.slice(-300).filter((x, i, t) => Array.isArray(x) && n(x[0]) && (n(x[1]) ? x[1] >= x[0] : x[1] === null && i === t.length - 1)).map(([a, b]) => [a, b]);
    if (l.length) d.pausas = l;
    // a pausa que foi uma leitura do cartão a fechar, e não ele
    if (l.some(p => p[1] === bruto.pausaLida && p[1] !== null)) d.pausaLida = bruto.pausaLida;
  }
  if (Number.isFinite(bruto.descanso)) d.descanso = bruto.descanso; // o minuto em que marcou o repouso, numa página sem a hora do início
  if (Number.isFinite(bruto.voltou)) d.voltou = bruto.voltou; // a hora em que o cartão o mostrava a parar, quando ele disse que voltou
  if (Number.isFinite(bruto.acerto?.em) && bruto.acerto.total >= 0 && bruto.acerto.total <= 1440) {
    const { em, total, partes: p } = bruto.acerto;
    d.acerto = { em, total };
    // quando os dois totais foram escritos em minutos diferentes: [[minuto, condução], [minuto, martelos]]
    if (Array.isArray(p) && p.length === 2 && p.every(x => Array.isArray(x) && x[0] >= em && x[0] <= em + 15 && x[1] >= 0) && p[0][1] + p[1][1] === total) d.acerto.partes = p.map(([a, b]) => [a, b]);
    if (bruto.acerto.suposto === true) d.acerto.suposto = true;
    if (supostoSemFim(d)) delete d.acerto;
  }
  if (bruto.vivo === true || Number.isFinite(bruto.acerto) || d.pausas) d.vivo = true; // a versão anterior não punha "vivo", e "acerto" era só o minuto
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

function lerTexto(t) { try { return JSON.parse(t); } catch { return null; } }
const lerChave = k => lerTexto(localStorage.getItem(k));
// O que esta janela leu ou gravou por último em cada página: se o que está guardado é outra coisa, foi outra janela que mexeu.
const visto = new Map();

export function carregar() {
  dias = new Map(); visto.clear(); usarPaginas(todos);
  usarCartao(cartaoMem = prepararCartao(lerChave(PRE + 'cartao')));
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k.startsWith(PRE + 'dia:')) continue;
    const t = localStorage.getItem(k), d = limparDia(lerTexto(t));
    if (d) { dias.set(idDe(d), d); visto.set(idDe(d), t); }
  }
  usarPaginas(todos);
  for (const d of dias.values()) tirarFimDoCartao(d); // se a tela fechou antes de o tirar. Só com todas lidas: a conta olha para a página seguinte
  cfgMem = limparCfg(lerChave(PRE + 'cfg') ?? CFG);
}
export const todos = () => [...dias.values()];
export const ler = id => dias.get(id) ?? null;
/** O que está guardado desta página, tal como esta janela o viu por último: serve de "base" a quem a tem na tela. */
export const marcaDe = id => visto.get(id) ?? null;
export const cfg = () => cfgMem;

const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const vazio = c => !c.numero.trim() && !c.reservas.trim();
/**
 * Junta a "minha" (muda-a) o que só a "outra" tem. "antes" = a versão de onde as duas saíram, ou null se não se sabe.
 * Campo mudado só na outra: vale o dela. Mudado nas duas: fica o meu; dos CMR e das notas, que são prova, ficam os dois.
 * Sem o "antes": vazio ou por marcar de um lado, vale o que está escrito ou marcado; do cartão, a leitura com mais trabalho; das
 * pausas, a lista que continua a outra. Os CMR mudam-se no lugar: os campos que estão na tela continuam ligados a eles.
 */
export function juntarVersoes(minha, antes, outra) {
  let mexeu = false; const era = { ...minha };
  for (const k of new Set([...Object.keys(minha), ...Object.keys(outra)])) {
    if (k === 'alterado' || k === 'data' || k === 'parte' || igual(minha[k], outra[k]) || (antes && igual(outra[k], antes[k]))) continue;
    if (antes && igual(minha[k], antes[k])) {
      if (outra[k] === undefined) delete minha[k];
      else if (k === 'cmrs') minha.cmrs = outra.cmrs.map((c, i) => { const m = minha.cmrs[i] ?? {}; for (const p in m) delete m[p]; return Object.assign(m, c); });
      else minha[k] = structuredClone(outra[k]);
      mexeu = true;
    }
    else if (!antes && outra[k] !== undefined && (minha[k] === undefined || minha[k] === '' || (minha[k] === false && outra[k] === true))) { minha[k] = structuredClone(outra[k]); mexeu = true; }
    else if (!antes && k === 'provado' && tempoTrabalho({ provado: outra[k] }) > tempoTrabalho({ provado: minha[k] })) { minha[k] = { ...minha[k], ...outra[k] }; mexeu = true; }
    else if (!antes && k === 'pausas' && outra[k] && continua(outra[k], minha[k])) { minha[k] = structuredClone(outra[k]); mexeu = true; }
    else if (k === 'cmrs') mexeu = juntarCmrs(minha, antes, outra) || mexeu;
    else if (k === 'notas' && outra.notas.trim() && !minha.notas.includes(outra.notas)) { minha.notas = outra.notas.includes(minha.notas) ? outra.notas : `${minha.notas}\n${outra.notas}`; mexeu = true; }
  }
  // o que veio da outra e lá era do cartão continua a ser do cartão, e não escrito por ele
  for (const [k, v] of Object.entries(outra.doCartao ?? {})) if (v && !igual(era[k], minha[k]) && minha[k] === v && outra[k] === v) minha.doCartao = { ...minha.doCartao, [k]: v };
  return mexeu;
}
/** As pausas "b" são as "a" e mais alguma coisa: a que estava aberta foi fechada, ou houve outras depois. */
const continua = (b, a) => b.length >= a.length && a.every(([de, ate], i) => b[i][0] === de && (b[i][1] === ate || ate === null));
function juntarCmrs(minha, antes, outra) {
  let mexeu = false;
  const doAntes = c => antes?.cmrs.some(x => igual(x, c));
  outra.cmrs.forEach((c, i) => {
    if ((vazio(c) && !c.id) || doAntes(c) || minha.cmrs.some(x => igual(x, c))) return;
    const livre = x => x && ((vazio(x) && !x.id) || doAntes(x));
    const m = minha.cmrs.find(x => (c.id && x.id === c.id) || (c.numero.trim() && x.numero === c.numero)) ?? (livre(minha.cmrs[i]) ? minha.cmrs[i] : null);
    if (m && livre(m)) Object.assign(m, c);
    else if (m && m.numero === c.numero) { m.id ??= c.id; if (!m.id) delete m.id; if (c.reservas.trim() && !m.reservas.includes(c.reservas)) m.reservas = m.reservas.trim() ? `${m.reservas} | ${c.reservas}` : c.reservas; else return; }
    else minha.cmrs.push(m ? { numero: c.numero, reservas: c.reservas } : { ...c });
    mexeu = true;
  });
  return mexeu;
}

/**
 * Lança erro se o celular recusar; quem chama mostra o aviso. "mesmaData" = mudança interna, que não conta como mexida.
 * Devolve true se a página guardada tinha mudado: "d" fica com as duas coisas e a tela tem de ser refeita.
 * "base" = { texto, pagina }: de onde "d" partiu, quando está na tela há algum tempo (texto = marcaDe ao abrir; pagina = o que a
 * tela mostrou, se ainda não havia nada guardado). Sem ela, "d" vem do que esta janela leu por último.
 */
export function gravar(d, mesmaData = false, base = null) {
  const id = idDe(d), guardado = localStorage.getItem(chave(id)), daqui = base ? base.texto : visto.get(id), outra = guardado !== null && guardado !== daqui ? limparDia(lerTexto(guardado)) : null;
  const juntou = !!outra && juntarVersoes(d, limparDia(lerTexto(daqui ?? base?.pagina ?? null)), outra), era = d.alterado;
  // sempre para a frente, mesmo que o relógio do celular ande para trás: no Drive fica a versão mais nova
  if (!mesmaData || juntou) d.alterado = Math.max(Date.now(), (dias.get(id)?.alterado ?? 0) + 1, (outra?.alterado ?? 0) + 1, (lerChave(chaveFora(id))?.alterado ?? 0) + 1);
  // jornada seguida ao vivo: agora mesmo, ou até esta gravação, que lhe pôs o fim
  if (supostoSemFim(d)) delete d.acerto; // de vez: pôr outra vez a hora do fim não o traz de volta
  if (!d.vivo && [d, limparDia(lerTexto(guardado))].some(x => x && trabalhoAoVivo(x, agoraAbs()) != null)) d.vivo = true;
  // se não coube, a página não fica com a data de uma gravação que não houve: o que está na tela não se pode perder
  try { escrever(d); } catch (e) { if (era === undefined) delete d.alterado; else d.alterado = era; throw e; }
  mudou();
  return juntou;
}
function escrever(d) {
  const id = idDe(d), t = JSON.stringify(d);
  localStorage.setItem(chave(id), t);
  localStorage.removeItem(chaveFora(id));
  dias.set(id, d); visto.set(id, t); usarPaginas(todos);
}
/** Põe aqui uma página que veio do Drive ou de uma cópia, tal como veio. */
export function receber(d) {
  // as fotos deste celular estão ligadas ao código de cada CMR: o mesmo número continua com o mesmo código
  const aqui = dias.get(idDe(d));
  for (const c of d.cmrs) {
    const meu = c.numero && aqui?.cmrs.find(x => x.id && x.numero === c.numero);
    if (meu && !d.cmrs.some(x => x !== c && x.id === meu.id)) c.id = meu.id;
  }
  tirarFimDoCartao(d);
  escrever(d);
}
/**
 * O Drive tem outra versão desta página, e a daqui tinha mudanças que ainda não subiram: ficam as duas coisas. Onde não
 * dá para ficar com as duas, vale a mexida por último, que pode ser a daqui se ele escreveu enquanto o envio corria.
 * "v" = a página do Drive. Devolve true se ficou exatamente a do Drive.
 */
export function conciliar(v) {
  const minha = dias.get(v.id), d = v.apagada ? null : limparDia(v);
  // apagada num lado e mexida no outro: fica a página, nunca se perde o que foi escrito
  if (!minha) { if (d) receber(d); else esquecerApagada(v.id, Infinity); mudou(); return true; }
  const daqui = !d || minha.alterado > v.alterado, nova = daqui ? structuredClone(minha) : d, outra = daqui ? d : minha;
  const juntou = !!outra && juntarVersoes(nova, null, outra);
  if (!daqui && !juntou) { receber(d); mudou(); return true; }
  nova.alterado = Math.max(Date.now(), minha.alterado + 1, v.alterado + 1);
  if (d) receber(nova); else escrever(nova);
  mudou();
  return false;
}
export function apagar(id) {
  const d = dias.get(id);
  tirar(id);
  try { if (d) localStorage.setItem(chaveFora(id), JSON.stringify({ ...d, alterado: Math.max(Date.now(), d.alterado + 1) })); } catch (e) { console.error(e); }
  mudou();
}
/** Tira daqui uma página que já foi apagada no Drive. */
export function tirar(id) { localStorage.removeItem(chave(id)); dias.delete(id); visto.delete(id); usarPaginas(todos); }

// Blocos de trabalho do último cartão lido, em minutos UTC: { de, ate, t: [[início, fim], …], disponivel: [[início, fim], …], ultimo: [até onde o mostra ativo, se ainda estava], jornadas: [[início, fim], …] }.
function prepararCartao(c) {
  const n = Number.isFinite, pares = l => l.slice(-20000).filter(x => Array.isArray(x) && n(x[0]) && n(x[1]) && x[1] > x[0]).map(([a, b]) => [a, b]);
  if (!c || !n(c.de) || !n(c.ate) || !Array.isArray(c.t)) return null;
  return { de: c.de, ate: c.ate, t: pares(c.t), ...(Array.isArray(c.disponivel) ? { disponivel: pares(c.disponivel) } : {}), ...(n(c.ultimo?.[0]) ? { ultimo: [c.ultimo[0], c.ultimo[1] === true] } : {}), ...(Array.isArray(c.jornadas) ? { jornadas: c.jornadas.slice(-200).filter(x => Array.isArray(x) && n(x[0]) && n(x[1])).map(([a, b]) => [a, b]) } : {}) };
}
export const cartao = () => cartaoMem;
export function gravarCartao(c) {
  const limpo = prepararCartao(c);
  if (limpo) localStorage.setItem(PRE + 'cartao', JSON.stringify(limpo)); else localStorage.removeItem(PRE + 'cartao');
  usarCartao(cartaoMem = limpo);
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
    receber(d);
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
