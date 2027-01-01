import * as R from './regras.js';
import * as D from './dados.js';
import * as F from './fotos.js';
import * as N from './nuvem.js';
import { abrir, trazer, lidoEm, ficouParado, voltouAoTrabalho } from './cartao.js';
import { pdfDia, pdfTabela, dataLonga, dataCurta, REPOUSO } from './pdf.js';

// ---------- peças ----------
const $ = s => document.querySelector(s);
function h(tag, props = {}, ...filhos) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k in e) e[k] = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  e.append(...filhos.flat(9).filter(f => f != null && f !== false));
  return e;
}
const ICONES = {
  hoje: 'M6 4h12a2 2 0 0 1 2 2v13a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM8 2v4M12 2v4M16 2v4M8 12h8M8 16h5',
  semana: 'M4 20V10M9.3 20V4M14.6 20v-7M20 20V8',
  procurar: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 4.8v4.4M9 14.8v4.4',
  antes: 'M15 5l-7 7 7 7', depois: 'M9 5l7 7-7 7',
};
function icone(n) {
  const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', ICONES[n]); s.append(p);
  return s;
}
let seq = 0;
const folha = (titulo, ...f) => h('section', { class: 'folha' }, titulo && h('h2', {}, titulo), f);
const maiuscula = s => s[0].toUpperCase() + s.slice(1);
const milhar = n => String(n).replace(/\B(?=(\d{3})+$)/g, '.');
const hojeIso = () => R.instante(R.agoraAbs()).data;

function avisar(texto, acao, rotulo, fixo) {
  const cx = h('div', {}, h('span', {}, texto), acao && h('button', { type: 'button', onclick: () => { cx.remove(); acao(); } }, rotulo),
    fixo && acao && rotulo !== 'Entendi' && h('button', { type: 'button', onclick: () => cx.remove() }, 'Fechar'));
  $('#aviso').replaceChildren(cx);
  if (!fixo) setTimeout(() => cx.remove(), acao ? 9000 : 4000);
}
/** true = o primeiro botão, false = o segundo, null = fechou sem responder. */
function perguntar(titulo, texto, sim, nao = 'Cancelar', classe = 'botao perigo largo') {
  return new Promise(ok => {
    const d = h('dialog', { onclose: () => { ok({ sim: true, nao: false }[d.returnValue] ?? null); d.remove(); } },
      h('h2', {}, titulo), h('p', {}, texto),
      h('div', { class: 'acoes' }, h('button', { class: classe, type: 'button', onclick: () => d.close('sim') }, sim),
        h('button', { class: 'botao largo', type: 'button', onclick: () => d.close('nao') }, nao)));
    document.body.append(d); d.showModal();
  });
}

/** Com uma hora a meio, as contas da antiga não ficam à vista. Voltam pouco depois, já refeitas, para nada se mexer debaixo do dedo. */
let mostrarContas;
function esconder(sim, ja) {
  clearTimeout(mostrarContas);
  const muda = () => $('#tela').classList.toggle('a-meio', sim);
  if (sim || ja) muda(); else mostrarContas = setTimeout(() => { relogio?.(); muda(); }, 300);
}
/** Campo de horas: digita-se 629 e aparece 6:29. "tipo" = hora (até 23:59) ou duracao. */
function campoHora(rotulo, valor, mudou, { tipo = 'hora', agora, rodape, dica, dia = false, acabou } = {}) {
  const id = 'c' + ++seq;
  const erro = h('p', { class: 'dica mal', id: id + 'e' });
  const cx = h('div', { class: 'campo' });
  const ler = tipo === 'hora' ? R.lerHora : R.lerDuracao, completar = dia ? R.completarDia : R.completar;
  // com menos de quatro algarismos pode ser o começo de outra hora ("3" de "0:30", "184" de "18:45"): só vale ao sair do campo
  let meio = false, chegou = false;
  // nos totais ("acabou") as contas só se acertam ao sair do campo, mesmo com os quatro algarismos
  const verificar = () => {
    const v = inp.value, n = v === '' ? null : ler(v), demais = dia && n > 24 * 60, mal = v !== '' && (n == null || demais);
    cx.classList.toggle('erro', mal); inp.setAttribute('aria-invalid', mal);
    erro.textContent = !mal ? '' : demais ? 'Mais de 24 horas num dia' : tipo === 'hora' ? 'Hora que não existe' : 'Minutos vão até 59';
  };
  const inp = h('input', {
    id, class: 'txt hora', type: 'text', inputMode: 'numeric', autocomplete: 'off', placeholder: '--:--', value: valor ?? '', 'aria-describedby': id + 'e',
    oninput: () => { inp.value = R.formatarDigitado(inp.value); meio = inp.value.length < 5; chegou = false; esconder(meio || !!acabou); if (!meio) mudou(inp.value); if (inp.value.length >= 4) verificar(); },
    onkeydown: e => { if (e.key === 'Enter') inp.blur(); },
    // já com uma hora escrita, o que ele digitar toma o lugar dela
    onfocus: () => { chegou = true; }, onclick: () => { if (chegou) { chegou = false; inp.select(); } },
    onblur: () => { inp.value = completar(inp.value); chegou = false; if (meio) { meio = false; mudou(inp.value); } verificar(); acabou?.(); esconder(false); },
  });
  cx.append(h('label', { htmlFor: id }, rotulo), inp);
  if (rodape) cx.append(rodape);
  if (agora) cx.append(h('button', { type: 'button', class: 'botao leve', 'aria-label': `${rotulo}: pôr o dia e a hora de agora`, onclick: agora }, 'Agora'));
  if (dica) cx.append(h('p', { class: 'dica' }, dica));
  cx.append(erro);
  verificar();
  return cx;
}
function campoTexto(rotulo, valor, mudou, { numero = false, codigo = false, dica, area = false, atual, ...mais } = {}) {
  const id = 'c' + ++seq;
  const inp = h(area ? 'textarea' : 'input', {
    id, class: 'txt' + (codigo ? ' codigo' : ''), value: valor ?? '', autocomplete: 'off', ...(numero ? { inputMode: 'numeric' } : {}),
    ...(codigo ? { autocapitalize: 'characters', spellcheck: 'false' } : {}), ...mais,
    oninput: () => { if (numero) { const s = inp.value.replace(/\D/g, '').slice(0, 8); if (s !== inp.value) inp.value = s; } mudou(codigo ? inp.value.toUpperCase() : inp.value); },
  });
  inp.atual = atual; // o que está na página, para quando ela muda com o campo a ser escrito
  return h('div', { class: 'campo' }, h('label', { htmlFor: id }, rotulo), inp, dica && h('p', { class: 'dica' }, dica));
}
function escolha(legenda, opcoes, atual, mudou, { varias = false, livre = false, grade = false } = {}) {
  const nome = 'g' + ++seq;
  let sel = atual;
  return h('fieldset', { class: 'opcoes' + (grade ? ' grade' : '') }, h('legend', {}, legenda), opcoes.map(([v, r]) => {
    const i = h('input', { type: varias ? 'checkbox' : 'radio', name: nome, checked: varias ? !!atual[v] : atual === v,
      onchange: () => { if (!varias) sel = v; mudou(v, i.checked); },
      onclick: () => { if (livre && sel === v) { i.checked = false; sel = ''; mudou('', false); } } }); // tocar de novo desmarca
    return h('label', { class: 'opcao' }, i, h('span', {}, r));
  }));
}
const bolas = (usadas, max) => h('span', { class: 'bolas', role: 'img', 'aria-label': `${usadas} de ${max}` },
  Array.from({ length: Math.max(max, usadas) }, (_, i) => h('i', { class: i >= max ? 'demais' : i < usadas ? 'usada' : '' })));
function saldo(rotulo, resta, limite, nota) {
  const usado = limite - resta, i = h('i', { class: resta < 0 ? 'mal' : '' });
  i.style.transform = `scaleX(${Math.min(1, Math.max(0, usado / limite))})`;
  return h('div', { class: 'saldo' }, h('span', {}, rotulo), h('b', { class: resta < 0 ? 'mal' : '' }, R.fmtDuracao(resta)), h('div', { class: 'barra' }, i), nota && h('small', {}, nota));
}

// ---------- entregar arquivos (PDF e cópia) ----------
const celular = matchMedia('(pointer: coarse)').matches;
async function entregar(conteudo, nome, tipo) {
  const arq = new File([conteudo], nome, { type: tipo });
  if (celular && navigator.canShare?.({ files: [arq] })) {
    try { await navigator.share({ files: [arq], title: nome }); return 'enviado'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelado'; }
  }
  const url = URL.createObjectURL(arq), a = h('a', { href: url, download: nome });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60000);
  return 'baixado';
}
async function entregarPdf(fazer, nome) {
  try { if (await entregar(fazer(), nome, 'application/pdf') === 'baixado') avisar('PDF guardado em Downloads.'); }
  catch (e) { console.error(e); avisar('Não consegui gerar o PDF. Seus lançamentos continuam guardados.'); }
}
/** Para o PDF: as horas do repouso semanal que ele não escreveu, contadas pelas páginas. */
const comSemanal = d => { const n = d.semanalHoras ? null : R.horasDoSemanal(D.todos(), d, D.cartao()); return n == null ? d : { ...d, semanalHoras: R.fmtDuracao(n) }; };
const pdfDoDia = d => entregarPdf(() => pdfDia(comSemanal(d), R.saldos(D.todos(), D.cfg().partida, d.data), D.cfg().nome), `diario-${R.idDe(d)}.pdf`);
const pdfPeriodo = (dias, titulo, nome) => dias.length ? entregarPdf(() => pdfTabela(dias.map(comSemanal), titulo, D.cfg().nome), nome) : avisar('Não há dias lançados neste período.');
async function guardarCopia() {
  const r = await entregar(D.exportar(), `diario-de-bordo-copia-${hojeIso()}.txt`, 'text/plain');
  if (r === 'cancelado') return;
  D.gravarCfg({ ultimaCopia: hojeIso() });
  avisar(r === 'baixado' ? 'Cópia guardada em Downloads.' : 'Cópia entregue ao aplicativo que você escolheu.');
  desenhar();
}
const diasSemCopia = () => {
  if (!D.todos().length) return 0;
  if (N.ligado()) { const e = N.estado(); return e.falta.tudo ? Math.floor((Date.now() - e.ultimo) / 864e5) : 0; }
  const u = D.cfg().ultimaCopia;
  return u ? R.numDia(hojeIso()) - R.numDia(u) : Infinity;
};

// ---------- Google Drive ----------
const MOTIVO_NUVEM = {
  codigo: 'Este não é o código do diário. Escolha o arquivo “CÓDIGO PARA LIGAR O CELULAR”, na pasta Diário de Bordo do seu Drive.',
  chave: 'O Drive não aceitou o código. Escolha outra vez o arquivo do código, em Ajustes.',
  rede: 'Sem internet agora. Está guardado no celular e sobe sozinho quando ela voltar.',
};
const motivoNuvem = t => MOTIVO_NUVEM[t] ?? 'O Google não respondeu como devia. Está guardado no celular e tento outra vez daqui a pouco.';
function textoNuvem() {
  const e = N.estado();
  if (!e.ligado) return 'Guardado só neste celular. Para subir para o Google Drive, ligue em Ajustes.';
  if (e.correndo) return 'Subindo para o Google Drive…';
  if (e.erro === 'chave') return MOTIVO_NUVEM.chave;
  const { paginas: p, fotos: f, tudo } = e.falta, q = [p && (p === 1 ? '1 página' : `${p} páginas`), f && (f === 1 ? '1 foto' : `${f} fotos`)].filter(Boolean).join(' e ');
  if (tudo) return `Guardado no celular. Falta subir${q ? ` ${q}` : ''} para o Drive${e.erro === 'rede' || !navigator.onLine ? ': sobe quando houver internet' : ''}.`;
  return e.ultimo ? `Tudo no Google Drive. Última vez: ${horaDe(Math.floor(e.ultimo / 6e4), hojeIso())}.` : 'Ligado ao Google Drive.';
}
const linhaNuvem = classe => h('p', { class: classe + ' nuvem' }, textoNuvem());
function mostrarNuvem(evento) {
  if (evento === 'pagina' && mudouAberta() && refazerTela()) return; // veio do Drive uma versão mais nova da página que está na tela
  document.querySelectorAll('.nuvem').forEach(p => { p.textContent = textoNuvem(); });
  document.querySelectorAll('[data-foto]').forEach(s => { s.textContent = estadoFoto(F.todas().find(f => f.id === s.dataset.foto)); });
}
async function salvar(id) {
  if (!D.ler(id)) return avisar('Preencha alguma coisa primeiro.');
  if (!N.ligado()) return avisar('Guardado neste celular. Para subir para o Google Drive, ligue em Ajustes.', () => ir('ajustes'), 'Ligar');
  avisar('Subindo para o Google Drive…', null, null, true);
  if (await N.salvar(id)) avisar('Salvo no Google Drive.'); else avisar(motivoNuvem(N.estado().erro), () => {}, 'Entendi', true);
}
const vindas = r => r.vieram ? ` ${r.vieram === 1 ? '1 página veio' : `${r.vieram} páginas vieram`} de lá.` : '';
async function ligarDrive(texto) {
  avisar('Ligando ao Google Drive…', null, null, true);
  try { const r = await N.ligar(texto); desenhar(); avisar(`Ligado ao Google Drive.${vindas(r)} Daqui para a frente, tudo sobe sozinho.`, () => {}, 'Entendi', true); }
  catch (e) { avisar(e.tipo === 'rede' ? 'Sem internet agora. Tente ligar outra vez quando ela voltar.' : e.tipo === 'chave' || e.tipo === 'codigo' ? MOTIVO_NUVEM[e.tipo] : 'Não consegui ligar ao Drive. Tente outra vez daqui a pouco.', () => {}, 'Entendi', true); }
}
async function trazerDoDrive() {
  avisar('Trazendo do Google Drive…', null, null, true);
  try { const r = await N.trazer(); desenhar(); avisar(r.vieram ? vindas(r).trim() : 'Já estava tudo aqui.'); }
  catch (e) { avisar(e.tipo === 'trocou' ? 'Parei: o Drive foi desligado ou trocado nesse meio-tempo.' :e.tipo === 'rede' ? 'Sem internet agora. Tente outra vez quando ela voltar.' : motivoNuvem(e.tipo), () => {}, 'Entendi', true); }
}
function folhaDrive() {
  if (N.ligado()) return folha('Google Drive', h('div', { class: 'pilha' }, linhaNuvem('recado'),
    h('p', { class: 'dica' }, 'Cada página sobe sozinha para a pasta Diário de Bordo, com as fotos dos CMR. As fotos antigas ficam lá, na pasta CMR: não voltam para o celular.'),
    h('button', { type: 'button', class: 'botao cheio largo', onclick: async () => { avisar('Subindo para o Google Drive…', null, null, true); if (await N.sincronizar()) avisar('Tudo no Google Drive.'); else avisar(motivoNuvem(N.estado().erro), () => {}, 'Entendi', true); } }, 'Enviar agora'),
    h('button', { type: 'button', class: 'botao largo', onclick: trazerDoDrive }, 'Trazer do Drive'),
    h('button', { type: 'button', class: 'botao largo', onclick: async () => { if (await perguntar('Desligar do Google Drive?', 'O que está no Drive e o que está neste celular ficam como estão. Só deixa de subir.', 'Desligar')) { N.desligar(); desenhar(); } } }, 'Desligar deste celular')));
  const arq = h('input', { type: 'file', accept: '.txt,text/plain', hidden: true, onchange: async () => { const f = arq.files[0]; arq.value = ''; if (f) ligarDrive(f.size < 5000 ? await f.text() : ''); } });
  let colado = '';
  return folha('Google Drive', h('div', { class: 'pilha' },
    h('p', {}, 'Ligue uma vez. Depois, cada página sobe sozinha para o seu Google Drive, com as fotos dos CMR.'),
    h('p', { class: 'dica' }, 'O código está no seu Drive, na pasta Diário de Bordo, no arquivo “CÓDIGO PARA LIGAR O CELULAR”. Não o mande a ninguém: quem o tiver consegue ler o seu diário.'),
    h('button', { type: 'button', class: 'botao cheio largo', onclick: () => arq.click() }, 'Escolher o arquivo do código'), arq,
    campoTexto('Ou cole aqui o código', '', v => { colado = v; }, { spellcheck: 'false' }),
    h('button', { type: 'button', class: 'botao largo', onclick: () => colado.trim() ? ligarDrive(colado) : avisar('Cole o código primeiro, ou escolha o arquivo.') }, 'Ligar com o código colado')));
}

