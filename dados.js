// Guarda tudo só neste telemóvel (localStorage). Uma chave por dia: um dia estragado não leva os outros.
import { dataValida, paginaNova, lerDuracao } from './regras.js';

const PRE = 'diario-bordo:';
const chave = d => PRE + 'dia:' + d;
let dias = null;

const CFG = { nome: '', tema: 'auto', partida: { data: '', semana: '', anterior: '', dez: null, reduzidos: null }, ultimaCopia: '' };
let cfgMem = null;

const texto = (v, max = 200) => typeof v === 'string' || typeof v === 'number' ? String(v).slice(0, max) : '';
const inteiro = (v, max) => Number.isInteger(v) && v >= 0 && v <= max ? v : null;

/** Aceita só os campos conhecidos: serve para o que está guardado e para a cópia reposta. */
export function limparDia(bruto) {
  if (!bruto || typeof bruto !== 'object' || !dataValida(bruto.data)) return null;
  const d = paginaNova(bruto.data, []);
  for (const k of Object.keys(d)) {
    if (k === 'data' || k === 'cmrs' || k === 'condutores' || !(k in bruto)) continue;
    d[k] = typeof d[k] === 'boolean' ? bruto[k] === true : texto(bruto[k], k === 'notas' ? 10000 : 200);
  }
  for (const k of ['kmSaida', 'kmChegada']) d[k] = d[k].replace(/\D/g, '').slice(0, 8);
  if (!['', 'd11', 'd39', 'd9', 's45', 's24'].includes(d.repouso)) d.repouso = '';
  d.condutores = bruto.condutores === 2 ? 2 : 1;
  if (Array.isArray(bruto.cmrs)) {
    const l = bruto.cmrs.slice(0, 50).map(c => ({ numero: texto(c?.numero), reservas: texto(c?.reservas, 1000) }));
    if (l.length) d.cmrs = l;
  }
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

function lerChave(k) { try { return JSON.parse(localStorage.getItem(k)); } catch { return null; } }

export function carregar() {
  dias = new Map();
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k.startsWith(PRE + 'dia:')) continue;
    const d = limparDia(lerChave(k));
    if (d) dias.set(d.data, d);
  }
  cfgMem = limparCfg(lerChave(PRE + 'cfg') ?? CFG);
}
export const todos = () => [...dias.values()];
export const ler = data => dias.get(data) ?? null;
export const cfg = () => cfgMem;

/** Lança erro se o telemóvel recusar; quem chama mostra o aviso. */
export function gravar(d) {
  d.alterado = Date.now();
  localStorage.setItem(chave(d.data), JSON.stringify(d));
  dias.set(d.data, d);
}
export function apagar(data) { localStorage.removeItem(chave(data)); dias.delete(data); }
export function gravarCfg(novo) {
  cfgMem = { ...cfgMem, ...novo };
  localStorage.setItem(PRE + 'cfg', JSON.stringify(cfgMem));
}

export function exportar() {
  const lista = todos().sort((a, b) => a.data < b.data ? -1 : 1);
  return JSON.stringify({ app: 'diario-de-bordo', versao: 1, feitaEm: new Date().toISOString(), cfg: cfgMem, dias: lista }, null, 1);
}

/** Repõe uma cópia sem perder nada: em cada dia fica a versão mexida por último. */
export function repor(conteudo) {
  let b;
  try { b = JSON.parse(conteudo.replace(/^\uFEFF/, '')); } catch { throw new Error('Este arquivo não é uma cópia do Diário de Bordo.'); }
  if (b?.app !== 'diario-de-bordo' || !Array.isArray(b.dias)) throw new Error('Este arquivo não é uma cópia do Diário de Bordo.');
  const r = { repostos: 0, mantidos: 0, recusados: 0 };
  for (const bruto of b.dias) {
    const d = limparDia(bruto);
    if (!d) { r.recusados++; continue; }
    const aqui = dias.get(d.data);
    if (aqui && aqui.alterado >= d.alterado) { r.mantidos++; continue; }
    localStorage.setItem(chave(d.data), JSON.stringify(d));
    dias.set(d.data, d);
    r.repostos++;
  }
  const c = limparCfg(b.cfg);
  if (!cfgMem.partida.data && c.partida.data) gravarCfg({ partida: c.partida });
  if (!cfgMem.nome && c.nome) gravarCfg({ nome: c.nome });
  return r;
}