// ---------- fotos dos CMR ----------
/** A ponte confirmou que ela está no Drive. Entregue a outro aplicativo não chega: não se sabe se ficou guardada. */
const confirmada = f => N.ligado() ? N.noDrive(f) : !!f.noDrive;
const segura = f => confirmada(f) || (!N.ligado() && f.enviada);
const estadoFoto = f => !f ? '' : confirmada(f) ? 'No Drive' : N.ligado() ? 'Falta subir' : f.enviada ? 'Enviada' : 'Só no celular';
let enderecos = []; // endereços temporários das imagens na tela
const imagem = f => { const u = URL.createObjectURL(f.arquivo); enderecos.push(u); return u; };
const nomeFoto = f => F.nome(f, D.ler(f.pagina)?.cmrs);
const codigoNovo = () => crypto.randomUUID().slice(0, 13);
/** O código do CMR nasce com a primeira foto. Grava na página guardada e deixa-o também na que está na tela. */
function codigoDoCmr(id, dia, i) {
  const d = structuredClone(D.ler(id) ?? dia), c = d.cmrs[i] ?? dia.cmrs[i];
  if (!c.id) { c.id = codigoNovo(); D.gravar(d); } else if (!D.ler(id)) D.gravar(d);
  if (dia.cmrs[i]) dia.cmrs[i].id = c.id;
  return c.id;
}
/** Fotos da versão anterior, ligadas pela posição: passam a ter o código do CMR. */
async function ligarFotosAntigas() {
  for (const f of F.semCodigo()) {
    const p = D.ler(f.pagina), d = p && structuredClone(p), c = d?.cmrs[f.cmr];
    if (c && !c.id) { c.id = codigoNovo(); D.gravar(d, true); }
    await F.ligar(f, c?.id ?? codigoNovo());
  }
}
/** Desfazer que pode falhar: não se perde nada e dá para tentar outra vez. */
const desfazendo = acao => () => {
  try { acao(); desenhar(); }
  catch (e) { console.error(e); desenhar(); avisar('Não consegui desfazer, mas nada se perdeu. Tente outra vez.', desfazendo(acao), 'Tentar outra vez', true); }
};
const quandoFoto = f => { const q = R.instante(f.feita); return `${curta(q.data)} às ${q.hora}`; };

function tirarFoto(id, dia, cmr, camera) {
  const arq = h('input', { type: 'file', accept: 'image/*', hidden: true, onchange: async () => {
    const f = arq.files[0]; arq.remove();
    if (!f) return;
    avisar('Guardando a foto…', null, null, true);
    try {
      const nova = await F.juntar(id, codigoDoCmr(id, dia, cmr), f); // também cria a página, se ainda não houver
      desenhar();
      if (N.ligado()) { N.sincronizar(); avisar('Foto guardada. Sobe sozinha para o Google Drive.'); }
      else avisar('Foto guardada neste celular.', () => enviarFotos([nova]), 'Enviar para o Drive');
    } catch (e) { console.error(e); desenhar(); avisar(e.name === 'QuotaExceededError' ? 'Não há espaço no celular para guardar a foto.' : e.message || 'Não consegui guardar a foto.', () => {}, 'Entendi', true); }
  } });
  if (camera) arq.setAttribute('capture', 'environment');
  document.body.append(arq); arq.click();
}
/** O Android só aceita 10 arquivos de cada vez. */
async function enviarFotos(fotos) {
  if (N.ligado() && fotos.some(f => !N.noDrive(f))) { avisar('Subindo para o Google Drive…', null, null, true); return await N.sincronizar() ? avisar('Tudo no Google Drive.') : avisar(motivoNuvem(N.estado().erro), () => {}, 'Entendi', true); }
  const lote = fotos.slice(0, 10), arqs = lote.map(f => new File([f.arquivo], nomeFoto(f), { type: 'image/jpeg' })), entregues = [], baixadas = [];
  try {
    if (celular && navigator.canShare?.({ files: arqs })) { await navigator.share({ files: arqs }); entregues.push(...lote); }
    else for (const [i, a] of arqs.entries()) {
      const r = await entregar(a, a.name, a.type);
      if (r === 'cancelado') break;
      (r === 'enviado' ? entregues : baixadas).push(lote[i]);
    }
  } catch (e) { if (e.name === 'AbortError') return; console.error(e); return avisar('Não consegui enviar. As fotos continuam guardadas neste celular.', () => {}, 'Entendi', true); }
  await anotarEnvio(entregues, baixadas);
}
/** Só fica "Enviada" a foto que foi mesmo entregue. A que caiu em Downloads espera que ele confirme. */
async function anotarEnvio(entregues, baixadas) {
  try { if (entregues.length) await F.marcarEnviadas(entregues); }
  catch (e) { console.error(e); return avisar('As fotos foram entregues, mas o celular não deixou anotar. Vão continuar como por enviar.', () => {}, 'Entendi', true); }
  desenhar();
  const falta = F.todas().filter(f => !segura(f)).length, n = entregues.length, b = baixadas.length;
  if (b && N.ligado()) return avisar(`${b === 1 ? 'A foto ficou' : `${b} fotos ficaram`} em Downloads, neste aparelho.`);
  if (b) return avisar(`${b === 1 ? 'A foto ficou' : `${b} fotos ficaram`} em Downloads, neste aparelho. Ponha no Drive e depois confirme aqui.`, () => anotarEnvio(baixadas, []), b === 1 ? 'Já está no Drive' : 'Já estão no Drive', true);
  if (n) avisar(`${n === 1 ? 'Foto entregue' : `${n} fotos entregues`} ao aplicativo que você escolheu.${falta ? ` Falta${falta === 1 ? '' : 'm'} ${falta}.` : ''}`);
}
function verFoto(f) {
  const d = h('dialog', { class: 'foto', onclose: () => d.remove() },
    h('img', { src: imagem(f), alt: 'Foto do CMR' }), h('p', { class: 'dica' }, `Guardada em ${quandoFoto(f)}. ${confirmada(f) ? 'Está no Google Drive.' : f.enviada ? 'Você já a enviou por outro aplicativo.' : N.ligado() ? 'Ainda falta subir para o Drive.' : 'Só neste celular.'}`),
    h('div', { class: 'acoes' }, h('button', { type: 'button', class: 'botao cheio largo', onclick: () => { d.close(); enviarFotos([f]); } }, segura(f) ? 'Compartilhar a foto' : 'Enviar para o Drive'),
      h('button', { type: 'button', class: 'botao largo', onclick: () => d.close() }, 'Fechar'),
      h('button', { type: 'button', class: 'botao perigo largo', onclick: async () => {
        d.close();
        if (!confirmada(f) && !await perguntar('Apagar esta foto?', f.enviada ? 'Você a enviou por outro aplicativo, mas não dá para saber se ficou guardada lá. Confira antes de apagar.' : 'Ela ainda não foi enviada: só existe neste celular.', 'Apagar')) return;
        try { F.apagar([f]); } catch (e) { console.error(e); return avisar('Não consegui apagar a foto.'); }
        desenhar(); avisar('Foto apagada.', desfazendo(() => F.repor([f])), 'Desfazer');
      } }, 'Apagar foto')));
  document.body.append(d); d.showModal();
}
const grelhaFotos = fs => fs.length ? h('div', { class: 'fotos' }, fs.map(f => h('button', { type: 'button', 'aria-label': `Ver a foto de ${quandoFoto(f)}`, onclick: () => verFoto(f) }, h('img', { src: imagem(f), alt: '', loading: 'lazy' }), h('span', { 'data-foto': f.id }, estadoFoto(f))))) : null;
function fotosDoCmr(id, dia, i) {
  return h('div', { class: 'pilha' }, grelhaFotos(F.doCmr(id, dia.cmrs[i])),
    h('div', { class: 'par' }, h('button', { type: 'button', class: 'botao leve', onclick: () => tirarFoto(id, dia, i, true) }, 'Tirar foto do CMR'),
      h('button', { type: 'button', class: 'botao', onclick: () => tirarFoto(id, dia, i, false) }, 'Pôr da galeria')));
}

// ---------- topo ----------
function topoData(titulo, sub, valor, ir, passo) {
  const inp = h('input', { type: 'date', value: valor, 'aria-label': 'Escolher a data', onchange: () => { if (R.dataValida(inp.value)) ir(inp.value); } });
  inp.addEventListener('click', () => { try { inp.showPicker?.(); } catch { /* o toque normal já abre */ } });
  $('#topo').replaceChildren(h('div', { class: 'linha-topo' },
    h('button', { class: 'seta', type: 'button', 'aria-label': passo === 1 ? 'Dia anterior' : 'Semana anterior', onclick: () => ir(R.somarDias(valor, -passo)) }, icone('antes')),
    h('div', { class: 'data' }, h('h1', {}, titulo), h('small', {}, sub), inp),
    h('button', { class: 'seta', type: 'button', 'aria-label': passo === 1 ? 'Dia seguinte' : 'Semana seguinte', onclick: () => ir(R.somarDias(valor, passo)) }, icone('depois'))));
}
const topoSimples = t => $('#topo').replaceChildren(h('div', { class: 'linha-topo simples' }, h('h1', {}, t)));

// ---------- trabalho noturno ----------
const vizinhos = id => R.vizinhas(D.todos(), id);
const curta = iso => dataCurta(iso).slice(0, 5);
const horaDe = (abs, base) => { const q = R.instante(abs); return q.hora + (q.data === base ? '' : ` de ${curta(q.data)}`); };
const dezH = R.fmtDuracao(R.LIMITES.noite);

/** Avisos curtos para o alto da página do dia. Devolve [classe, texto]. */
function avisosNoite(dia, data) {
  if (R.duvidaInicio(dia)) return []; // sem se saber quando começou, as 24 h podem ser outras
  // nenhum aviso pode prometer mais do que a conta toda. Se já começou outra jornada, essa conta só está na página dela: aqui, nenhuma sobra
  const p = R.jaComecouOutra(D.todos(), dia, R.agoraAbs()) ? { falta: true } : possoAgora(dia);
  dia = R.aoVivo(dia, R.agoraAbs());
  const agora = R.agoraAbs(), { antes, depois } = vizinhos(R.idDe(dia)), cartao = D.cartao(), sai = [], f = R.fmtDuracao;
  // 1. as 24 h da jornada anterior ainda estavam abertas quando esta começou
  const a = antes && !R.duvidaInicio(antes) && R.noite(antes, dia, agora, cartao);
  if (a?.entra && a.estado !== 'livre') {
    const ate = horaDe(a.fecha, data), de = curta(antes.data);
    if (a.estado === 'passou') sai.push(['mal', `Trabalho noturno: passou das 10 h nas 24 h que começaram em ${de}. Somou ${f(a.min)}${a.max > a.min ? ` a ${f(a.max)}` : ''} até ${ate}.`]);
    else if (a.estado === 'talvez') sai.push(['ambar', `Trabalho noturno: pode ter passado das 10 h nas 24 h que começaram em ${de}. Somou até ${f(a.max)}. Confira o que trabalhou antes das ${ate}.`]);
    else if (a.estado === 'falta') sai.push(['ambar', `As 24 h da jornada de ${de} só fecham às ${ate}. Lance a condução e os martelos daquele dia, para eu dizer quanto ainda pode trabalhar.`]);
    else if (agora < a.fecha) {
      const sobra = R.sobraCerta(p, a.resta);
      sai.push(['ambar', `As 24 h da jornada de ${de} só fecham às ${ate}.${sobra == null ? '' : a.resta <= 0 ? ` Até lá, não pode trabalhar mais: já tem ${dezH}.` : sobra > 0 ? ` Até lá, só pode trabalhar mais ${f(sobra)}.` : ' Já não pode trabalhar mais agora.'}`]);
    }
  }
  // 2. as 24 h desta jornada
  const n = R.noiteDe(D.todos(), dia, agora, cartao);
  if (!n) return sai;
  // só a página da última jornada diz quanto ainda pode trabalhar: aqui fica o que já passou
  if (n.segue && !n.duvida && !['passou', 'talvez'].includes(n.estado)) return [...sai, ['', `As 24 h desta jornada só fecham às ${horaDe(n.fecha, data)}. Quanto ainda pode trabalhar está na página de ${curta(n.segue.data)}${n.segue.parte === 2 ? ', 2.ª jornada' : ''}.`]];
  if (n.duvida && n.estado !== 'passou') return [...sai, ['ambar', `Não dá para fechar a conta das 24 h desta jornada: a hora do início de ${curta(n.duvida.data)} não bate com o cartão. Abra a página de ${curta(n.duvida.data)} e escolha a certa.`]];
  const ate = horaDe(n.fecha, data);
  if (n.estado === 'passou') sai.push(['mal', `Trabalho noturno: passou das 10 h. Somou ${f(n.min)}${n.max > n.min ? ` a ${f(n.max)}` : ''} até ${ate}${n.entra ? `, já com o começo da jornada de ${curta(depois.data)}` : ''}.`]);
  else if (n.estado === 'talvez') sai.push(['ambar', `Trabalho noturno: com o começo da jornada de ${curta(depois.data)}, pode ter passado das 10 h até ${ate}. Somou até ${f(n.max)}.`]);
  else if (n.propria && n.fim == null) {
    const sobra = R.sobraCerta(p, n.resta);
    sai.push(['ambar', `Jornada noturna: no máximo 10 h de trabalho (condução + martelos) até ${ate}.${sobra == null ? '' : sobra > 0 ? ` Ainda pode trabalhar ${f(sobra)}.` : ' Já não pode trabalhar mais.'} Depois de parar, não volte antes dessa hora: até lá, tudo soma.`]);
  }
  else if (n.propria && n.estado === 'falta') sai.push(['ambar', `Jornada noturna: no máximo 10 h de trabalho até ${ate}. Lance a condução e os martelos, para eu fazer a conta.`]);
  else if (!n.propria && n.fim == null && R.tocaNoite(n.inicio, n.inicio + R.jornada(dia).lim.a9)) sai.push(n.trabalho >= R.LIMITES.noite
    ? ['ambar', `Você já tem ${f(n.trabalho)} de trabalho. Termine antes da meia-noite: depois dela, o máximo é 10 h.`]
    : ['', 'Se trabalhar depois da meia-noite, esta jornada passa a ser noturna: no máximo 10 h de trabalho (condução + martelos).']);
  const r = R.repousoCerto(D.todos(), R.repousoEmCurso(D.todos(), agora, cartao), agora, D.cfg().partida), v = r?.id === R.idDe(dia) && R.horaDeVoltar(D.todos(), r, agora, cartao, D.cfg().partida)?.volta, noQuadro = v && (v >= n.fecha || !R.tocaNoite(v, n.fecha)); // o quadro do repouso já diz quando pode voltar
  const rc = !noQuadro && !n.segue && agora < n.fecha && R.recomeco(n);
  if (rc && n.estado !== 'passou') {
    const quanto = n.trabalho == null ? 'as horas dela somam com as de hoje, e o máximo é 10 h' : n.resta > 0 ? `só pode trabalhar mais ${f(n.resta)} até ${horaDe(n.fecha, data)}` : `passa das 10 h`;
    sai.push(['ambar', rc.livre5 ? `Próxima jornada: se começar antes das 05:00, ${quanto}. Das 05:00 em diante, esse limite não conta.`
      : n.propria ? `Próxima jornada: se começar antes das ${horaDe(n.fecha, data)}, ${quanto}.` : `Próxima jornada: se trabalhar entre as 0 e as 5 h, ${quanto}.`]);
  }
  if (R.pertoDaNoite(n)) sai.push(['ambar', 'Você está a menos de 1 hora do período das 0 às 5 h. Se o seu relógio não estava na hora de Portugal, conte como jornada noturna.']);
  return sai;
}
/** A barra das 10 h, junto da condução. */
function painelNoite(dia, data) {
  const agora = R.agoraAbs(), { antes } = vizinhos(R.idDe(dia)), cartao = D.cartao(), sai = [], f = R.fmtDuracao;
  const t = R.tempoTrabalho(dia);
  sai.push(h('p', { class: 'dica' }, t == null ? 'O tempo de trabalho é a condução mais os martelos, sem as pausas.' : `Tempo de trabalho: ${f(t)} (condução + martelos)`));
  if (possoAgora(dia)?.falta || R.duvidaInicio(dia)) return sai; // sem a conta toda, a barra mostrava horas que podem não existir
  const outra = R.jaComecouOutra(D.todos(), dia, agora); dia = R.aoVivo(dia, agora);
  const a = antes && !R.duvidaInicio(antes) && R.noite(antes, dia, agora, cartao);
  if (a?.entra && a.resta != null && a.estado !== 'livre' && (agora < a.fecha ? !outra || a.estado === 'passou' : a.estado !== 'ok')) sai.push(saldo(`Noturno, 24 h de ${curta(antes.data)}`, a.resta, R.LIMITES.noite, `Trabalho: ${f(a.max)} de ${dezH}, até ${horaDe(a.fecha, data)}`));
  const n = R.noiteDe(D.todos(), dia, agora, cartao);
  if (n && (n.estado === 'passou' || (!n.duvida && !n.segue)) && n.estado !== 'livre' && n.resta != null) sai.push(saldo('Noturno, 24 h desta jornada', n.resta, R.LIMITES.noite, `Trabalho: ${f(n.max)} de ${dezH}, até ${horaDe(n.fecha, data)}`));
  return sai;
}

// ---------- quanto ainda posso conduzir ----------
const MOTIVO = {
  dia: l => `condução do dia, no máximo ${R.fmtDuracao(l.teto)}`, semana: () => '56 h por semana', bissemanal: () => '90 h em duas semanas',
  amplitude: l => `amplitude de ${l.teto / 60} h, até ${horaDe(l.fecho, hojeIso())}`,
  anterior: l => `trabalho noturno, 24 h da jornada ${l.data ? `de ${curta(l.data)}` : 'anterior'}, até ${horaDe(l.ate, hojeIso())}`,
  tachogram: l => `trabalho noturno como o Tachogram conta, até ${horaDe(l.ate, hojeIso())}`,
  semcartao: l => `trabalho noturno. Sem o cartão da jornada de ${curta(l.data)}, conto o pior caso`,
  noite: l => l.seCruzar ? 'trabalho noturno, se passar da meia-noite' : 'trabalho noturno desta jornada, 10 h com os martelos',
};
const AVISO_POSSO = {
  tachogram: a => `Pela regra, as 24 h da jornada anterior já fecharam. Mas o Tachogram conta de outro jeito e pode apontar excesso: para ele, ${a.resta ? `só restam ${R.fmtDuracao(a.resta)}` : 'já não resta trabalho'} até às ${horaDe(a.ate, hojeIso())}.`,
  cartao: a => a.ate == null ? `Para eu dizer quanto ganha se esperar, traga o arquivo do cartão com a jornada de ${curta(a.data)}.` : `Pode ter mais tempo, até ${R.fmtDuracao(a.ate)}. Para a conta certa, traga o arquivo do cartão com a jornada de ${curta(a.data)}.`,
  martelos: a => `Os martelos de ${curta(a.data)} estão vazios: contei como se tivesse trabalhado o tempo todo. Se não houve, escreva 0:00.`,
  partida: () => 'Falta o ponto de partida, em Ajustes: o limite da semana pode ser menor.',
  conducao: a => `Falta a condução certa de ${a.datas.map(curta).join(', ')}: contei o mais que pode ter sido. Escreva ${a.fim ? 'a hora do fim, ' : ''}a condução e os martelos ${a.datas.length > 1 ? 'desses dias' : 'desse dia'}, para o limite da semana ficar certo.`,
  reduzidos: a => `Contei como reduzido o repouso de ${a.datas.map(curta).join(', ')}: pelas horas escritas, não cabem 11 h dentro das ${a.janela / 60} h da jornada, ou falta uma hora. Com três reduzidos, a amplitude é de ${a.teto / 60} h. Confira as horas e o repouso ${a.datas.length > 1 ? 'desses dias' : 'desse dia'}.`,
  semanal: a => `${a.marcado ? `O repouso de ${curta(a.data)} está marcado como semanal, mas as horas escritas não mostram 24 h de paragem` : `Depois da jornada de ${curta(a.data)} houve 24 h ou mais de paragem. Se foi repouso semanal, marque-o nessa página`}: enquanto isso, os reduzidos de antes ainda contam, e a amplitude é de ${a.teto / 60} h.`,
  repouso: a => `Não teve 9 h de repouso antes desta jornada: a condução do dia e a amplitude contam desde as ${horaDe(a.desde, hojeIso())}.`,
};
const textoFalta = x => x.cartao ? `a hora do início de ${curta(x.data)} não bate com o cartão. Na página está ${x.escrito}, e o cartão mostra ${x.cartao}. Qual é a certa?`
  : x.inicio ? `falta a hora do início da jornada de ${curta(x.data)}. Não houve 9 h de repouso certas depois dela, por isso as duas contam juntas.`
  : x.aberto ? `em ${curta(x.data)}, o cartão mostra trabalho às ${x.aberto}, depois da hora do fim que você escreveu, e não diz até quando. Acerte a hora do fim dessa jornada.`
  : x.fim ? `falta a hora do fim da jornada de ${curta(x.data)}. Sem ela, não sei se você teve 9 h de repouso.`
  : `${x.conducao ? `falta a condução${x.martelos ? ' e os martelos' : ''}` : 'faltam os martelos'} de ${curta(x.data)}${x.martelos ? ' (se não houve martelos, escreva 0:00)' : ''}. As 24 h dessa jornada só fecham às ${R.instante(x.ate).hora} e contam juntas.`;
const possoAgora = dia => { const agora = R.agoraAbs(); return R.jaComecouOutra(D.todos(), dia, agora) ? null : R.aindaPosso(R.aoVivo(dia, agora), vizinhos(R.idDe(dia)).antes, D.todos(), D.cfg().partida, agora, D.cartao()); };
/** A mesma hora no relógio do celular, se ele não estiver na hora de Portugal. */
const noCelular = abs => { const a = new Date(abs * 6e4), c = `${String(a.getHours()).padStart(2, '0')}:${String(a.getMinutes()).padStart(2, '0')}`; return c === R.instante(abs).hora ? '' : ` (${c} no celular)`; };
/** O início escrito e o do cartão não batem, por mais de 3 h: fica o que ele disser. */
function acertarInicio({ id, data, escrito, cartao }, doCartao) {
  largarHora();
  const antes = structuredClone(D.ler(id));
  if (antes?.inicio !== escrito) return desenhar();
  const d = doCartao ? { ...structuredClone(antes), inicio: cartao } : R.comecouMesmo(antes);
  const depois = gravarPara(d); desenhar();
  avisar(`Certo: a jornada de ${curta(data)} começou às ${doCartao ? cartao : escrito}.`, () => { desfazerPagina(id, antes, depois); desenhar(); }, 'Desfazer');
}
const botoesInicio = x => [h('button', { type: 'button', class: 'botao cheio largo', onclick: () => acertarInicio(x, true) }, `Comecei às ${x.cartao}, como no cartão`),
  h('button', { type: 'button', class: 'botao largo', onclick: () => acertarInicio(x, false) }, `Comecei mesmo às ${x.escrito}`)];
// ---------- alarme do celular (o aplicativo "Alarme do Diário") ----------
const ALARME = 'diario-bordo:alarme'; // o que já foi pedido ao aplicativo: { parar, voltar }. Sem a chave, está desligado
const alarmePedido = () => { try { return JSON.parse(localStorage.getItem(ALARME)); } catch { return null; } };
const alarmeCerto = () => R.horasDoAlarme(D.todos(), D.cfg().partida, R.agoraAbs(), D.cartao());
const alarmeMudou = (a, b) => ['parar', 'voltar'].some(k => { const x = a[k] > R.agoraAbs() ? a[k] : 0, y = b[k] > R.agoraAbs() ? b[k] : 0; return b[k] == null || x !== y; });
/** Abre o aplicativo do alarme por um instante, só com as duas horas. O Chrome só deixa logo a seguir a um toque. */
function pedirAlarme(a) {
  // o código é só deste celular: o aplicativo guarda o primeiro que ele aceitar e recusa pedidos de outro lado
  const codigo = localStorage.getItem(ALARME + '-codigo') ?? [...crypto.getRandomValues(new Uint8Array(16))].map(x => x.toString(16).padStart(2, '0')).join('');
  localStorage.setItem(ALARME + '-codigo', codigo);
  localStorage.setItem(ALARME, JSON.stringify(a));
  h('a', { href: `intent://armar?parar=${a.parar}&voltar=${a.voltar}&codigo=${codigo}#Intent;scheme=diarioalarme;package=pt.diariodebordo.alarme;end` }).click();
}
/** Depois de cada toque: se a hora mudou, pede a nova. Enquanto escreve, espera, para não lhe tirar o teclado. */
function acertarAlarme() {
  const antes = alarmePedido(), a = antes && alarmeCerto();
  if (!a || !alarmeMudou(antes, a) || escrevendo() || document.hidden || document.querySelector('dialog[open]') || navigator.userActivation?.isActive === false) return;
  pedirAlarme(a); relogio?.();
}
/** O que o alarme vai fazer, debaixo das horas de parar e de voltar. */
function linhaAlarme() {
  const antes = alarmePedido(); if (!antes) return null;
  const a = alarmeCerto(), m = a.parar || a.voltar;
  if (alarmeMudou(antes, a)) return h('button', { type: 'button', class: 'botao largo' }, m ? `Acertar o alarme para as ${horaEDia(m)}` : 'Desarmar o alarme antigo'); // o toque chega a acertarAlarme, como qualquer outro
  if (m) return h('div', { class: 'pilha' }, h('p', { class: 'dica' }, `Alarme pedido para as ${horaEDia(m)}${noCelular(m)}${a.parar ? `, ${R.ANTES_DE_PARAR} minutos antes de parar` : ''}. Se não apareceu “Alarme armado”, peça outra vez.`),
    h('button', { type: 'button', class: 'botao largo', onclick: () => pedirAlarme(alarmeCerto()) }, 'Pedir o alarme outra vez'));
  return h('p', { class: 'dica' }, 'Sem alarme agora. Na pausa, ele volta a ser armado quando você marcar a volta.');
}
/** As duas horas que ele precisa de saber na estrada: quando parar e quando pode voltar, com o dia. */
function pararEVoltar(dia, fim) {
  const { v11, v9 } = R.voltaSeParar(D.todos(), D.cfg().partida, dia, fim) ?? {}, ja = fim <= R.agoraAbs();
  const cel = (rot, abs) => { const q = R.instante(abs); return h('div', {}, h('span', {}, rot), h('b', {}, q.hora), h('span', {}, `${R.SEMANA[R.diaSemana(q.data)].split('-')[0]}, ${curta(q.data)}`)); };
  return h('div', { class: 'pilha' }, h('div', { class: 'limites duas' }, cel(ja ? 'Pare já' : 'Pare até às', fim), v11 ? cel('Volte a partir das', v11.volta) : null),
    !v11 ? h('p', { class: 'dica' }, 'Não sei dizer quando pode voltar: falta acertar a hora em que iniciou a jornada anterior.') :
    h('p', { class: 'dica' }, `${ja ? 'Parando agora' : 'Parando a essa hora'}, são ${R.fmtDuracao(v11.volta - fim)} de descanso. ${v11.manda?.noturna ? 'Precisa de mais do que 11 h porque pegou a madrugada: as 24 h contam desde que começou. ' : ''}${v9?.volta < v11.volta ? `Com repouso reduzido de 9 h, a partir das ${horaEDia(v9.volta)}. ` : ''}${ja ? '' : 'Se parar antes, esta hora pode mudar. '}${noCelular(v11.volta) ? `Horas de Portugal: a volta é às ${noCelular(v11.volta).slice(2, 7)} no celular.` : ''}`));
}
/** Quanto falta para parar de trabalhar, contado ao vivo. */
function folhaVivo(dia) {
  const agora = R.agoraAbs(), feito = R.trabalhoAoVivo(dia, agora), f = R.fmtDuracao, p = feito != null && possoAgora(dia);
  if (!p) return [];
  const j = R.jornada(R.paraContas(dia)), pausa = R.pausaAberta(dia), base = hojeIso(), l = R.limiteDoTrabalho(p), fim = agora + l.resta;
  const linha = (a, b) => h('div', { class: 'contador' }, h('span', {}, a), h('b', {}, b));
  const estado = pausa != null ? `Em pausa desde as ${horaDe(pausa, base)}. ` : '';
  const sai = [h('p', { class: 'rotulo' }, 'Ainda posso trabalhar')];
  if (p.falta) sai.push(h('p', { class: 'numerao' }, '?'), h('p', { class: 'recado mal' }, `${estado}Não dá para dizer: ${textoFalta(p.falta)}`),
    ...(p.falta.cartao ? botoesInicio(p.falta) : []));
  else sai.push(h('p', { class: 'numerao' + (l.resta <= 0 ? ' mal' : '') }, f(Math.max(0, l.resta))),
    h('p', { class: 'recado' + (l.resta <= 0 ? ' mal' : l.resta <= 60 ? ' ambar' : '') }, l.resta <= 0
      ? `${estado}Não pode trabalhar mais agora. Quem manda: ${MOTIVO[l.tipo](l)}.`
      : `${estado}${pausa != null ? 'Se voltar agora, termine' : 'Termine'} até às ${horaDe(fim, base)}${noCelular(fim)}. Quem manda: ${MOTIVO[l.tipo](l)}.`));
  if (!p.falta) sai.push(pararEVoltar(dia, Math.max(agora, fim)));
  sai.push(linhaAlarme() ?? '');
  sai.push(linha('Trabalho contado até agora', f(feito)), linha('Pausas marcadas', f(R.pausasEntre(dia, j.inicio, agora))));
  if (dia.acerto?.em >= j.inicio) sai.push(linha(`Acertado às ${R.instante(dia.acerto.em).hora}: condução + martelos`, f(dia.acerto.total)));
  sai.push(h('p', { class: 'dica' }, 'Não ouço o tacógrafo: conto tudo como trabalho, menos as pausas que você marcar aqui. Disponibilidade conta como pausa. Esqueceu alguma? Escreva mais abaixo a condução e os martelos que o tacógrafo mostra, os dois, e a conta se acerta.'));
  return [h('div', { class: 'pilha' }, sai)];
}
/** Os totais escritos e a contagem não dizem o mesmo: só ele sabe se são os do tacógrafo. */
function pedirConfirmacao(dia, confirmar) {
  const n = R.contado(dia), botao = R.porConfirmar(dia, R.agoraAbs());
  if (n == null && !botao) return [];
  const u = dia.pausas?.at(-1), p = u && (u[1] == null || u[1] === u[0]) ? u[0] : null, semVolta = n != null && p != null && R.instante(p).hora !== dia.fim ? ' A última pausa ficou sem a volta marcada e conta como trabalho.' : '';
  return [h('p', { class: 'recado ambar' }, n == null ? 'A contagem ainda não usa estes dois totais. Se são os que o tacógrafo mostra agora, confirme.'
    : `Contei ${R.fmtDuracao(n)} de trabalho nesta jornada, já sem as pausas que você marcou.${semVolta} ${botao ? 'Nas contas vale isso, até você confirmar os dois totais escritos acima.' : 'Nas contas vale isso, até você escrever acima a condução e os martelos que o tacógrafo mostra, os dois.'}`),
    ...(botao ? [h('button', { type: 'button', class: 'botao largo', onclick: confirmar }, 'Os dois estão certos')] : [])];
}
function folhaPosso(dia) {
  const p = possoAgora(dia), f = R.fmtDuracao;
  if (!p) return [];
  const espera = p.esperas.length ? ` Se esperar até às ${p.esperas.map((e, i) => `${R.instante(e.ate).hora}, ${i ? '' : 'pode conduzir '}${f(e.resta)}`).join('; até às ')}.` : '';
  const avisos = p.avisos.map(a => h('p', { class: 'recado ambar' }, AVISO_POSSO[a.tipo](a)));
  if (p.falta) return [h('p', { class: 'rotulo' }, 'Ainda posso conduzir'), h('p', { class: 'numerao' }, '?'),
    h('div', { class: 'pilha mais' }, h('p', { class: 'recado mal' }, `Não dá para dizer: ${textoFalta(p.falta)}${espera}`), avisos)];
  return [h('p', { class: 'rotulo' }, 'Ainda posso conduzir'), h('p', { class: 'numerao' + (p.resta <= 0 ? ' mal' : '') }, f(p.resta)),
    h('div', { class: 'pilha mais' },
      h('p', { class: 'recado' + (p.resta <= 60 ? ' ambar' : '') }, `Quem manda agora: ${MOTIVO[p.motivo.tipo](p.motivo)}.${espera}`), avisos,
      p.limites.slice(1, 4).map(l => h('div', { class: 'contador' }, h('span', {}, maiuscula(MOTIVO[l.tipo](l))), h('b', {}, f(Math.max(0, l.resta))))),
      h('p', { class: 'dica' }, 'O trabalho que você ainda não separou conta como condução. Escreva mais abaixo a condução e os martelos, os dois, nas paradas, e a conta se acerta. A pausa de 45 min a cada 4:30 não entra aqui.'))];
}

/** Desfaz só o que a operação mudou: o que foi escrito depois, e as fotos, ficam. "base" = como a página estaria sem ela. */
function desfazerPagina(id, antes, depois, base = antes ?? R.paginaNova(id, [])) {
  const d = D.ler(id), igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  if (!d) return;
  if (Object.keys({ ...depois, ...d }).every(k => k === 'alterado' || igual(d[k], depois[k])) && (antes || !(F.daPagina(id).length || (!F.abriu() && d.cmrs.some(c => c.id))))) return antes ? D.gravar(structuredClone(antes)) : D.apagar(id);
  const novo = structuredClone(d);
  for (const k of new Set([...Object.keys(depois), ...Object.keys(base)])) if (k !== 'alterado' && !igual(depois[k], base[k]) && igual(d[k], depois[k])) { if (base[k] === undefined) delete novo[k]; else novo[k] = structuredClone(base[k]); }
  D.gravar(novo);
}

/** Grava e devolve a página como esta operação a deixou, para o "Desfazer" não levar o que a gravação juntou de outra janela. */
function gravarPara(d) { const x = structuredClone(d); if (!D.gravar(d) && d.vivo) x.vivo = true; return x; }
const mostrarPagina = id => { if (location.hash === '#/dia/' + id) desenhar(); else ir('dia/' + id); };
/** O início desta página diz quanto durou o repouso semanal de antes: o PDF dessa página, se já subiu, tem de subir outra vez. */
const semanalMudou = id => { const a = vizinhos(id).antes; if (a && R.ehSemanal(a.repouso) && !a.semanalHoras) N.refazerPdf(R.idDe(a)); };
/**
 * Marcar o fim em pausa: acabou quando a pausa começou, ou voltou a trabalhar e esqueceu-se de o marcar? "ler" = { id, fim, desde }: a página,
 * a hora do fim dela e o minuto da pausa. Devolve { desde } (a pausa), { voltou } (a hora dela), {} (não está em pausa) ou null (desistiu).
 */
async function fimEmPausa(ler, titulo, oque) {
  for (let p = ler(); p?.desde != null;) {
    const { hora } = R.instante(p.desde), sim = await perguntar(titulo, `Você está em pausa desde as ${hora}. Se não voltou a trabalhar, ${oque} nessa hora.`, `Às ${hora}, com a pausa`, 'Agora: voltei a trabalhar', 'botao cheio largo');
    if (sim == null) return null;
    // a página pode ter mudado em outra janela com a pergunta aberta. Com outra hora do fim, a resposta já não serve
    const q = ler();
    if (q?.id !== p.id || q.fim !== p.fim || (sim && q.desde == null)) { desenhar(); avisar('As horas desta jornada mudaram em outra janela. Confira a hora do fim e, se for preciso, toque outra vez.', () => {}, 'Entendi', true); return null; }
    if (q.desde === p.desde) return sim ? { desde: p.desde } : { voltou: hora };
    p = q;
  }
  return {};
}
const semVolta = p => p.voltou ? ` Não marcou a volta da pausa: contei como trabalho tudo desde as ${p.voltou}, até você escrever a condução e os martelos.` : '';
/** "Agora" põe a hora na página certa, que pode não ser a que está na tela. */
async function marcarAgora(campo, idTela) {
  const pausa = campo === 'inicio' ? {} : await fimEmPausa(() => { const n = R.agoraAbs(), o = R.ondeMarcar('fim', idTela, D.todos(), n); const d = o.erro ? null : D.ler(o.id); return d && { id: o.id, fim: d.fim, desde: R.pausaAgora(d, n) }; }, 'Quando acabou a jornada?', 'a jornada acabou');
  if (!pausa) return;
  // a jornada anterior ficou em pausa e não teve fim: acabou quando a pausa começou
  const agora = R.agoraAbs(), acabou = campo === 'inicio' ? R.fimPelaPausa(D.todos(), agora) : null;
  const era = acabou && structuredClone(D.ler(acabou.id)), fechada = acabou && { ...structuredClone(era), fim: acabou.fim };
  const m = R.ondeMarcar(campo, idTela, D.todos().map(d => acabou?.id === R.idDe(d) ? fechada : d), agora);
  if (m.erro) return avisar(m.erro, () => {}, 'Entendi', true);
  const antes = D.ler(m.id), base = structuredClone(antes ?? R.paginaNova(m.id, D.todos())), d = structuredClone(base), q = R.instante(pausa.desde ?? agora);
  let depois, fechou;
  if (pausa.voltou) d.pausas = R.voltouDaPausa(d).pausas;
  d[campo] = q.hora;
  try { if (fechada) fechou = gravarPara(fechada); depois = gravarPara(d); } catch (e) { console.error(e); return avisar('ATENÇÃO: o celular não deixou guardar. Anote no papel e faça uma cópia em Ajustes.', null, null, true); }
  if (campo === 'inicio') semanalMudou(m.id);
  mostrarPagina(m.id);
  avisar(`${campo === 'inicio' ? 'Início' : 'Fim'}: ${R.SEMANA[R.diaSemana(q.data)]}, ${curta(q.data)} às ${q.hora}.${m.semFim ? ` A jornada de ${curta(m.semFim)} ficou sem a hora do fim.` : fechada ? ` A de ${curta(fechada.data)} ficou com o fim às ${fechada.fim}, quando começou a pausa.` : ''}${semVolta(pausa)}`,
    () => { desfazerPagina(m.id, antes && base, depois, base); if (fechou) desfazerPagina(acabou.id, era, fechou); desenhar(); }, 'Desfazer', !!pausa.voltou);
}
// ---------- o repouso a correr ----------
const repousoJa = () => R.repousoCerto(D.todos(), R.repousoEmCurso(D.todos(), R.agoraAbs(), D.cartao()), R.agoraAbs(), D.cfg().partida);
const nomeRepouso = r => r.semReduzido ? 'Repouso de 11 h' : NOME_REPOUSO[r.tipo];
const NOME_REPOUSO = { d11: 'Repouso de 11 h', d39: 'Repouso de 9 h, do 3 + 9', d9: 'Repouso reduzido, de 9 h', s45: 'Repouso semanal de 45 h', s24: 'Repouso semanal reduzido, de 24 h' };
/** "18:05" hoje, "05:05 de sexta, 01/01" noutro dia. */
const horaEDia = abs => { const q = R.instante(abs); return q.hora + (q.data === hojeIso() ? '' : ` de ${R.SEMANA[R.diaSemana(q.data)].split('-')[0]}, ${curta(q.data)}`); };
/** Tocar num repouso: se a jornada ainda corre, acaba neste minuto, e o repouso começa logo a contar. */
async function marcarRepouso(tipo, idTela) {
  largarHora();
  const onde = () => R.ondeDescansar(idTela, D.todos(), R.agoraAbs(), D.cartao());
  const pausa = await fimEmPausa(() => { const o = onde(); return { id: o.id, fim: D.ler(o.id)?.fim, desde: o.pausa }; }, 'Quando começou o repouso?', 'o repouso começou');
  if (!pausa) return desenhar();
  const agora = R.agoraAbs(), o = onde();
  const antes = D.ler(o.id), base = structuredClone(antes ?? R.paginaNova(o.id, D.todos())), d = R.comRepouso(pausa.voltou ? R.voltouDaPausa(base) : base, tipo, o.corre ? pausa.desde ?? agora : null);
  let depois;
  try { depois = gravarPara(d); } catch (e) { console.error(e); desenhar(); return avisar('ATENÇÃO: o celular não deixou guardar. Anote no papel e faça uma cópia em Ajustes.', null, null, true); }
  const r = repousoJa(), corre = r?.id === o.id;
  mostrarPagina(o.id);
  if (corre) scrollTo(0, 0); // a contagem fica no alto
  if (!corre && !o.corre) return;
  avisar(`${corre ? `${nomeRepouso(r)}, contando desde as ${horaEDia(r.desde)}.` : `Fim às ${d.fim}. O repouso só conta quando as horas desta página baterem.`}${o.id === idTela ? '' : ` Ficou na página de ${curta(d.data)}.`}${semVolta(pausa)}`,
    () => { desfazerPagina(o.id, antes && base, depois, base); desenhar(); }, 'Desfazer', o.corre);
}
/** Quando pode voltar sem somar com esta jornada: o repouso e as 24 h do trabalho noturno, o que acabar mais tarde. */
function quadroVoltar(r) {
  const v = R.horaDeVoltar(D.todos(), r, R.agoraAbs(), D.cartao(), D.cfg().partida), f = R.fmtDuracao;
  if (!v) return null;
  if (v.semInicio) return h('p', { class: 'recado ambar' }, `Falta acertar a hora em que iniciou ${v.deTras ? 'a jornada anterior' : 'esta jornada'}. Sem ela, não sei se as 24 h do trabalho noturno já fecharam.`);
  const quando = horaEDia(v.volta), resta = v.resta == null ? 'o trabalho soma com o que já fez, e o máximo é 10 h' : v.resta > 0 ? `só cabem mais ${f(v.resta)} de trabalho até às ${horaEDia(v.fecha)}` : 'passa das 10 h de trabalho';
  const jaPode = v.falta <= 0, qual = v.outra == null ? 'desta jornada' : `da jornada que começou às ${horaEDia(v.outra)}`;
  return h('div', { class: `recado ${jaPode ? '' : 'ambar'} voltar` },
    h('b', {}, jaPode ? 'Já pode voltar sem somar' : `Volte às ${quando} ou depois`),
    h('span', {}, jaPode ? (v.livre5 ? 'Já passou das 05:00.' : v.noturna || v.prende ? `As 24 h ${qual} fecharam às ${horaEDia(v.fecha)}.` : 'O repouso está completo.')
      : v.livre5 ? `Faltam ${f(v.falta)}. Se começar antes, pega a madrugada, e ${resta}.`
      : v.prende ? `Faltam ${f(v.falta)}. O repouso ${v.acaba <= R.agoraAbs() ? 'acabou' : 'acaba'} às ${horaEDia(v.acaba)}, mas as 24 h ${qual} só fecham às ${horaEDia(v.fecha)}. Se voltar antes, ${resta}.`
      : !v.noturna ? `Faltam ${f(v.falta)}. Aqui manda o repouso.`
      : `Faltam ${f(v.falta)}. Aqui manda o repouso: as 24 h desta jornada fecham antes, às ${horaEDia(v.fecha)}.`),
    v.semReduzido ? h('span', {}, 'Você já usou os três repousos de 9 h desde o último semanal: este conta com 11 h.') : null,
    jaPode || !noCelular(v.volta) ? null : h('span', {}, `Hora de Portugal${noCelular(v.volta)}.`));
}
/** Quanto falta de repouso, contado ao vivo. "id" = a página que está na tela. */
function folhaRepouso(r, id) {
  const f = R.fmtDuracao, feito = r.falta <= 0, linha = (a, b) => h('div', { class: 'contador' }, h('span', {}, a), h('b', {}, b)), i = h('i');
  i.style.transform = `scaleX(${Math.min(1, r.feito / r.alvo)})`;
  return [h('p', { class: 'rotulo' }, `${nomeRepouso(r)}: ${feito ? 'completo' : 'ainda falta'}`),
    h('p', { class: 'numerao' }, f(feito ? r.feito : r.falta)),
    h('div', { class: 'pilha mais' }, h('div', { class: 'saldo' }, h('div', { class: 'barra' }, i)),
      h('p', { class: 'recado' }, feito ? `Completou às ${horaEDia(r.acaba)}${noCelular(r.acaba)}. Continuo contando até você marcar o início da próxima jornada.` : `Acaba às ${horaEDia(r.acaba)}${noCelular(r.acaba)}.`),
      quadroVoltar(r), linhaAlarme(),
      linha('Começou às', horaEDia(r.desde)), r.peloCartao ? h('p', { class: 'dica' }, 'O cartão mostra trabalho depois da hora do fim: conto o repouso só desde aí.') : null, feito ? null : linha('Já descansou', f(r.feito)),
      r.id === id ? null : h('p', { class: 'dica' }, `É o repouso da jornada de ${curta(R.lerId(r.id).data)}.`),
      r.tipo === 'd9' && R.haReduzido(D.todos(), D.cfg().partida, D.ler(r.id)) == null ? h('p', { class: 'recado ambar' }, 'Não sei quantos repousos de 9 h você já usou: falta o ponto de partida, em Ajustes. Se já usou três, conte 11 h.') : null,
      r.tipo === 'd39' && !r.semReduzido ? h('p', { class: 'dica' }, 'O 3 + 9 só vale se você fez 3 h seguidas de pausa nesta jornada. Se não fez, conte 11 h.') : null,
      feito ? null : h('p', { class: 'dica' }, `Conto pelo relógio, sem ouvir o tacógrafo.${alarmePedido() ? '' : ' O celular não toca quando acabar: ponha o despertador.'}`))];
}

/** O celular muda de hora ao passar a fronteira; o diário fica sempre na hora de Portugal. */
const outraHora = () => { const a = new Date(), l = R.instante(R.agoraAbs()).hora, c = `${String(a.getHours()).padStart(2, '0')}:${String(a.getMinutes()).padStart(2, '0')}`; return l === c ? '' : `Aqui vale a hora de Portugal: agora são ${l} (no celular, ${c}).`; };

// ---------- cartão do tacógrafo ----------
function trazerDoCartao() {
  const arq = h('input', { type: 'file', hidden: true, onchange: async () => {
    const f = arq.files[0]; arq.remove();
    if (!f) return;
    try {
      if (f.size > 30e6) throw new Error('Este arquivo não é de um cartão de condutor.');
      const { leitura, nome } = await abrir(await f.arrayBuffer(), f.name);
      const agora = Math.floor(Date.now() / 6e4), r = trazer(leitura, { dias: D.todos(), partida: D.cfg().partida, lido: lidoEm(nome, f.lastModified, agora), agora, atual: D.cartao() });
      const antes = r.paginas.map(d => [R.idDe(d), structuredClone(D.ler(R.idDe(d)))]), partida = D.cfg().partida, cartao = D.cartao();
      let depois = [], posta = null;
      const voltar = () => {
        // primeiro as que saem, para dar lugar às que voltam
        for (const nova of [true, false]) antes.forEach(([id, d], i) => { if (depois[i] && !d === nova) desfazerPagina(id, d, depois[i]); });
        if (r.partida && JSON.stringify(D.cfg().partida) === JSON.stringify(r.partida)) D.gravarCfg({ partida });
        // por conteúdo: ao voltar de outro aplicativo, tudo é lido outra vez
        if (posta && JSON.stringify(D.cartao()) === JSON.stringify(posta)) D.gravarCartao(cartao);
        desenhar();
      };
      try {
        for (const d of r.paginas) depois.push(gravarPara(d));
        if (r.partida) D.gravarCfg({ partida: r.partida });
        if (r.cartao) { D.gravarCartao(r.cartao); posta = D.cartao(); }
      } catch (e) { console.error(e); voltar(); throw new Error('O celular não deixou guardar. Nada foi mudado.'); }
      desenhar();
      const u = R.instante(r.ultima), n = (q, um, varios) => q ? `${q} ${q === 1 ? um : varios}` : '';
      avisar([`Cartão lido até ${curta(u.data)} às ${u.hora}.`, [n(r.novas, 'página nova', 'páginas novas'), n(r.completadas, 'atualizada', 'atualizadas'), n(r.diferentes, 'com hora diferente da sua, que não mexi', 'com hora diferente da sua, que não mexi')].filter(Boolean).join(', ') || 'Já estava tudo aqui',
        r.divergentes ? `${n(r.divergentes, 'página tem', 'páginas têm')} menos horas escritas do que o cartão: nas contas vale o cartão` : '',
        r.semFim ? `Em ${curta(r.semFim)} há mais trabalho do que o cartão mostra: escreva a hora em que terminou` : '',
        r.semHora ? 'O nome do arquivo não diz quando foi lido: confira a hora do fim da última jornada' : '',
        r.antigo ? 'Este arquivo é mais antigo do que o último: só preenchi o que faltava' : !partida.data && !r.partida ? 'Com este arquivo não dá para calcular os saldos desta semana' : ''].filter(Boolean).join('. ').replace('.. ', '. ') + '.', voltar, 'Desfazer', true);
      // o cartão acaba com ele parado, e já foi lido há um bocado: só ele sabe se voltou ao trabalho. Sem resposta, conta-se que sim
      const parou = r.parado ? await perguntar(`Você parou às ${R.instante(r.parado.desde).hora}`, `É o que o cartão mostra na jornada de ${curta(D.ler(r.parado.id).data)}. Depois disso, voltou a trabalhar nessa mesma jornada?`, 'Não, fiquei parado', 'Sim, voltei', 'botao largo') : null;
      if (parou != null) {
        const { id, desde } = r.parado, d = D.ler(id);
        if (!d) return;
        const era = structuredClone(d), novo = parou ? ficouParado(d, desde, R.agoraAbs(), D.todos().some(x => R.idDe(x) !== id && R.jornada(x).inicio > desde)) : voltouAoTrabalho(d, desde);
        let posto; try { posto = gravarPara(novo); } catch (e) { console.error(e); throw new Error('O celular não deixou guardar a sua resposta.' + (parou ? ' Escreva a hora do fim nessa página.' : '')); }
        // "Desfazer" também tira esta resposta, e só ela: o que outra janela mudou enquanto a pergunta esteve aberta fica
        const i = antes.findIndex(([x]) => x === id);
        if (i < 0) { antes.push([id, era]); depois.push(posto); }
        else for (const k of new Set([...Object.keys(era), ...Object.keys(posto)])) if (JSON.stringify(era[k]) !== JSON.stringify(posto[k])) { if (posto[k] === undefined) delete depois[i][k]; else depois[i][k] = structuredClone(posto[k]); }
        desenhar();
      }
    } catch (e) { console.error(e); avisar(e.message, () => {}, 'Entendi', true); }
  } });
  document.body.append(arq); arq.click();
}
const botaoCartao = classe => h('button', { type: 'button', class: classe, onclick: trazerDoCartao }, 'Trazer do cartão');

// ---------- tela: dia ----------
let aberto = null; // a página que está na tela: { id, base }, em que "base" é o que estava guardado quando a tela a leu ou gravou
const mudouAberta = () => !!aberto && D.marcaDe(aberto.id) !== aberto.base.texto;
/** Lê outra vez o que está guardado: outra janela pode ter mexido. */
function reler() { D.carregar(); if (mudouAberta()) refazerTela(); }
/** Refaz a tela sem ele pedir. Com um campo a ser escrito, espera que saia dele, ou um minuto parado: refazer agora tirava-lhe o teclado a meio. */
let porRefazer = false, tocou = 0;
const escrevendo = () => Date.now() - tocou < 6e4 && !!document.activeElement?.matches('#tela input.txt, #tela textarea');
for (const e of ['focusin', 'input']) addEventListener(e, () => { tocou = Date.now(); });
function refazerTela() { if (escrevendo()) { porRefazer = true; return false; } desenhar(); return true; }
/** A junção mexeu no texto que ele está a escrever: o campo tem de mostrar o mesmo, senão a letra seguinte apagava o que veio. */
function acertarCampo() {
  const c = document.activeElement, v = c.atual?.();
  if (v == null || v === c.value) return;
  const p = c.selectionStart; c.value = v; c.setSelectionRange(p, p);
}
let digitado = {}; // quando cada total foi escrito, na página aberta: { id, conducao, martelos, novo }
function telaDia(id) {
  const { data, parte } = R.lerId(id);
  const dia = D.ler(id) ? structuredClone(D.ler(id)) : R.paginaNova(id, D.todos());
  const pagina = aberto = { id, base: { texto: D.marcaDe(id), pagina: JSON.stringify(dia) } };
  const hoje = hojeIso(), recentes = data === hoje || data === R.somarDias(hoje, -1);
  const [a, m, n] = data.split('-');
  topoData(`${+n} de ${R.MESES[m - 1]}`, `${R.SEMANA[R.diaSemana(data)]}, ${a}${data === hoje ? ' (hoje)' : ''}${parte === 2 ? ', 2.ª jornada' : ''}`, data, d => ir('dia/' + d), 1);

  const contas = [];
  const refazer = () => contas.forEach(f => f());
  const mudar = (campo, valor, jaa) => {
    if (dia[campo] === valor) return;
    dia[campo] = valor;
    guardar(jaa);
  };
  // Guarda logo; as contas esperam a pessoa parar de digitar, para nada se mexer debaixo do dedo.
  let espera;
  const guardar = jaa => {
    try {
      const juntou = D.gravar(dia, false, pagina.base);
      pagina.base = { texto: D.marcaDe(id) };
      if (juntou) { avisar('Esta página também tinha sido mexida em outro lugar. Juntei as duas.'); if (refazerTela()) return clearTimeout(espera); acertarCampo(); }
    } catch (e) { console.error(e); avisar('ATENÇÃO: o celular não deixou guardar. Anote no papel e faça uma cópia em Ajustes.', null, null, true); }
    clearTimeout(espera);
    if (jaa) refazer(); else espera = setTimeout(refazer, 250);
  };

  // contagem ao vivo
  const vivo = h('section', { class: 'folha', hidden: true }), vivoContas = h('div', { class: 'conta dizer' });
  const mesmo = (a, b) => JSON.stringify(a) === JSON.stringify(b);
  const totais = (campo, v) => {
    if (dia[campo] === v) return;
    if (digitado.id !== id) digitado = { id };
    digitado[campo] = R.agoraAbs(); digitado.novo = true;
    mudar(campo, v);
  };
  /** Só ao sair do campo: enquanto escreve, meio número não pode acertar a contagem. */
  const acertar = () => {
    if (aberto !== pagina || digitado.id !== id || !digitado.novo) return;
    digitado.novo = false;
    const antes = structuredClone(dia), tirado = R.tirarFimDoCartao(dia);
    const a = (dia.vivo || R.trabalhoAoVivo(dia, R.agoraAbs()) != null || R.contado(dia) != null) && R.acertoDosDois(dia, digitado), novo = a && !mesmo(a, dia.acerto);
    if (novo) R.novoAcerto(dia, a);
    if (novo || tirado) guardar();
    if (!tirado) return;
    setTimeout(refazerTela); // só depois de se saber se passou para outro campo
    avisar(`Em ${curta(data)} há mais trabalho do que o cartão mostra, por isso tirei a hora do fim, que era do cartão (${tirado}). Escreva a hora em que terminou.`, () => {
      const d = structuredClone(D.ler(id));
      if (!d || d.fim) return;
      d.fim = tirado; for (const k of ['kmChegada', 'chegada']) if (!d[k]) d[k] = antes[k];
      // com o trabalho já corrigido, volta tudo como o cartão tinha posto. Senão, é ele a dizer que acabou a essa hora: deixa de ser do cartão
      const doCartao = { ...structuredClone(d), repouso: d.repouso || antes.repouso, semanalHoras: d.semanalHoras || antes.semanalHoras, doCartao: antes.doCartao, provado: antes.provado };
      if (R.tempoTrabalho(doCartao) > 1440 || R.tirarFimDoCartao(structuredClone(doCartao))) D.gravar(d);
      else {
        // o trabalho é o do cartão até ao fim: nada a confirmar
        if (antes.vivo) { if (antes.acerto) doCartao.acerto = antes.acerto; else delete doCartao.acerto; }
        else doCartao.acerto = { em: R.fimNasContas(doCartao) ?? R.jornada(doCartao).fim, total: R.tempoTrabalho(doCartao) };
        D.gravar(doCartao);
      }
      desenhar();
    }, `Foi mesmo às ${tirado}`, true);
  };
  const confirmarTotais = () => {
    largarHora(); if (!R.porConfirmar(dia, R.agoraAbs())) return refazer(); // o botão era dos totais de antes
    const antes = dia.acerto, era = dia.doCartao, a = { em: Math.max(R.agoraAbs(), R.jornada(dia).fim ?? 0), total: R.tempoTrabalho(dia) };
    R.novoAcerto(dia, a); digitado = { id }; guardar(true);
    avisar(`Certo: ${R.fmtDuracao(a.total)} de trabalho.`, () => {
      const d = structuredClone(D.ler(id));
      if (!d || !mesmo(d.acerto, a)) return;
      if (antes) d.acerto = antes; else delete d.acerto;
      if (era?.fim && d.fim === era.fim) d.doCartao = { ...d.doCartao, fim: era.fim };
      D.gravar(d); desenhar();
    }, 'Desfazer');
  };
  const botaoPausa = h('button', { type: 'button', class: 'botao cheio largo mais', onclick: () => {
    const agora = R.agoraAbs(), antes = dia.pausas, l = structuredClone(antes ?? []), desde = R.pausaAberta(dia);
    if (desde == null) l.push([agora, null]); else if (agora > desde) l.at(-1)[1] = agora; else l.pop();
    dia.pausas = l; guardar(true);
    const posta = JSON.stringify(l);
    avisar(desde == null ? `Pausa às ${R.instante(agora).hora}.` : `De volta às ${R.instante(agora).hora}. A pausa durou ${R.fmtDuracao(agora - desde)}.`, () => {
      const d = structuredClone(D.ler(id));
      if (!d || JSON.stringify(d.pausas) !== posta) return;
      if (antes) d.pausas = antes; else delete d.pausas;
      D.gravar(d); desenhar();
    }, 'Desfazer');
  } });
  const botaoAcabou = h('button', { type: 'button', class: 'botao largo mais', hidden: true, onclick: () => { const a = R.fimPelaPausa(D.todos(), R.agoraAbs()); if (a?.id === id) { dia.fim = a.fim; guardar(true); desenhar(); } } });
  vivo.append(vivoContas, botaoPausa, botaoAcabou);
  contas.push(() => {
    const p = folhaVivo(dia), a = p.length && R.fimPelaPausa(D.todos(), R.agoraAbs());
    vivoContas.replaceChildren(...p); vivo.hidden = !p.length;
    botaoPausa.textContent = R.pausaAberta(dia) == null ? 'Comecei uma pausa' : 'Voltei ao trabalho';
    botaoAcabou.hidden = a?.id !== id; if (a?.id === id) botaoAcabou.textContent = `Já terminei: fim às ${a.fim}`;
  });

  // o repouso a correr: também na página de hoje, enquanto não tiver nada
  const descanso = h('section', { class: 'folha', hidden: true });
  const repousoAqui = () => { const r = repousoJa(); return r && (r.id === id || (data === hojeIso() && !R.temTrabalho(dia))) ? r : null; };
  contas.push(() => { const r = repousoAqui(); descanso.replaceChildren(h('div', { class: 'conta dizer' }, r ? folhaRepouso(r, id) : [])); descanso.hidden = !r; });

  // amplitude
  const trilho = h('div', { class: 'trilho', 'aria-hidden': 'true' }, h('i'), h('i'), h('i'));
  const limites = h('div', { class: 'limites' }), recJornada = h('div', { class: 'pilha mais conta', 'aria-live': 'polite' });
  contas.push(() => {
    const j = R.jornadaSeguida(D.todos(), dia), agora = R.agoraAbs();
    const partes = [j.lim.a11, j.lim.a9 - j.lim.a11, j.lim.janela - j.lim.a9];
    const semInicio = !!j.anterior && j.desde == null, aberta = j.inicio != null && j.fim == null && !semInicio && agora >= j.inicio && agora < j.inicio + j.lim.janela;
    let feito = j.amplitude ?? (aberta ? agora - (j.desde ?? j.inicio) : 0);
    trilho.classList.toggle('vazio', j.inicio == null);
    [...trilho.children].forEach((i, k) => { i.style.flex = `${partes[k]} 0 0`; i.style.setProperty('--cheio', Math.max(0, Math.min(1, feito / partes[k]))); feito -= partes[k]; });
    // nunca um repouso que acabe antes do que as contas dizem. Se elas não sabem o fim, aqui também não
    const nas = j.fim == null ? null : R.fimNasContas(dia), repouso = min => nas == null ? null : Math.max(j.fim, nas) + min;
    const quando = abs => { if (abs == null) return ['--:--', '']; const q = R.instante(abs); return [q.hora, q.data === data ? '' : ` de ${q.data.slice(8)}/${q.data.slice(5, 7)}`]; };
    const cel = (rot, abs, falta) => { const [hr, dd] = quando(abs); return h('div', {}, h('span', {}, rot), h('b', {}, hr), h('span', {}, falta ?? (dd ? dd.trim().replace('de ', 'dia ') : ' '))); };
    const falta = abs => aberta ? (abs > agora ? `faltam ${R.fmtDuracao(abs - agora)}` : `passou ${R.fmtDuracao(agora - abs)}`) : null;
    limites.replaceChildren(...(j.fim != null
      ? [cel('Amplitude', null), cel('Repouso 9 h', repouso(540)), cel('Repouso 11 h', repouso(660))]
      : [cel(`${j.lim.a11 / 60} horas às`, j.ate11, falta(j.ate11)), cel(`${j.lim.a9 / 60} horas às`, j.ate9, falta(j.ate9)), cel(`${j.lim.janela / 60} horas às`, j.fimJanela)]));
    if (j.fim != null) limites.firstChild.children[1].textContent = R.fmtDuracao(j.amplitude);
    const rec = [];
    const r = (cls, t) => rec.push(h('p', { class: 'recado ' + cls }, t));
    if (j.anterior) r('ambar', `Entre a jornada de ${curta(j.anterior.data)} e esta ${semInicio ? 'pode ter parado só' : j.anterior.fim ? 'parou' : 'parou no máximo'} ${R.fmtDuracao(Math.max(0, j.parou))}. Com menos de 9 h não é repouso diário: ${semInicio ? 'as duas contam juntas, e falta a hora do início da primeira' : `a condução do dia e a amplitude contam desde as ${horaDe(j.desde, data)}`}.`);
    // com a contagem no alto da página, a pergunta já está lá
    const q = R.duvidaInicio(dia); if (q && !possoAgora(dia)?.falta) { r('mal', maiuscula(textoFalta(q))); rec.push(...botoesInicio(q)); }
    const aberto = R.trabalhoAberto(dia);
    if (aberto) r('mal', `O cartão mostra trabalho às ${aberto}, depois da hora do fim, ${dia.fim}, e não diz até quando. Acerte a hora do fim: até lá, não conto o repouso.`);
    else for (const [cls, t] of avisosNoite(dia, data)) r(cls, t); // sem saber quando acabou, até podia parecer noturna
    const h11 = j.lim.a11 / 60, h9 = j.lim.a9 / 60;
    if (j.estado === 'reduzido' && ['', 'd11'].includes(dia.repouso)) r('ambar', `Passou das ${h11} h. O repouso desta noite conta como reduzido, mesmo que você durma 11 h, a não ser que tenha feito o 3 + 9.`);
    if (R.naoCabe(dia)) r('mal', `A condução e os martelos somam mais do que as ${R.fmtDuracao(R.jornada(dia).amplitude)} entre o início e o fim. Confira as horas: enquanto não baterem, conto que você acabou mais tarde.`);
    if (j.estado === 'excedido') r('mal', `Passou das ${h9} h de amplitude: não cabem 9 h de repouso dentro das ${j.lim.janela / 60} h. Confira as horas no tacógrafo.`);
    if (R.horaRepetida(j.inicio) || R.horaRepetida(j.fim)) r('ambar', 'Nesta noite o relógio atrasou e a hora da 01:00 às 02:00 existiu duas vezes. Confira a amplitude no tacógrafo.');
    if (j.fim != null && R.diaSemana(data) === 6 && R.instante(j.fim).data !== data) r('ambar', 'Esta jornada passou de domingo para segunda. Aqui toda a condução conta na semana de domingo; no tacógrafo ela se divide à meia-noite.');
    const mostra = abs => { if (abs == null) return '\u00a0'; const q = R.instante(abs).data; return `${R.SEMANA[R.diaSemana(q)].split('-')[0]}, ${curta(q)}`; };
    diaIni.textContent = mostra(j.inicio); diaFim.textContent = mostra(j.fim);
    const fuso = recentes ? outraHora() : '';
    if (fuso) rec.push(h('p', { class: 'dica' }, fuso));
    segunda.hidden = parte === 2 || !!D.ler(data + '_2') || j.fim == null || R.instante(j.fim).data !== data;
    const ontem = vizinhos(id).antes;
    if (ontem && j.inicio != null && !j.anterior) { const f = R.fimNasContas(ontem); const i = j.desde ?? j.inicio; if (f != null && i > f) rec.push(h('p', { class: 'dica' }, `Repouso antes desta jornada: ${R.fmtDuracao(i - f)}`)); }
    recJornada.replaceChildren(...rec);
    recJornada.hidden = !rec.length;
  });
  const diaIni = h('p', { class: 'dica' }), diaFim = h('p', { class: 'dica' });
  const segunda = h('button', { type: 'button', class: 'botao leve mais', hidden: true, onclick: () => ir(`dia/${data}_2`) }, 'Comecei outra jornada neste dia');
  const partes = parte === 2 || D.ler(data + '_2') ? h('nav', { class: 'partes', 'aria-label': 'Jornadas deste dia' }, [data, data + '_2'].map((i, k) => h('a', { class: 'botao', href: '#/dia/' + i, 'aria-current': i === id ? 'page' : null }, `${k + 1}.ª jornada${D.ler(i)?.inicio ? `, ${D.ler(i).inicio}` : ''}`))) : null;
  const posso = h('section', { class: 'folha', hidden: true });
  contas.push(() => { const p = folhaPosso(dia); posso.replaceChildren(h('div', { class: 'conta dizer' }, p)); posso.hidden = !p.length; });
  const fer = R.feriadosEm(data);
  const trazido = dia.trazidoDe && !D.ler(id) ? h('p', { class: 'dica' }, `Veículo e local vieram da página de ${dataCurta(dia.trazidoDe).slice(0, 5)}. Corrija só o que mudou.`) : null;
  const jornada = h('section', { class: 'folha argolas' }, h('h2', { class: 'so-leitor' }, 'Jornada'), partes,
    fer.length ? h('p', { class: 'recado', }, `Feriado nacional: ${fer.length === 12 ? 'nos 12 países' : fer.map(f => R.PAISES[f]).join(', ')}.`) : null,
    h('div', { class: 'par' + (fer.length ? ' mais' : '') },
      campoHora('Iniciei às', dia.inicio, v => { mudar('inicio', v); semanalMudou(id); }, { rodape: diaIni, agora: recentes && (() => marcarAgora('inicio', id)) }),
      campoHora('Terminei às', dia.fim, v => mudar('fim', v), { rodape: diaFim, agora: recentes && (() => marcarAgora('fim', id)) })),
    h('div', { class: 'regua conta dizer' }, trilho, limites), recJornada, segunda,
    h('div', { class: 'mais' }, escolha('Condutores', [[1, '1 condutor'], [2, '2 condutores']], dia.condutores, v => { mudar('condutores', v, true); dupla.hidden = v !== 2; })));
  const dupla = h('div', { class: 'par mais', hidden: dia.condutores !== 2 }, campoTexto('Condutor 1', dia.condutor1, v => mudar('condutor1', v)), campoTexto('Condutor 2', dia.condutor2, v => mudar('condutor2', v)));
  jornada.append(dupla);

  // viagem e CMR
  const listaCmr = h('div', { class: 'pilha' });
  const vazio = () => { const c = dia.cmrs.at(-1); return dia.cmrs.length > 1 && !c.numero.trim() && !c.reservas.trim() && !(c.id && (!F.abriu() || F.doCmr(id, c).length)); };
  const tirar = h('button', { type: 'button', class: 'botao', onclick: () => { if (vazio()) { dia.cmrs.pop(); guardar(); } desenharCmr(); } }, 'Tirar o último, que está vazio');
  const verTirar = () => { tirar.hidden = !vazio(); };
  const desenharCmr = focar => {
    const soltas = F.soltas(id, dia.cmrs);
    listaCmr.replaceChildren(...dia.cmrs.map((c, i) => h('div', { class: 'pilha' },
      campoTexto(dia.cmrs.length > 1 ? `CMR / Guia ${i + 1}` : 'CMR / Guia de transporte', c.numero, v => { c.numero = v; guardar(); verTirar(); }, { placeholder: 'Número do documento', atual: () => c.numero }),
      campoTexto('Reservas', c.reservas, v => { c.reservas = v; guardar(); verTirar(); }, { atual: () => c.reservas }), fotosDoCmr(id, dia, i))),
      h('button', { type: 'button', class: 'botao leve', onclick: () => { dia.cmrs.push({ numero: '', reservas: '' }); guardar(); desenharCmr(true); } }, 'Juntar outro CMR'),
      tirar, soltas.length ? h('div', { class: 'pilha' }, h('p', { class: 'dica' }, 'Fotos de um CMR que já não está nesta página:'), grelhaFotos(soltas)) : '');
    verTirar();
    if (focar) listaCmr.querySelectorAll('input')[dia.cmrs.length * 2 - 2].focus();
  };
  desenharCmr();

  // veículo
  const kms = h('p', { class: 'dica', 'aria-live': 'polite' });
  contas.push(() => {
    const t = R.kmTotal(dia), mal = dia.kmSaida !== '' && dia.kmChegada !== '' && t == null;
    kms.className = 'dica' + (mal ? ' mal' : '');
    kms.textContent = mal ? 'Os Kms de chegada são menores que os de saída.' : t != null ? `Kms totais: ${milhar(t)}` : 'O total aparece quando os dois estiverem preenchidos.';
  });

  // condução
  const painel = h('div', { class: 'pilha mais' });
  contas.push(() => painel.replaceChildren(h('div', { class: 'pilha conta dizer' }, pedirConfirmacao(dia, confirmarTotais), painelNoite(dia, data), painelConducao(dia, data))));

  // repouso
  const contado = h('p', { class: 'dica' }), horasSemanal = h('div', { class: 'mais' }, campoHora('Horas de repouso semanal', dia.semanalHoras, v => mudar('semanalHoras', v), { tipo: 'duracao' }), contado);
  const recRep = h('p', { class: 'recado ambar mais', hidden: true }), diz = h('p', { class: 'dica mais' });
  const comecar = h('button', { type: 'button', class: 'botao cheio largo mais', onclick: () => marcarRepouso(dia.repouso, id) }, 'Começar o repouso agora');
  contas.push(() => {
    const r = repousoJa(), aqui = r?.id === id, o = R.ondeDescansar(id, D.todos(), R.agoraAbs(), D.cartao());
    const hs = R.horasDoSemanal(D.todos(), dia, D.cartao()), j = R.jornadaSeguida(D.todos(), dia);
    // enquanto corre, as horas estão no alto da página. O campo não sai da tela com o dedo nele
    horasSemanal.hidden = !R.ehSemanal(dia.repouso) || (aqui && !dia.semanalHoras && !horasSemanal.contains(document.activeElement));
    contado.textContent = dia.semanalHoras ? '' : hs != null ? `Pelas páginas foram ${R.fmtDuracao(hs)}, do fim desta jornada ao início da seguinte. Só escreva se foi diferente.` : 'Pode deixar em branco: conto sozinho quando você marcar o início da próxima jornada.';
    comecar.hidden = !(dia.repouso && o.corre && o.id === id);
    diz.textContent = dia.repouso && R.trabalhoAberto(dia) ? 'O cartão mostra trabalho depois da hora do fim. Acerte essa hora, no alto da página, e eu conto o repouso.'
      : aqui ? `Contando desde as ${horaEDia(r.desde)}. A contagem está no alto da página.`
      : o.id !== id ? `Ao tocar, vale para a jornada de ${curta(R.lerId(o.id).data)}.`
      : !dia.repouso && o.corre ? `Ao tocar, ${dia.inicio ? 'a jornada termina nesse minuto e ' : ''}o repouso começa a contar${dia.inicio ? '' : ' nesse minuto'}.`
      : dia.repouso && dia.fim && recentes && R.lerHora(dia.inicio) == null && !R.jaComecouOutra(D.todos(), dia, R.agoraAbs()) ? 'Para eu contar o repouso, escreva também a hora em que iniciou.' : '';
    diz.hidden = !diz.textContent;
    const t = dia.repouso === 's45' && hs != null && hs < R.LIMITES.semanalRegular ? 'Menos de 45 h é repouso semanal reduzido.'
      : dia.repouso === 's24' && hs != null && hs < R.LIMITES.semanalReduzido ? 'Menos de 24 h não chega a ser repouso semanal.'
      : dia.repouso === 'd11' && j.estado === 'reduzido' ? `A amplitude passou das ${j.lim.a11 / 60} h: marque “9 h, reduzido”, para o contador ficar certo.` : '';
    recRep.textContent = t; recRep.hidden = !t;
  });
  const opRep = [['d11', '11 h'], ['d39', '3 + 9 h'], ['d9', '9 h, reduzido'], ['s45', 'Semanal 45 h'], ['s24', 'Semanal reduzido']];

  // extras
  const detalhe = {
    ferry: h('div', { class: 'par', hidden: !dia.ferry }, campoTexto('Ferryboat / Comboio de', dia.ferryDe, v => mudar('ferryDe', v)), campoTexto('Para', dia.ferryPara, v => mudar('ferryPara', v))),
  };
  for (const [k, r] of [['combustivel', 'Combustível'], ['adblue', 'AdBlue'], ['frigorifico', 'Frigorífico']])
    detalhe[k] = h('div', { hidden: !dia[k] }, campoTexto(`${r} (litros)`, dia[k + 'Valor'], v => mudar(k + 'Valor', v), { inputMode: 'decimal' }));
  const extras = escolha('Toque no que aconteceu hoje', [['adr', 'Mercadorias perigosas'], ['cargas', 'Cargas e/ou descargas'], ['noturno', 'Trabalho noturno'], ['fora', 'Noite fora da residência'], ['ferry', 'Ferryboat / Comboio'], ['combustivel', 'Combustível'], ['adblue', 'AdBlue'], ['frigorifico', 'Frigorífico']],
    dia, (k, v) => { mudar(k, v, true); if (detalhe[k]) detalhe[k].hidden = !v; }, { varias: true, grade: true });

  // com a jornada a correr, a contagem abre a página; escolhe-se aqui para nada mudar de lugar enquanto se digita
  const primeiro = R.trabalhoAoVivo(dia, R.agoraAbs()) != null;
  const cabeca = primeiro ? vivo : repousoAqui() ? descanso : jornada;
  if (cabeca !== jornada) { cabeca.classList.add('argolas'); jornada.classList.remove('argolas'); }
  $('#tela').replaceChildren(
    cabeca, ...[jornada, descanso, vivo].filter(x => x !== cabeca), posso,
    folha('Viagem', h('div', { class: 'pilha' }, trazido, h('div', { class: 'par' }, campoTexto('Local de saída', dia.saida, v => mudar('saida', v)), campoTexto('Local de chegada', dia.chegada, v => mudar('chegada', v))), listaCmr)),
    folha('Veículo', h('div', { class: 'pilha' },
      h('div', { class: 'par' }, campoTexto('Matrícula', dia.matricula, v => mudar('matricula', v), { codigo: true }), campoTexto('Reboque', dia.reboque, v => mudar('reboque', v), { codigo: true })),
      h('div', { class: 'par' }, campoTexto('Kms de saída', dia.kmSaida, v => mudar('kmSaida', v), { numero: true }), campoTexto('Kms de chegada', dia.kmChegada, v => mudar('kmChegada', v), { numero: true })), kms)),
    folha('Condução e trabalho', h('div', { class: 'par' }, campoHora('Condução do dia', dia.conducao, v => totais('conducao', v), { tipo: 'duracao', dia: true, acabou: acertar }), campoHora('Martelos', dia.martelos, v => totais('martelos', v), { tipo: 'duracao', dia: true, acabou: acertar })), h('div', { class: 'mais' }, botaoCartao('botao leve')), painel),
    folha('Repouso no fim do dia', escolha('Diário ou semanal', opRep, dia.repouso, v => { if (v) marcarRepouso(v, id); else { mudar('repouso', v, true); desenhar(); avisar('Repouso desmarcado.' + (dia.fim ? ` A hora do fim, ${dia.fim}, ficou.` : '')); } }, { livre: true }), diz, comecar, horasSemanal, recRep),
    folha('Extras', extras, h('div', { class: 'pilha mais' }, Object.values(detalhe))),
    folha('Notas', campoTexto('Escreva o que quiser', dia.notas, v => mudar('notas', v), { area: true, atual: () => dia.notas })),
    h('div', { class: 'acoes' },
      h('button', { type: 'button', class: 'botao cheio largo', onclick: () => { largarHora(); salvar(id); } }, 'Salvar'), linhaNuvem('dica'),
      h('button', { type: 'button', class: 'botao largo', onclick: () => { largarHora(); if (D.ler(id)) pdfDoDia(D.ler(id)); else avisar('Preencha alguma coisa primeiro.'); } }, 'PDF deste dia'),
      D.ler(id) && h('button', { type: 'button', class: 'botao perigo largo', onclick: () => apagarDia(id) }, 'Apagar esta página')));
  refazer();
  relogio = refazer;
}
async function apagarDia(id) {
  await F.pronto();
  const copia = D.ler(id), fotos = F.daPagina(id), sos = fotos.filter(f => !confirmada(f)).length;
  if (!copia || !await perguntar('Apagar esta página?', `Tudo o que foi lançado em ${dataCurta(copia.data)}${copia.parte === 2 ? ', 2.ª jornada,' : ''} sai do celular${fotos.length ? `, com ${fotos.length === 1 ? 'a foto' : `as ${fotos.length} fotos`} do CMR` : ''}.${sos ? ` ${sos === 1 ? 'Uma foto não está confirmada no Google Drive: pode só existir' : `${sos} fotos não estão confirmadas no Google Drive: podem só existir`} neste celular.` : ''}`, 'Apagar')) return;
  try { if (fotos.length) F.apagar(fotos); } catch (e) { console.error(e); return avisar('Não consegui apagar as fotos. A página ficou como estava.'); }
  D.apagar(id); desenhar();
  avisar('Página apagada.', desfazendo(() => { if (fotos.length) F.repor(fotos); D.gravar(copia); }), 'Desfazer');
}

function painelConducao(dia, ate, semPrimeiro = false) {
  const p = D.cfg().partida, s = R.saldos(D.todos(), p, ate), sai = [];
  const junto = dia ? R.periodo(D.todos(), dia) : [], c = dia && junto.reduce((n, d) => n + (R.conducaoDe(d) ?? 0), 0), x = dia && R.divergencias(dia);
  const doDia = junto.length > 1 ? ', somando a jornada anterior, porque não houve 9 h de repouso entre as duas' : '';
  if (x?.em.includes('trabalho')) sai.push(h('p', { class: 'recado ambar' }, `O cartão mostra ${x.conducao} de condução e ${x.martelos} de martelos nesta jornada, mais do que está escrito aqui. Nas contas vale o cartão.`));
  if (x?.em.includes('horas')) sai.push(h('p', { class: 'recado ambar' }, `No cartão, esta jornada ${[x.inicio && `começou às ${x.inicio}`, x.fim && `acabou às ${x.fim}`].filter(Boolean).join(' e ')}. Confira as horas escritas mais acima.`));
  if (dia && c > R.LIMITES.diariaMax) sai.push(h('p', { class: 'recado mal' }, `Passou das 10 h de condução num dia${doDia}. Confira no tacógrafo.`));
  else if (dia && c > R.LIMITES.diaria) sai.push(h('p', { class: 'recado ambar' }, `Conta como dia de 10 h de condução${doDia}.`));
  if (s.semana == null) {
    sai.push(h('div', { class: 'recado' }, p.data && ate < p.data ? `Este dia é anterior ao ponto de partida (${dataCurta(p.data)}). As horas dele já estão somadas lá.` : 'Para mostrar quantas horas ainda tem, preciso saber o que você já conduziu nesta semana e na anterior.',
      p.data && ate < p.data ? null : h('button', { type: 'button', class: 'botao cheio largo', onclick: () => ir('ajustes') }, 'Preencher o ponto de partida')));
    return sai;
  }
  sai.push(
    saldo('Ainda fico com, nesta semana', s.semana, R.LIMITES.semanal, s.limitadoPor === '90' ? 'O limite aqui vem das 90 h em duas semanas.' : `Conduzido: ${R.fmtDuracao(s.atual.total)} de 56:00`),
    saldo('Ainda fico com, bissemanais', s.bissemanal, R.LIMITES.bissemanal, `Conduzido nas duas semanas: ${R.fmtDuracao(s.anterior.total + s.atual.total)} de 90:00`));
  if (semPrimeiro) sai.splice(-2, 1);
  else if (s.limitadoPor === '90') sai.at(-2).querySelector('.barra i').style.transform = `scaleX(${Math.min(1, Math.max(0, 1 - s.semana / R.LIMITES.semanal))})`;
  if (s.atual.dez != null) sai.push(h('div', { class: 'contador' }, h('span', {}, 'Dias de 10 h nesta semana'), bolas(s.atual.dez, R.LIMITES.dezPorSemana)));
  if (s.reduzidos != null) sai.push(h('div', { class: 'contador' }, h('span', {}, 'Repousos reduzidos desde o semanal'), bolas(s.reduzidos, R.LIMITES.reduzidos)));
  if (s.atual.dez > R.LIMITES.dezPorSemana) sai.push(h('p', { class: 'recado mal' }, 'O limite é de 2 dias de 10 h por semana.'));
  if (s.reduzidos > R.LIMITES.reduzidos) sai.push(h('p', { class: 'recado mal' }, 'O limite é de 3 repousos reduzidos entre dois semanais.'));
  const faltam = [...s.anterior.semConducao, ...s.atual.semConducao].filter(d => d !== dia?.data || dia.conducao);
  if (faltam.length) sai.push(h('p', { class: 'recado ambar' }, `Falta a condução de ${faltam.map(d => dataCurta(d).slice(0, 5)).join(', ')}. O saldo mostrado está maior do que o real.`));
  const semRep = s.reduzidos == null ? [] : R.semRepouso(D.todos(), p, dia ? R.somarDias(ate, -1) : ate);
  if (semRep.length) sai.push(h('p', { class: 'recado ambar' }, `Falta marcar o repouso de ${semRep.map(d => dataCurta(d).slice(0, 5)).join(', ')}.`));
  return sai;
}

// ---------- tela: semana ----------
function linhaDia(id, d, hoje) {
  const { data: iso, parte } = R.lerId(id);
  const j = d && R.jornada(d);
  const trajeto = d && [d.saida, d.chegada].filter(Boolean).join(' → ');
  const km = d && R.kmTotal(d);
  const det = d && [d.inicio && `${d.inicio}${j.fim != null ? ` às ${R.instante(j.fim).hora}` : ''}`, km != null && `${milhar(km)} km`, d.matricula, REPOUSO[d.repouso]?.replace(/ \(.*/, ''), F.daPagina(id).length && (F.daPagina(id).length === 1 ? '1 foto' : `${F.daPagina(id).length} fotos`)].filter(Boolean).join(', ');
  return h('li', {}, h('button', { type: 'button', class: 'dia' + (d ? '' : ' vazio') + (iso === hoje ? ' hoje' : ''), onclick: () => ir('dia/' + id) },
    h('span', { class: 'n' }, h('b', {}, +iso.slice(8)), R.SEMANA[R.diaSemana(iso)].slice(0, 3) + (parte === 2 ? ' 2.ª' : '')),
    h('span', { class: 'q' }, d ? trajeto || 'Página sem local' : 'Sem lançamento'),
    h('span', { class: 'c' }, d?.conducao || ''),
    d && h('span', { class: 'd' }, det)));
}
function telaSemana(seg) {
  const dom = R.somarDias(seg, 6), hoje = hojeIso(), dias = D.todos().filter(d => d.data >= seg && d.data <= dom);
  const p = D.cfg().partida, s = R.saldos(D.todos(), p, dom);
  topoData(`${dataCurta(seg).slice(0, 5)} a ${dataCurta(dom).slice(0, 5)}`, seg === R.segundaDe(hoje) ? 'esta semana' : 'semana de ' + dom.slice(0, 4), seg, d => ir('semana/' + R.segundaDe(d)), 7);
  const mes = seg === R.segundaDe(hoje) ? hoje.slice(0, 7) : seg.slice(0, 7);
  const noites = dias.filter(d => R.noiteDe(D.todos(), d, R.agoraAbs(), D.cartao())?.estado === 'passou').map(d => d.data).sort();
  const soma = dias.reduce((n, d) => n + (R.lerDuracao(d.conducao) ?? 0), 0);
  $('#tela').replaceChildren(
    h('section', { class: 'folha argolas' }, s.semana != null
      ? [h('p', { class: 'rotulo' }, seg === R.segundaDe(hoje) ? 'Condução que ainda tenho nesta semana' : 'Condução que sobrou nesta semana'), h('p', { class: 'numerao' + (s.semana < 0 ? ' mal' : '') }, R.fmtDuracao(s.semana))]
      : [h('p', { class: 'rotulo' }, 'Condução lançada nesta semana'), h('p', { class: 'numerao' }, R.fmtDuracao(soma))],
      h('div', { class: 'pilha mais' }, painelConducao(null, dom, true), s.proxima != null && h('p', { class: 'dica' }, `Na semana seguinte poderá conduzir até ${R.fmtDuracao(s.proxima)}, se não conduzir mais nesta.`))),
    noites.length ? h('p', { class: 'recado mal' }, `Trabalho noturno acima de 10 h nas 24 h que começaram em ${noites.map(curta).join(', ')}.`) : '',
    folha('Dias', h('ul', { class: 'dias' }, Array.from({ length: 7 }, (_, i) => R.somarDias(seg, i)).flatMap(iso => [iso, D.ler(iso + '_2') && iso + '_2']).filter(Boolean).map(id => linhaDia(id, D.ler(id), hoje)))),
    folha('Totais lançados', h('div', { class: 'totais' }, h('div', {}, h('span', {}, 'Condução'), h('b', {}, R.fmtDuracao(soma))), h('div', {}, h('span', {}, 'Trabalho'), h('b', {}, R.fmtDuracao(s.atual.trabalho))), h('div', {}, h('span', {}, 'Kms'), h('b', {}, milhar(s.atual.km))))),
    h('div', { class: 'acoes' },
      h('button', { type: 'button', class: 'botao cheio largo', onclick: () => pdfPeriodo(dias, `Semana de ${dataCurta(seg)} a ${dataCurta(dom)}`, `diario-semana-${seg}.pdf`) }, 'PDF desta semana'),
      h('button', { type: 'button', class: 'botao largo', onclick: () => pdfMes(mes) }, `PDF de ${nomeMes(mes)}`)));
}
const nomeMes = m => `${R.MESES[+m.slice(5) - 1]} de ${m.slice(0, 4)}`;
const pdfMes = m => pdfPeriodo(D.todos().filter(d => d.data.startsWith(m)), maiuscula(nomeMes(m)), `diario-${m}.pdf`);

// ---------- tela: procurar ----------
let busca = '';
function telaProcurar() {
  topoSimples('Procurar');
  const res = h('div', { class: 'pilha' });
  const listar = () => {
    const achados = R.procurar(D.todos(), busca), hoje = hojeIso();
    if (!achados.length) return res.replaceChildren(folha(null, h('p', {}, D.todos().length ? `Nada encontrado para “${busca}”.` : 'Ainda não há dias lançados.'), h('p', { class: 'dica' }, D.todos().length ? 'Tente só uma parte: 03/01, os números da matrícula ou o fim do CMR.' : 'Comece pela página de hoje.')));
    const meses = Map.groupBy ? Map.groupBy(achados, d => d.data.slice(0, 7)) : achados.reduce((mp, d) => mp.set(d.data.slice(0, 7), [...(mp.get(d.data.slice(0, 7)) ?? []), d]), new Map());
    res.replaceChildren(...[...meses].map(([m, ds]) => h('section', { class: 'folha' },
      h('div', { class: 'mes' }, h('h2', {}, maiuscula(nomeMes(m))), h('button', { type: 'button', class: 'botao leve', 'aria-label': `PDF de ${nomeMes(m)}`, onclick: () => pdfMes(m) }, 'PDF do mês')),
      h('ul', { class: 'dias' }, ds.map(d => linhaDia(R.idDe(d), d, hoje))))));
  };
  $('#tela').replaceChildren(folha(null, campoTexto('Data, matrícula, reboque, CMR ou local', busca, v => { busca = v; listar(); }, { type: 'search', enterKeyHint: 'search', dica: 'Exemplos: 03/01, janeiro, Burgos' })), res);
  listar();
}

// ---------- tela: ajustes ----------
let instalar = null;
function telaAjustes() {
  topoSimples('Ajustes');
  const cfg = D.cfg(), p = cfg.partida;
  const mudarP = (k, v) => { D.gravarCfg({ partida: { ...D.cfg().partida, data: D.cfg().partida.data || hojeIso(), [k]: v } }); estado(); if (!inpData.value) inpData.value = D.cfg().partida.data; };
  const recP = h('p', { class: 'recado', 'aria-live': 'polite' });
  const estado = () => {
    const q = D.cfg().partida, falta = [q.semana === '' && 'a condução desta semana', q.anterior === '' && 'a condução da semana anterior', q.dez == null && 'os dias de 10 h', q.reduzidos == null && 'os repousos reduzidos'].filter(Boolean);
    recP.textContent = falta.length ? `Falta: ${falta.join(', ')}. Se for zero, ponha 0.` : `Pronto. As páginas a partir de ${dataCurta(q.data)} somam a isto.`;
    recP.className = 'recado' + (falta.length ? ' ambar' : '');
  };
  const idD = 'c' + ++seq;
  const inpData = h('input', { id: idD, type: 'date', class: 'txt', value: p.data, onchange: () => { if (R.dataValida(inpData.value)) mudarP('data', inpData.value); } });
  const dc = diasSemCopia(), porEnviar = F.todas().filter(f => !segura(f));
  const arq = h('input', { type: 'file', accept: '.txt,.json,text/plain,application/json', hidden: true, onchange: async () => {
    const f = arq.files[0]; arq.value = '';
    if (!f) return;
    try { const r = D.repor(await f.text()); desenhar(); avisar(`${r.repostos} ${r.repostos === 1 ? 'dia reposto' : 'dias repostos'}, ${r.mantidos} já estavam iguais ou mais novos aqui.${r.cartao ? '' : ' Traga também o cartão: sem ele, a conta da noite fica incompleta.'}`, r.cartao ? null : () => {}, 'Entendi', !r.cartao); }
    catch (e) { avisar(e.message); }
  } });
  const nuvem = N.ligado();
  $('#tela').replaceChildren(folhaDrive(),
    folha(nuvem ? 'Cópia à parte, num arquivo' : 'Cópia de segurança', h('div', { class: 'pilha' },
      nuvem ? null : h('p', { class: 'recado' + (dc > 7 ? ' ambar' : '') }, !D.todos().length ? 'Ainda não há nada para copiar.' : dc === Infinity ? 'Você ainda não fez nenhuma cópia.' : dc <= 0 ? 'Última cópia: hoje.' : `Última cópia: ${dc === 1 ? 'ontem' : `há ${dc} dias`}.`),
      h('p', { class: 'dica' }, nuvem ? 'Já não é precisa: o Drive tem tudo. Serve para levar o diário para outro lugar.' : 'Sem o Google Drive ligado, os lançamentos ficam só neste celular. Toque no botão, escolha onde guardar e confirme em Salvar.'),
      h('button', { type: 'button', class: 'botao largo', onclick: guardarCopia }, 'Guardar cópia'),
      F.todas().length && !nuvem ? h('p', { class: 'recado' + (porEnviar.length ? ' ambar' : '') }, porEnviar.length ? `${porEnviar.length === 1 ? '1 foto de CMR está' : `${porEnviar.length} fotos de CMR estão`} só neste celular. As fotos não vão na cópia: envie-as à parte.` : 'As fotos dos CMR já foram todas enviadas.') : null,
      porEnviar.length && !nuvem ? h('button', { type: 'button', class: 'botao largo', onclick: () => enviarFotos(porEnviar) }, porEnviar.length > 10 ? 'Enviar 10 fotos' : `Enviar ${porEnviar.length === 1 ? 'a foto' : `as ${porEnviar.length} fotos`}`) : null,
      h('button', { type: 'button', class: 'botao largo', onclick: () => arq.click() }, 'Repor de uma cópia'), arq)),
    folha('Cartão do tacógrafo', h('div', { class: 'pilha' },
      h('p', { class: 'recado' }, D.cartao() ? `Último cartão lido: dados até ${horaDe(D.cartao().ate)}.` : 'Ainda não trouxe nenhum arquivo do cartão.'),
      h('p', { class: 'dica' }, 'Escolha o arquivo do seu cartão de condutor: termina em .ddd, ou é o .zip que o TachoMobile exporta. Horas, condução, martelos, Kms, matrícula e repousos entram sozinhos. O que você escreveu à mão não muda. O arquivo fica no celular: só o que ele preenche nas páginas vai para o seu Drive.'),
      botaoCartao('botao cheio largo'))),
    folha('Ponto de partida', h('div', { class: 'pilha' },
      h('p', { class: 'dica' }, 'Preencha uma vez, com o que o tacógrafo mostra antes do primeiro dia lançado aqui. Se trouxer um arquivo recente do cartão, ele preenche isto.'),
      h('div', { class: 'campo' }, h('label', { htmlFor: idD }, 'Primeiro dia lançado neste app'), inpData),
      h('p', {}, 'Condução já feita antes desse dia:'),
      h('div', { class: 'par' }, campoHora('Nesta semana', p.semana, v => mudarP('semana', v), { tipo: 'duracao' }), campoHora('Semana anterior', p.anterior, v => mudarP('anterior', v), { tipo: 'duracao' })),
      escolha('Dias de 10 h já usados nesta semana', [[0, '0'], [1, '1'], [2, '2']], p.dez, v => mudarP('dez', v)),
      escolha('Repousos reduzidos desde o último semanal', [[0, '0'], [1, '1'], [2, '2'], [3, '3']], p.reduzidos, v => mudarP('reduzidos', v)), recP)),
    folha('Alarme', h('div', { class: 'pilha' },
      escolha(`Tocar ${R.ANTES_DE_PARAR} minutos antes de parar, e quando puder voltar`, [[false, 'Desligado'], [true, 'Ligado']], !!alarmePedido(), v => {
        if (v) localStorage.setItem(ALARME, '{}'); // o toque que o ligou chega a acertarAlarme e pede logo a hora
        else { pedirAlarme({ parar: 0, voltar: 0 }); localStorage.removeItem(ALARME); }
      }),
      h('p', { class: 'dica' }, 'Precisa do aplicativo “Alarme do Diário” instalado neste celular. Na primeira vez ele pergunta se pode ligar-se ao Diário: toque em “Ligar”. Depois, a cada toque que muda a hora, abre por um instante e diz “Alarme armado”. Se não disser, não conte com ele: ponha o despertador. O alarme segue as pausas que você marca aqui.'))),
    folha('Aparência e nome', h('div', { class: 'pilha' },
      campoTexto('Seu nome, para sair no PDF', cfg.nome, v => D.gravarCfg({ nome: v })),
      escolha('Tela', [['auto', 'Igual ao celular'], ['claro', 'Clara'], ['escuro', 'Escura']], cfg.tema, v => { D.gravarCfg({ tema: v }); aplicarTema(); }))),
    folha('Sobre', h('div', { class: 'pilha' },
      instalar && h('button', { type: 'button', class: 'botao cheio largo', onclick: async () => { instalar.prompt(); await instalar.userChoice; instalar = null; desenhar(); } }, 'Instalar no celular'),
      h('p', { class: 'dica' }, 'Caderno pessoal de apoio. Na fiscalização vale o tacógrafo. As horas são sempre as de Portugal, em qualquer país, como no Tachogram.'))));
  estado();
}

// ---------- navegação ----------
const ABAS = [['dia', 'Dia', 'hoje'], ['semana', 'Semana', 'semana'], ['procurar', 'Procurar', 'procurar'], ['ajustes', 'Ajustes', 'ajustes']];
let relogio = null;
const ir = r => { location.hash = '#/' + r; };
/** Com uma jornada aberta, abre a página dela, mesmo que já seja outro dia. */
function paginaInicial() {
  const c = R.emCurso(D.todos(), R.agoraAbs()), hoje = hojeIso();
  return c ? R.idDe(c) : D.ler(hoje + '_2') ? hoje + '_2' : hoje;
}
/** Sai do campo da hora, se está num: guarda o que ia a meio. */
function largarHora() { const c = document.activeElement; if (c?.matches('#tela input.hora')) c.blur(); }
function desenhar(eventoDeRota) {
  largarHora(); esconder(false, true);
  const [, aba = '', arg] = location.hash.split('/');
  relogio = null; aberto = null; porRefazer = false;
  enderecos.splice(0).forEach(u => URL.revokeObjectURL(u));
  document.body.classList.remove('digitando');
  if (aba === 'semana') telaSemana(R.dataValida(arg) ? R.segundaDe(arg) : R.segundaDe(hojeIso()));
  else if (aba === 'procurar') telaProcurar();
  else if (aba === 'ajustes') telaAjustes();
  else telaDia(R.idValido(arg) ? arg : paginaInicial());
  const atual = ABAS.some(a => a[0] === aba) ? aba : 'dia';
  $('#abas').replaceChildren(...ABAS.map(([r, n, i]) => h('a', { href: '#/' + r, 'aria-current': r === atual ? 'page' : null }, icone(i), n)));
  if (eventoDeRota) scrollTo(0, 0);
}
function aplicarTema() {
  const t = D.cfg().tema;
  document.documentElement.dataset.tema = t === 'auto' ? (matchMedia('(prefers-color-scheme: dark)').matches ? 'escuro' : 'claro') : t;
}

D.carregar();
document.addEventListener('visibilitychange', () => { if (document.hidden) largarHora(); }); // antes do envio: o sistema pode fechar o app sem ele sair do campo
N.iniciar({ aoAvisar: mostrarNuvem, reler, pdf: d => pdfDia(comSemanal(d), R.saldos(D.todos(), D.cfg().partida, d.data), D.cfg().nome) });
aplicarTema();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', aplicarTema);
addEventListener('hashchange', () => desenhar(true));
addEventListener('beforeinstallprompt', e => { e.preventDefault(); instalar = e; if (location.hash.startsWith('#/ajustes')) refazerTela(); });
// Com o teclado aberto, as abas saem da frente. Só voltam depois do toque acabar:
// se voltassem logo, apareceriam debaixo do dedo e o toque perdia-se.
let voltaAbas;
addEventListener('focusin', e => { if (celular && e.target.matches('input.txt, textarea')) { clearTimeout(voltaAbas); document.body.classList.add('digitando'); } });
addEventListener('focusout', () => { clearTimeout(voltaAbas); voltaAbas = setTimeout(() => { document.body.classList.remove('digitando'); if (porRefazer && !escrevendo()) desenhar(); }, 350); });
let visto = hojeIso();
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { tocou = 0; return; } // ao voltar, vê logo o que mudou
  reler();
  if (visto !== hojeIso()) { visto = hojeIso(); refazerTela(); } else relogio?.();
});
// outra janela acabou de gravar
addEventListener('storage', e => { if (!e.key || (e.key.startsWith('diario-bordo:') && e.key !== 'diario-bordo:nuvem')) reler(); });
setInterval(() => { if (document.hidden) return; if (porRefazer && !escrevendo()) desenhar(); else relogio?.(); }, 30000);
for (const t of ['click', 'change']) document.addEventListener(t, () => setTimeout(acertarAlarme, 350));
desenhar();
F.abrir().then(ligarFotosAntigas).then(() => { if (F.todas().length) refazerTela(); }).catch(e => console.error('Sem fotos:', e));
if (diasSemCopia() > 7 && D.todos().length >= 3) avisar('Faz tempo que você não guarda uma cópia.', () => ir('ajustes'), 'Ver');
navigator.storage?.persist?.();

if ('serviceWorker' in navigator) {
  const tinha = !!navigator.serviceWorker.controller;
  navigator.serviceWorker.register('sw.js').then(reg => {
    const pronta = w => avisar('Há uma versão nova do app.', () => w.postMessage('atualizar'), 'Atualizar', true);
    if (reg.waiting && tinha) pronta(reg.waiting);
    reg.addEventListener('updatefound', () => { const w = reg.installing; w?.addEventListener('statechange', () => { if (w.state === 'installed' && tinha) pronta(w); }); });
  }).catch(e => console.error('Sem modo offline:', e));
  navigator.serviceWorker.addEventListener('controllerchange', () => { if (tinha) location.reload(); });
}
