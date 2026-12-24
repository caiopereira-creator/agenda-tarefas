/* Telas do app. As regras ficam em regras.js e os registros em dados.js. */
(() => {
  'use strict';
  const R = Regras;
  const $ = (seletor, onde) => (onde || document).querySelector(seletor);
  const $$ = (seletor, onde) => [...(onde || document).querySelectorAll(seletor)];

  const SEMANA = ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'];
  const CURTO = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
  const MESES = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const IMPORTANCIA = { alta: 'alta', media: 'média', baixa: 'baixa' };
  const SINAL = { alta: '🔴', media: '🟡', baixa: '🟢' };
  const CATEGORIA = { sirtec: 'Sirtec', pessoal: 'Pessoal' };
  const ITENS_POR_DIA = 3; // na semana do celular, dia fechado mostra só estes

  const grande = window.matchMedia('(min-width: 900px)'); // computador: Agora e Semana ficam na mesma tela
  let hoje = R.dataDe(Date.now());
  let tela = 'agora'; // agora | semana | tarefas | responsaveis
  let diaDaSemana = hoje; // um dia da semana que está à mostra
  let diaAberto = null; // na semana do celular, além de hoje
  let soReunioes = lembrar('so-reunioes') === 'sim';
  let recorrentes = false; // na tela Tarefas: pontuais ou recorrentes
  let categoria = lembrar('categoria') || 'tudo';
  let pessoaAberta = null;

  // Só preferências desta tela; tarefas e reuniões ficam em dados.js.
  function lembrar(chave, valor) {
    try {
      if (valor === undefined) return localStorage.getItem('tela-' + chave);
      localStorage.setItem('tela-' + chave, valor);
    } catch (e) { /* sem armazenamento: começa do padrão */ }
    return null;
  }

  // ---- montar elementos ----
  const semVazios = (filhos) => filhos.flat(3).filter((f) => f != null && f !== false && f !== '');
  function el(nome, atributos, ...filhos) {
    const no = document.createElement(nome);
    for (const [k, v] of Object.entries(atributos || {})) {
      if (v === false || v == null) continue;
      if (k.startsWith('on')) no.addEventListener(k.slice(2), v);
      else no.setAttribute(k, v === true ? '' : v);
    }
    no.append(...semVazios(filhos));
    return no;
  }
  function trocar(no, ...filhos) { // replaceChildren não existe em Android sem atualização
    while (no.firstChild) no.firstChild.remove();
    no.append(...semVazios(filhos));
  }
  function icone(nome) { // só recebe nomes fixos deste arquivo
    const molde = document.createElement('template');
    molde.innerHTML = `<svg class="i" aria-hidden="true"><use href="#i-${nome}"/></svg>`;
    return molde.content.firstElementChild;
  }

  // ---- textos de data ----
  const maiuscula = (s) => s[0].toUpperCase() + s.slice(1);
  function partes(data) {
    const [ano, m, d] = data.split('-').map(Number);
    return {
      dia: d === 1 ? '1º' : String(d), mes: MESES[m - 1], ano, curta: `${data.slice(8)}/${data.slice(5, 7)}`,
      semana: SEMANA[R.diaDaSemana(data)], semanaCurta: CURTO[R.diaDaSemana(data)],
    };
  }
  function relativa(data) { // "hoje", "amanhã", "sáb 26/12"
    const n = R.diferencaDias(data, hoje);
    if (n === 0) return 'hoje';
    if (n === 1) return 'amanhã';
    if (n === -1) return 'ontem';
    const p = partes(data);
    return `${p.semanaCurta} ${p.curta}`;
  }
  const comHora = (data, hora) => relativa(data) + (hora ? ` às ${hora}` : '');
  function juntar(lista) {
    return lista.length < 2 ? lista.join('') : `${lista.slice(0, -1).join(', ')} e ${lista[lista.length - 1]}`;
  }
  function repeticao(t) {
    if (t.frequencia === 'mensal') return `todo dia ${t.diaMes} do mês`;
    if (t.frequencia === 'diaria' || t.diasSemana.length === 7) return 'todo dia';
    const d = [...t.diasSemana].sort((a, b) => a - b);
    const seguidos = d.length > 2 && d[d.length - 1] - d[0] === d.length - 1;
    return seguidos ? `${CURTO[d[0]]} a ${CURTO[d[d.length - 1]]}` : juntar(d.map((x) => CURTO[x]));
  }
  function semanaDe(data) { // de segunda a domingo
    const segunda = R.somarDias(data, -((R.diaDaSemana(data) + 6) % 7));
    return [0, 1, 2, 3, 4, 5, 6].map((n) => R.somarDias(segunda, n));
  }
  function tituloDaSemana(semana) {
    const [a, b] = [partes(semana[0]), partes(semana[6])];
    const ano = [a.ano, b.ano].includes(partes(hoje).ano) ? '' : ` ${b.ano}`;
    if (a.mes !== b.mes) return `${a.dia} ${a.mes.slice(0, 3)} a ${b.dia} ${b.mes.slice(0, 3)}${ano}`;
    return ano ? `${a.dia} a ${b.dia} ${b.mes.slice(0, 3)}${ano}` : `${a.dia} a ${b.dia} de ${b.mes}`;
  }
  function emTexto(minutos) { // "18 minutos", "2 horas e 5 minutos"
    const nome = (n, um) => (n ? `${n} ${um}${n === 1 ? '' : 's'}` : '');
    return [nome(Math.floor(minutos / 60), 'hora'), nome(minutos % 60, 'minuto')].filter(Boolean).join(' e ');
  }
  function antes(hora, quanto) {
    const m = (R.minutos(hora) - quanto + 1440) % 1440;
    return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
  }

  // ---- mudar registros ----
  function dadosDe(t) {
    const d = Object.assign({}, t);
    delete d.id;
    delete d.em;
    return d;
  }
  const achar = (id) => Dados.listas().tarefas.concat(Dados.listas().reunioes).find((t) => t.id === id);
  const registroFeita = (t, data, feita) => ({ id: R.idFeita(t.id, data), dados: { k: 'feita', tarefa: t.id, dia: data, feita } });
  function marcar(t, data, feita) {
    if (t.k === 'reuniao' || t.tipo === 'recorrente') Dados.gravar([registroFeita(t, data, feita)]);
    else Dados.gravar([{ id: t.id, dados: Object.assign(dadosDe(t), { concluidaEm: feita ? Date.now() : null }) }]);
  }
  function novoId() {
    if (crypto.randomUUID) return crypto.randomUUID();
    return [...crypto.getRandomValues(new Uint8Array(16))].map((x) => x.toString(16).padStart(2, '0')).join('');
  }
  function nomeDe(t) {
    const p = t.responsavel && Dados.listas().pessoas.find((x) => x.id === t.responsavel);
    return p ? p.nome : '';
  }

  let apagarRecado;
  function recado(texto) {
    const r = $('#recado');
    r.textContent = texto;
    r.classList.add('aparece');
    clearTimeout(apagarRecado);
    apagarRecado = setTimeout(() => r.classList.remove('aparece'), 3500);
  }

  // ---- pedaços usados em várias telas ----
  const prazoVenceu = (t) => !!t.prazoData && (t.prazoData < hoje || (t.prazoData === hoje && !!t.prazoHora && t.prazoHora < R.horaDe(Date.now())));

  // A linha de baixo de uma tarefa ou reunião: "09:00, João, prazo hoje às 16:00". "com" diz o que entra nela.
  function detalhes(item, com) {
    const { t } = item;
    const lista = [];
    const por = (texto, classe) => lista.push([texto, classe]);
    if (item.reuniao) {
      por(com.hora ? `${t.hora} às ${t.fim}` : `até ${t.fim}`);
      const link = R.lerLink(t.link);
      if (t.local) por(t.local);
      else if (link) por(R.servicoDoLink(link));
    } else {
      if (com.quando) por(t.tipo === 'recorrente' ? repeticao(t) + (item.hora ? ` às ${item.hora}` : '') : comHora(item.dia, item.hora));
      if (com.hora && item.hora) por(item.hora);
      if (!com.quando && nomeDe(t)) por(nomeDe(t));
      if (com.categoria) por(CATEGORIA[t.categoria]);
      if (com.categoria && t.tipo === 'recorrente') por(repeticao(t));
      if (t.tipo === 'pontual' && !item.feita) {
        if (prazoVenceu(t)) por(`prazo venceu ${comHora(t.prazoData, t.prazoHora)}`, 'venceu');
        else if (t.cobrada) por('cobrar de novo', 'forte');
        else if (item.soPrazo) por('prazo', 'forte');
        else if (t.prazoData) por(`prazo ${comHora(t.prazoData, t.prazoHora)}`, 'forte');
        if (item.adiada) por(`adiada ${item.adiada} ${item.adiada === 1 ? 'vez' : 'vezes'}`);
      }
    }
    if (!lista.length) return null;
    return el('span', { class: 'marcas' }, lista.map(([texto, classe], n) => [n ? ', ' : null,
      el('span', { class: classe }, n ? texto : maiuscula(texto))]));
  }

  function caixinha(item) {
    const { t, feita } = item;
    if (t.tipo === 'recorrente' && item.dia > hoje) return el('span', { class: `caixinha ${t.importancia} futura` }, el('span'));
    return el('button', {
      class: `caixinha ${t.importancia}`, 'data-foco': `m|${t.id}|${item.dia}`, 'aria-pressed': String(feita),
      'aria-label': `Concluir ${t.titulo}, importância ${IMPORTANCIA[t.importancia]}`, onclick: () => marcar(t, item.dia, !feita),
    }, el('span', null, icone('visto')));
  }
  const botaoCobrei = (t) => el('button', { class: 'cobrei', 'data-foco': `b|${t.id}`, 'aria-label': `Cobrei ${t.titulo}`, onclick: () => abrirCobrar(t) }, 'Cobrei');
  const podeCobrar = (item) => item.t.tipo === 'pontual' && !item.feita;

  function entrar(t, data) {
    // Quem já está entrando não precisa do próximo aviso.
    const falta = R.instante(data, t.hora) - Date.now();
    if (falta > 0 && falta <= 30 * R.MINUTO) marcar(t, data, true);
  }
  function botaoEntrar(t, data, texto) {
    const link = R.lerLink(t.link);
    if (!link || R.instante(data, t.fim) + 30 * R.MINUTO < Date.now()) return null; // reunião costuma passar do horário
    return el('a', {
      class: 'entrar', href: link, target: '_blank', rel: 'noopener noreferrer', 'data-foco': `e|${t.id}|${data}`, 'aria-label': `Entrar em ${t.titulo}`,
      onclick: (ev) => { entrar(t, data); if (Dados.nativo) { ev.preventDefault(); Dados.abrirLink(link); } },
    }, icone('video'), el('span', null, texto || 'Entrar'));
  }
  async function copiarLink(t) {
    let deu = true;
    try { await Dados.copiar(R.lerLink(t.link)); } catch (e) { deu = false; }
    $('#ficha').close();
    recado(deu ? 'Link copiado' : 'O navegador não deixou copiar o link');
  }
  const acabou = (item) => item.reuniao && R.instante(item.dia, item.t.fim) < Date.now();

  const marca = (item) => (item.reuniao ? el('span', { class: 'marca-reuniao' }) : caixinha(item));
  const titulo = (item, etiqueta) => el('button', { class: 'corpo', 'data-foco': `c|${item.t.id}|${item.dia}`, onclick: () => abrirFicha(item.t, item.dia) }, etiqueta);

  function linha(item, com) {
    const { t } = item;
    return el('li', { class: `linha${item.feita ? ' feita' : ''}${acabou(item) ? ' passou' : ''}` },
      com.coluna && item.hora ? el('span', { class: 'hora' }, item.hora) : null, marca(item),
      titulo(item, [el('span', { class: 'titulo' }, t.titulo), detalhes(item, com)]),
      item.reuniao ? botaoEntrar(t, item.dia) : podeCobrar(item) ? botaoCobrei(t) : null);
  }
  const listaDe = (itens, com) => el('ul', { class: 'lista' }, itens.map((i) => linha(i, com)));
  const vazio = (titulo, texto) => el('div', { class: 'vazio' }, el('strong', null, titulo), el('span', null, texto));

  const secao = (nome, itens, com) => (itens.length ? el('section', { class: 'grupo' }, el('h2', null, nome), listaDe(itens, com)) : null);

  const botaoAjustes = () => el('button', { class: 'so-icone so-celular', 'aria-label': 'Ajustes', 'data-foco': 'ajustes', onclick: abrirAjustes }, icone('ajustes'));
  function alternar(nome, opcoes, atual, escolher) {
    return el('div', { class: 'alternar', role: 'group', 'aria-label': nome }, opcoes.map(([valor, texto]) => el('button', {
      'aria-pressed': String(valor === atual), 'data-foco': `a|${nome}|${valor}`, onclick: () => { escolher(valor); desenhar(); },
    }, texto)));
  }

  // ---- agora ----
  function destaque(item, hora) {
    if (!item) return semDestaque();
    const { t } = item;
    const falta = R.minutos(item.hora) - R.minutos(hora);
    const quando = falta < 0 ? `Acontecendo agora, até ${t.fim}` : falta === 0 ? (item.reuniao ? 'Começa agora' : 'É agora') : `${item.reuniao ? 'Começa em' : 'Em'} ${emTexto(falta)}`;
    const entrarJa = item.reuniao && botaoEntrar(t, item.dia, 'Entrar na reunião');
    return el('section', { class: `destaque ${item.reuniao ? 'reuniao' : t.importancia}`, 'aria-label': 'Agora' },
      el('div', { class: 'texto' }, el('p', { class: 'quando' }, quando), titulo(item, el('h2', null, t.titulo)), detalhes(item, { hora: true })),
      item.reuniao
        ? entrarJa && el('div', { class: 'botoes' }, entrarJa, el('button', { class: 'copiar', 'data-foco': 'copiar', 'aria-label': 'Copiar o link', onclick: () => copiarLink(t) }, grande.matches ? 'Copiar o link' : icone('copiar')))
        : el('div', { class: 'botoes' }, el('button', { class: 'principal', 'data-foco': 'concluir', onclick: () => marcar(t, item.dia, true) }, 'Concluir'),
          podeCobrar(item) ? el('button', { 'data-foco': 'cobrei', onclick: () => abrirCobrar(t) }, 'Cobrei') : null));
  }
  function semDestaque() { // nada mais com horário hoje: mostra o próximo compromisso
    let proximo = null;
    for (let n = 1; n <= 30 && !proximo; n++) proximo = R.agendaDoDia(Dados.listas(), R.somarDias(hoje, n), hoje).find((i) => i.hora);
    return el('section', { class: 'destaque livre', 'aria-label': 'Agora' }, el('div', { class: 'texto' },
      el('p', { class: 'quando' }, proximo ? `Próximo: ${comHora(proximo.dia, proximo.hora)}` : 'Nada mais com horário hoje'),
      proximo ? [titulo(proximo, el('h2', null, proximo.t.titulo)), detalhes(proximo, {})] : null));
  }

  function cartaoDeCobranca(item) {
    const { t } = item;
    const venceu = prazoVenceu(t);
    const quando = venceu ? `Prazo venceu ${comHora(t.prazoData, t.prazoHora)}`
      : t.prazoData === hoje && !t.cobrada ? `Prazo ${t.prazoHora || 'hoje'}` : item.hora || (t.prazoData && !t.cobrada ? `Prazo ${relativa(t.prazoData)}` : 'Sem horário');
    return el('article', { class: `cobranca ${t.importancia}` },
      el('div', { class: `quando${venceu ? ' venceu' : ''}` }, caixinha(item), el('span', null, quando)),
      titulo(item, [el('h3', null, t.titulo), nomeDe(t) ? el('span', { class: 'marcas' }, nomeDe(t)) : null]),
      botaoCobrei(t));
  }

  function telaAgora() {
    const hora = R.horaDe(Date.now());
    const d = R.separarDia(R.agendaDoDia(Dados.listas(), hoje, hoje), hora, hoje);
    const cobrar = d.cobrar.length ? el('section', { class: 'cobrar' }, el('h2', null, 'Cobrar hoje'),
      grande.matches ? listaDe(d.cobrar, { hora: true }) : el('div', { class: 'cobrancas' }, d.cobrar.map(cartaoDeCobranca))) : null;
    if (grande.matches) return el('div', { class: 'rolagem', 'data-chave': 'agora' }, el('div', { class: 'par' }, destaque(d.foco, hora), cobrar), quadroDaSemana());
    const com = { coluna: true };
    return el('div', { class: 'rolagem paginas', 'data-chave': 'agora' }, faltaLiberar(), destaque(d.foco, hora), cobrar,
      secao('Passou do horário', d.passou, com), secao('Depois', d.depois, com), secao('Sem horário', d.semHora, com), secao('Feitas hoje', d.feitas, com));
  }

  // ---- semana ----
  const doFiltro = (itens) => (soReunioes ? itens.filter((i) => i.reuniao) : itens);
  const itensDo = (data) => doFiltro(R.agendaDoDia(Dados.listas(), data, hoje));
  function mudarSemana(data) { diaDaSemana = data; diaAberto = null; desenhar(); }
  function cabecaDaSemana(nivel) {
    const semana = semanaDe(diaDaSemana);
    const seta = (n, nome, qual) => el('button', { class: 'so-icone', 'aria-label': nome, 'data-foco': `s|${n}`, onclick: () => mudarSemana(R.somarDias(diaDaSemana, n * 7)) }, icone(qual));
    return [
      el('div', { class: 'barra' }, el(nivel, { class: 'nome' }, tituloDaSemana(semana)), seta(-1, 'Semana anterior', 'antes'), seta(1, 'Próxima semana', 'depois')),
      el('div', { class: 'filtros' }, alternar('Mostrar', [[false, 'Tudo'], [true, 'Só reuniões']], soReunioes, (v) => { soReunioes = v; lembrar('so-reunioes', v ? 'sim' : 'nao'); }),
        semana.includes(hoje) ? null : el('button', { class: 'hoje', 'data-foco': 'hoje', onclick: () => mudarSemana(hoje) }, 'Hoje')),
    ];
  }
  const numero = (data, p) => el('span', { class: 'numero' }, el('strong', null, String(Number(data.slice(8)))), data === hoje ? 'hoje' : p.semanaCurta);
  const nadaNoDia = () => el('p', { class: 'nada' }, soReunioes ? 'Nenhuma reunião' : 'Nada marcado');

  function semanaNoCelular() {
    const semana = semanaDe(diaDaSemana);
    return el('div', { class: 'rolagem dias-da-semana', 'data-chave': `semana|${semana[0]}` }, semana.map((data) => {
      const p = partes(data);
      const itens = itensDo(data);
      const nome = `${p.semana}, ${p.dia} de ${p.mes}`;
      if (data === hoje || data === diaAberto || soReunioes) {
        return el('section', { class: `dia aberto${data === hoje ? ' e-hoje' : ''}`, 'aria-label': nome }, numero(data, p),
          itens.length ? el('ul', { class: 'itens' }, itens.map((i) => el('li', { class: i.feita ? 'feita' : acabou(i) ? 'passou' : null }, marca(i),
            titulo(i, [el('span', { class: 'titulo' }, i.hora ? el('b', null, i.reuniao && soReunioes ? `${i.t.hora} às ${i.t.fim} ` : `${i.hora} `) : null, i.t.titulo)]), i.reuniao ? botaoEntrar(i.t, data) : null))) : nadaNoDia());
      }
      const pendentes = itens.filter((i) => !i.feita);
      const mostra = pendentes.length > ITENS_POR_DIA + 1 ? pendentes.slice(0, ITENS_POR_DIA) : pendentes;
      return el('button', { class: `dia${data < hoje ? ' passou' : ''}`, 'data-foco': `d|${data}`, 'aria-label': `Abrir ${nome}`, onclick: () => { diaAberto = data; desenhar(); } }, numero(data, p),
        el('span', { class: 'itens' }, mostra.length ? null : nadaNoDia(), mostra.map((i) => el('span', { class: 'resumido' }, el('i', { class: i.reuniao ? 'reuniao' : i.t.importancia }), i.hora ? el('b', null, i.hora) : null, el('span', null, i.t.titulo))),
          pendentes.length > mostra.length ? el('span', { class: 'resumido' }, `e mais ${pendentes.length - mostra.length}`) : null));
    }));
  }

  function quadroDaSemana() {
    const semana = semanaDe(diaDaSemana);
    return el('section', { class: 'semana' }, el('div', { class: 'cabeca' }, cabecaDaSemana('h2')),
      el('div', { class: 'quadro', style: `grid-template-columns:${semana.map((d) => `minmax(0,${d === hoje ? 1.35 : R.diaDaSemana(d) % 6 ? 1 : 0.72}fr)`).join(' ')}` }, semana.map((data) => {
        const p = partes(data);
        const itens = itensDo(data);
        return el('article', { class: `coluna${data === hoje ? ' e-hoje' : ''}` }, el('h3', null, el('strong', null, String(Number(data.slice(8)))), data === hoje ? 'hoje' : R.diaDaSemana(data) % 6 ? p.semana.replace('-feira', '') : p.semanaCurta),
          itens.length ? itens.map((i) => el('div', { class: `item${i.feita ? ' feita' : ''}${acabou(i) || (data < hoje && !i.feita) ? ' passou' : ''}` }, marca(i),
            titulo(i, [el('b', null, i.reuniao ? `${i.t.hora} às ${i.t.fim}` : i.hora || 'Sem horário'), el('span', { class: 'titulo' }, i.t.titulo), nomeDe(i.t) ? el('span', { class: 'marcas' }, nomeDe(i.t)) : null]),
            i.reuniao && (data === hoje || soReunioes) ? botaoEntrar(i.t, data) : null)) : nadaNoDia());
      })));
  }

  // ---- tarefas, recorrentes e responsáveis ----
  const daCategoria = (x) => categoria === 'tudo' || (x.t || x).categoria === categoria;
  function escolherCategoria() {
    const campo = el('select', { 'aria-label': 'Categoria', 'data-foco': 'categoria', onchange: (ev) => { categoria = ev.target.value; lembrar('categoria', categoria); desenhar(); } },
      [['tudo', 'Sirtec e pessoal'], ['sirtec', 'Sirtec'], ['pessoal', 'Pessoal']].map(([valor, texto]) => el('option', { value: valor }, texto)));
    campo.value = categoria;
    return campo;
  }
  const itemDe = (t, data) => ({ t, dia: data, hora: t.hora || null, feita: false, soPrazo: false, adiada: R.situacao(t, hoje).adiada });
  const porData = (a, b) => (a.dia + (a.hora || '99') < b.dia + (b.hora || '99') ? -1 : 1);
  function nomeDoDia(data) {
    const p = partes(data);
    const n = R.diferencaDias(data, hoje);
    const nome = n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : maiuscula(p.semana);
    return `${nome}, ${p.dia} de ${p.mes}${p.ano === partes(hoje).ano ? '' : ` de ${p.ano}`}`;
  }

  function telaTarefas() {
    if (recorrentes) return telaRecorrentes();
    const listas = Dados.listas();
    const deHoje = R.tarefasDoDia(listas, hoje, hoje).filter((i) => i.t.tipo === 'pontual').filter(daCategoria);
    const com = { hora: true, categoria: true };
    const depois = listas.tarefas.filter((t) => t.tipo === 'pontual' && !t.concluidaEm && t.data > hoje).filter(daCategoria).map((t) => itemDe(t, t.data)).sort(porData);
    const dias = [...new Set(depois.map((i) => i.dia))];
    const pendentes = deHoje.filter((i) => !i.feita);
    return el('div', { class: 'rolagem paginas', 'data-chave': 'tarefas' },
      pendentes.length ? secao('Hoje', pendentes, com) : vazio(deHoje.length ? 'Tudo feito por hoje' : 'Nenhuma tarefa para hoje', 'Toque em + para anotar.'),
      dias.map((d) => secao(nomeDoDia(d), depois.filter((i) => i.dia === d), com)),
      secao('Feitas hoje', deHoje.filter((i) => i.feita), com));
  }

  function telaRecorrentes() {
    const { tarefas, feitas } = Dados.listas();
    const lista = tarefas.filter(R.repete).filter(daCategoria).sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99') || a.titulo.localeCompare(b.titulo));
    if (!lista.length) return vazio('Nenhuma tarefa recorrente', 'Numa tarefa, escolha Repete.');
    return el('div', { class: 'rolagem paginas', 'data-chave': 'recorrentes' }, el('ul', { class: 'lista' }, lista.map((t) => {
      const textos = [t.hora ? `${repeticao(t)} às ${t.hora}` : repeticao(t), nomeDe(t), CATEGORIA[t.categoria]].filter(Boolean);
      return el('li', { class: 'linha recorrente' }, el('span', { class: `bolinha ${t.importancia}` }),
        el('button', { class: 'corpo', 'data-foco': `r|${t.id}`, onclick: () => abrirFicha(t) },
          el('span', { class: 'titulo' }, t.titulo), el('span', { class: 'marcas' }, maiuscula(textos.join(', ')))),
        el('ul', { class: 'historico', 'aria-label': 'Últimas vezes' }, R.ultimasOcorrencias(t, feitas, hoje, 7).map((o) => {
          const curta = partes(o.dia).curta;
          const estado = o.feita ? 'feita' : o.dia === hoje ? 'falta fazer hoje' : 'não feita';
          return el('li', { class: o.feita ? 'sim' : o.dia === hoje ? 'falta' : 'nao', title: `${curta}: ${estado}`, 'aria-label': `${curta}: ${estado}` },
            el('b', null, o.feita ? icone('visto') : o.dia === hoje ? null : icone('fechar')), t.frequencia === 'mensal' ? curta : String(Number(o.dia.slice(8))));
        })));
    })));
  }

  function telaResponsaveis() {
    const listas = Dados.listas();
    const por = R.abertasPorPessoa(listas);
    const quantas = (n) => `${n} ${n === 1 ? 'tarefa' : 'tarefas'}`;
    const cartao = (id, nome, pessoa) => {
      const aberta = pessoaAberta === id;
      const itens = por[id].map((t) => itemDe(t, t.tipo === 'pontual' ? R.situacao(t, hoje).data : hoje)).sort(porData);
      return el('li', { class: `pessoa${pessoa ? '' : ' ninguem'}` },
        el('button', { class: 'cabeca', 'aria-expanded': String(aberta), 'data-foco': `p|${id}`, onclick: () => { pessoaAberta = aberta ? null : id; desenhar(); } },
          el('span', { class: 'titulo' }, nome), el('span', { class: 'quantas' }, quantas(itens.length)), icone('abre')),
        aberta ? el('div', { class: 'aberta' },
          itens.length ? el('ul', { class: 'lista' }, itens.map((i) => el('li', { class: 'linha' }, el('span', { class: `bolinha ${i.t.importancia}` }),
            el('button', { class: 'corpo', 'data-foco': `c|${i.t.id}`, onclick: () => abrirFicha(i.t, i.t.tipo === 'pontual' ? i.dia : null) },
              el('span', { class: 'titulo' }, i.t.titulo), detalhes(i, { quando: true })),
            podeCobrar(i) ? botaoCobrei(i.t) : null))) : el('p', { class: 'nada' }, 'Nenhuma tarefa em aberto.'),
          pessoa ? el('button', { class: 'editar', 'data-foco': `x|${id}`, onclick: () => abrirPessoa(pessoa) }, 'Editar nome ou excluir') : null) : null);
    };
    const semDono = por[''].length;
    if (!listas.pessoas.length && !semDono) return vazio('Nenhum responsável cadastrado', 'Cadastre as pessoas para escolher o nome delas nas tarefas.');
    return el('div', { class: 'rolagem paginas', 'data-chave': 'responsaveis' }, el('ul', { class: 'pessoas' },
      listas.pessoas.map((p) => cartao(p.id, p.nome, p)), semDono ? cartao('', 'Sem responsável', null) : null));
  }

  // ---- APK: o que falta liberar para o alarme funcionar ----
  function faltaLiberar() {
    if (!Dados.nativo) return null;
    const p = Dados.permissoes;
    const itens = [
      [p.notificacoes === false, 'notificacoes', 'Notificações, para os avisos aparecerem'],
      [p.telaCheia === false, 'telaCheia', 'Tela cheia, para a tarefa aparecer com o celular bloqueado'],
      [p.bateria === false, 'bateria', 'Uso da bateria sem restrição, para o alarme não atrasar'],
    ].filter(([falta]) => falta);
    if (!itens.length) return null;
    return el('section', { class: 'liberar' }, el('strong', null, 'Falta liberar no celular'),
      el('ul', null, itens.map(([, qual, texto]) => el('li', null, el('span', null, texto), el('button', { onclick: () => Dados.liberar(qual) }, 'Liberar')))));
  }

  function textoSincronia() {
    const hora = Dados.ultimaSync ? R.horaDe(Dados.ultimaSync) : null;
    if (Dados.situacao === 'sincronizando') return 'Sincronizando';
    if (Dados.situacao === 'sem_internet') return Dados.faltaEnviar ? 'Sem internet. Salvo só neste aparelho.' : 'Sem internet';
    if (Dados.situacao === 'erro') return 'Não consegui sincronizar. Vou tentar de novo.';
    return hora ? `Sincronizado ${comHora(R.dataDe(Dados.ultimaSync), hora)}` : 'Ainda não sincronizou.';
  }

  // ---- desenhar ----
  let desenhado = null; // o que está na tela: sem mudança, não refaz (a sincronização passa por aqui a cada minuto)
  let doComeco = false; // vai para o alto da tela em vez de manter a rolagem
  function desenhar() {
    hoje = R.dataDe(Date.now());
    $('#entrada').hidden = Dados.dentro;
    $('#app').hidden = !Dados.dentro;
    if (!Dados.dentro) { desenhado = null; mostrarEntrada(); return; }
    entradaPronta = false;

    const problema = Dados.situacao === 'sem_internet' || Dados.situacao === 'erro';
    $('#sincronia').hidden = !problema;
    $('#sincronia').textContent = problema ? textoSincronia() : '';
    if ($('#ajustes').open) desenharAjustes();

    if (grande.matches && tela === 'semana') tela = 'agora'; // no computador a semana fica embaixo de Agora
    const { tarefas, reunioes, pessoas, feitas } = Dados.listas();
    const novo = JSON.stringify([tela, semanaDe(diaDaSemana)[0], diaAberto, soReunioes, recorrentes, categoria, pessoaAberta, grande.matches, Dados.permissoes, R.horaDe(Date.now()), hoje, tarefas, reunioes, pessoas, [...feitas]]);
    if (novo === desenhado && !doComeco) return;
    desenhado = novo;

    const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.foco : null;
    const alturas = {};
    $$('[data-chave]').forEach((n) => { alturas[n.dataset.chave] = n.scrollTop; });

    const p = partes(hoje);
    const barra = (nome, ...resto) => el('div', { class: 'barra' }, el('h1', { class: 'nome' }, nome), resto);
    const TELAS = {
      agora: () => [grande.matches ? null : el('div', { class: 'barra' }, el('h1', { class: 'nome data' }, `${maiuscula(p.semana.replace('-feira', ''))}, ${p.dia} de ${p.mes}`), botaoAjustes()), telaAgora()],
      semana: () => [cabecaDaSemana('h1'), semanaNoCelular()],
      tarefas: () => [[barra('Tarefas', escolherCategoria()), alternar('Tipo', [[false, 'Pontuais'], [true, 'Recorrentes']], recorrentes, (v) => { recorrentes = v; })], telaTarefas()],
      responsaveis: () => [[barra('Responsáveis'), el('button', { class: 'cadastrar', 'data-foco': 'cadastrar', onclick: () => abrirPessoa(null) }, icone('mais'), 'Cadastrar responsável')], telaResponsaveis()],
    };
    const [topo, corpo] = TELAS[tela]();
    trocar($('#topo'), topo);
    $('#topo').hidden = !topo;
    trocar($('#corpo'), corpo);
    $('#app').dataset.tela = tela;

    $$('[data-chave]').forEach((n) => {
      const antes = doComeco ? null : alturas[n.dataset.chave];
      const deHoje = $('.dia.e-hoje', n);
      if (antes != null) n.scrollTop = antes;
      else if (tela === 'semana' && deHoje) n.scrollTop = deHoje.offsetTop - n.offsetTop - 8; // a semana abre em hoje
    });
    doComeco = false;
    if (foco) {
      const no = $$('[data-foco]').find((n) => n.dataset.foco === foco);
      if (no) no.focus({ preventScroll: true });
    }
    $$('.abas [data-tela]').forEach((b) => (b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  }

  // ---- ficha: tarefa ou reunião ----
  let editando = null; // registro aberto, ou null quando é novo
  let duracao = 30; // da reunião, em minutos: mudar o começo leva o fim junto
  let horaPosta = false; // o horário foi preenchido pelo app, não pela pessoa
  const marcado = (nome) => { const n = $(`#ficha [name=${nome}]:checked`); return n && n.value; };
  const marcarOpcao = (nome, valor) => { $(`#ficha [name=${nome}][value=${valor}]`).checked = true; };
  const ehReuniao = () => marcado('tipo') === 'reuniao';
  const mostrarSe = (seletor, sim) => { $(seletor).hidden = !sim; };

  function ajustarFicha() {
    const reuniao = ehReuniao();
    const frequencia = $('#f-frequencia').value;
    const link = reuniao && R.lerLink($('#f-link').value);
    $$('#ficha [data-so]').forEach((n) => { n.hidden = (n.dataset.so === 'reuniao') !== reuniao; });
    $$('#ficha [data-frequencia]').forEach((n) => { n.hidden = n.dataset.frequencia !== frequencia; });
    mostrarSe('#campo-local', reuniao && (!$('#f-link').value.trim() || $('#f-local').value));
    mostrarSe('#campo-prazo', !reuniao && frequencia === 'nao');
    mostrarSe('#campo-pessoa', !reuniao && $('#f-responsavel').value === 'novo');
    mostrarSe('#campo-data', marcado('quando') === 'outro');
    $('#ficha .horarios').classList.toggle('dois', reuniao);
    $('#f-quando-nome').textContent = frequencia === 'nao' ? 'Quando' : 'A partir de';
    $('#f-hora-nome').textContent = reuniao ? 'Começa' : 'Horário (opcional)';
    $('#f-titulo-nome').textContent = reuniao ? 'Nome' : 'Tarefa';
    $('#f-importancia').parentNode.className = `linha-opcao ${$('#f-importancia').value}`;
    $('#ficha-salvar').textContent = reuniao ? 'Salvar reunião' : 'Salvar tarefa';
    $('#ficha-excluir').textContent = reuniao ? 'Excluir reunião' : 'Excluir tarefa';
    $('#f-link-ajuda').textContent = link ? `${R.servicoDoLink(link)}. O botão Entrar abre direto.` : 'Sem link? Deixe vazio e escreva o local.';

    const hora = $('#f-hora').value || (!reuniao && frequencia === 'nao' ? $('#f-prazo-hora').value : '');
    const verbo = $('#f-importancia').value === 'alta' ? 'Toca como despertador' : 'Avisa';
    $('#ficha-avisos').textContent = !hora ? (reuniao ? '' : 'Sem horário, não tem alarme.')
      : `${verbo} às ${antes(hora, 15)} e às ${antes(hora, 5)}${link ? ', com o botão Entrar' : ''}.`;
  }
  function escolherDia(data) { // Hoje, Amanhã ou Outro dia
    $('#f-data').value = data;
    marcarOpcao('quando', data === hoje ? 'hoje' : data === R.somarDias(hoje, 1) ? 'amanha' : 'outro');
  }

  function preencherResponsaveis(id) {
    const { pessoas } = Dados.listas();
    trocar($('#f-responsavel'), el('option', { value: '' }, 'Sem responsável'),
      pessoas.map((p) => el('option', { value: p.id }, p.nome)), el('option', { value: 'novo' }, 'Cadastrar outro nome'));
    $('#f-responsavel').value = pessoas.some((p) => p.id === id) ? id : '';
    $('#f-pessoa').value = '';
  }

  function atalhos(t, data) {
    const fechar = (acao) => () => { $('#ficha').close(); acao(); };
    if (t.k === 'reuniao') {
      const link = R.lerLink(t.link);
      return link ? [botaoEntrar(t, data || hoje), el('button', { type: 'button', onclick: () => copiarLink(t) }, 'Copiar link')] : [];
    }
    const feita = t.tipo === 'pontual' ? !!t.concluidaEm : !!data && Dados.listas().feitas.has(R.idFeita(t.id, data));
    return [
      t.tipo === 'pontual' || (data && data <= hoje) ? el('button', { type: 'button', onclick: fechar(() => marcar(t, data, !feita)) }, feita ? 'Desmarcar' : 'Concluir') : null,
      t.tipo === 'pontual' && !feita ? el('button', { type: 'button', onclick: fechar(() => abrirCobrar(t)) }, 'Cobrei') : null,
    ];
  }

  function abrirFicha(t, data, tipoNovo) {
    editando = t || null;
    const novo = !t;
    const base = t || { k: tipoNovo || 'tarefa', importancia: 'media', categoria: tela === 'tarefas' && categoria !== 'tudo' ? categoria : lembrar('ultima-categoria') || 'sirtec' };
    $('#ficha-nome').textContent = novo ? '' : base.k === 'reuniao' ? 'Reunião' : 'Tarefa';
    $('#ficha-nome').hidden = novo;
    $('#campo-tipo').hidden = !novo;
    trocar($('#ficha-atalhos'), novo ? [] : atalhos(t, data));
    $('#ficha-atalhos').hidden = !$('#ficha-atalhos').firstChild;
    marcarOpcao('tipo', base.k);
    $('#f-titulo').value = base.titulo || '';
    $('#f-link').value = base.link || '';
    $('#f-local').value = base.local || '';
    preencherResponsaveis(base.responsavel);
    $('#f-importancia').value = base.importancia;
    $('#f-categoria').value = base.categoria;
    $('#f-frequencia').value = base.frequencia || 'nao';
    const diaNovo = tela === 'semana' && diaAberto > hoje ? diaAberto : hoje;
    escolherDia(novo ? diaNovo : t.k === 'tarefa' && t.tipo === 'pontual' ? R.situacao(t, hoje).data : t.data);
    $$('#ficha [name=dia]').forEach((c) => { c.checked = (base.diasSemana || [R.diaDaSemana($('#f-data').value)]).includes(Number(c.value)); });
    $('#f-dia-mes').value = base.diaMes || Number($('#f-data').value.slice(8));
    $('#f-hora').value = base.hora || '';
    $('#f-fim').value = base.fim || '';
    duracao = base.fim ? R.minutos(base.fim) - R.minutos(base.hora) : 30;
    horaPosta = false;
    $('#f-prazo-data').value = base.prazoData || '';
    $('#f-prazo-hora').value = base.prazoHora || '';
    $('#ficha-excluir').hidden = novo;
    $('#ficha-confirmar').hidden = true;
    $('#ficha-erro').textContent = '';
    $('#f-titulo-erro').textContent = '';
    if (novo) sugerirHorario();
    ajustarFicha();
    $('#ficha').showModal();
    crescerTitulo();
    $('#ficha .miolo').scrollTop = 0;
    if (novo) $('#f-titulo').focus();
  }

  function crescerTitulo() {
    const campo = $('#f-titulo');
    campo.style.height = 'auto';
    campo.style.height = `${campo.scrollHeight + 2}px`; // 2 da linha de baixo
  }

  function sugerirHorario() { // reunião precisa de horário; tarefa, não
    if (ehReuniao() && !$('#f-hora').value) {
      const agora = R.minutos(R.horaDe(Date.now()));
      const proxima = Math.min(Math.ceil((agora + 1) / 30) * 30, 23 * 60);
      $('#f-hora').value = $('#f-data').value === hoje ? antes('00:00', 1440 - proxima) : '08:00';
      horaPosta = true;
    } else if (!ehReuniao() && horaPosta) {
      $('#f-hora').value = '';
      horaPosta = false;
    }
    if (ehReuniao()) $('#f-fim').value = R.horaMais($('#f-hora').value, duracao);
  }

  function lerRepeticao(erro) {
    const frequencia = $('#f-frequencia').value;
    if (frequencia === 'nao') return { frequencia: null, diasSemana: null, diaMes: null };
    const diasSemana = $$('#ficha [name=dia]:checked').map((c) => Number(c.value));
    const diaMes = Number($('#f-dia-mes').value);
    if (frequencia === 'semanal' && !diasSemana.length) return erro('Escolha pelo menos um dia da semana.', '#ficha [name=dia]');
    if (frequencia === 'mensal' && !(Number.isInteger(diaMes) && diaMes >= 1 && diaMes <= 31)) return erro('O dia do mês vai de 1 a 31.', '#f-dia-mes');
    return { frequencia, diasSemana: frequencia === 'semanal' ? diasSemana : null, diaMes: frequencia === 'mensal' ? diaMes : null };
  }

  function lerReuniao(d, rep, data, erro) {
    const hora = $('#f-hora').value;
    const fim = $('#f-fim').value;
    if (!hora) return erro('Escolha o horário em que a reunião começa.', '#f-hora');
    if (!fim || fim <= hora) return erro('O fim precisa ser depois do começo.', '#f-fim');
    const link = R.lerLink($('#f-link').value);
    if (!link && $('#f-link').value.trim()) return erro('Não reconheci o link. Cole o endereço que começa com https://', '#f-link');
    return Object.assign(d, rep, { data, hora, fim, link, local: $('#f-local').value.trim() || null });
  }

  function lerTarefa(d, rep, data, erro) {
    d.hora = $('#f-hora').value || null;
    const era = editando && editando.tipo;
    d.tipo = rep.frequencia ? 'recorrente' : 'pontual';
    if (d.tipo === 'recorrente') {
      const mudou = era !== 'recorrente' || ['frequencia', 'diasSemana', 'diaMes'].some((c) => JSON.stringify(rep[c]) !== JSON.stringify(editando[c] || null));
      // Mudou a repetição: o histórico recomeça hoje, para não acusar falta em dia que não era dela.
      d.data = mudou && data < hoje ? hoje : data;
      ['prazoData', 'prazoHora', 'cobrada', 'adiada', 'concluidaEm'].forEach((c) => { delete d[c]; });
      return Object.assign(d, rep);
    }
    ['frequencia', 'diasSemana', 'diaMes'].forEach((c) => { delete d[c]; });
    const prazoHora = $('#f-prazo-hora').value || null;
    const prazoData = $('#f-prazo-data').value || (prazoHora ? data : null);
    if (prazoData && (prazoData < data || (prazoData === data && prazoHora && d.hora && prazoHora < d.hora))) {
      return erro('O prazo está antes da tarefa. Confira o dia e o horário.', '#f-prazo-data');
    }
    if (era !== 'pontual') Object.assign(d, { data, adiada: 0, concluidaEm: null });
    else if (!editando.concluidaEm) {
      // Mudou o dia na mão: recomeça a contar dali, guardando os adiamentos que já teve.
      const antiga = R.situacao(editando, hoje);
      if (data !== antiga.data) Object.assign(d, { data, adiada: antiga.adiada });
    }
    return Object.assign(d, { prazoData, prazoHora });
  }

  function salvarFicha(ev) {
    ev.preventDefault();
    const erro = (texto, campo) => { $('#ficha-erro').textContent = texto; $(campo).focus(); return null; };
    $('#ficha-erro').textContent = '';
    $('#f-titulo-erro').textContent = '';
    const reuniao = ehReuniao();
    const titulo = $('#f-titulo').value.trim().replace(/\s+/g, ' ');
    if (!titulo) {
      $('#f-titulo-erro').textContent = reuniao ? 'Escreva o nome da reunião.' : 'Escreva o que precisa ser feito.';
      $('#f-titulo').focus();
      return;
    }
    const data = $('#f-data').value;
    if (!data) { erro('Escolha o dia.', '#f-data'); return; }
    const rep = lerRepeticao(erro);
    if (!rep) return;
    const d = Object.assign(editando ? dadosDe(editando) : { k: reuniao ? 'reuniao' : 'tarefa', criadaEm: Date.now() },
      { titulo, importancia: $('#f-importancia').value, categoria: $('#f-categoria').value });
    if (!(reuniao ? lerReuniao : lerTarefa)(d, rep, data, erro)) return;

    const id = editando ? editando.id : novoId();
    const mudancas = [{ id, dados: d }];
    if (reuniao) {
      // Mudou o horário depois de entrar: os avisos do horário novo valem.
      const entrou = Dados.listas().feitas.has(R.idFeita(id, data)) || Dados.listas().feitas.has(R.idFeita(id, hoje));
      if (editando && entrou && (editando.hora !== d.hora || editando.data !== d.data)) {
        mudancas.push(registroFeita({ id }, data, false));
        if (hoje !== data) mudancas.push(registroFeita({ id }, hoje, false));
      }
    } else {
      const pessoa = lerResponsavel(erro);
      if (!pessoa) return;
      d.responsavel = pessoa.id;
      if (pessoa.nova) mudancas.push(pessoa.nova);
    }
    lembrar('ultima-categoria', d.categoria);
    $('#ficha').close();
    if (!editando && tela === 'semana' && d.data !== hoje) { diaDaSemana = d.data; diaAberto = d.data; }
    Dados.gravar(mudancas);
    recado(textoSalvo(id, reuniao ? 'Reunião salva' : 'Tarefa salva'));
  }

  function lerResponsavel(erro) {
    const valor = $('#f-responsavel').value;
    if (valor !== 'novo') return { id: valor || null };
    const nome = $('#f-pessoa').value.trim().replace(/\s+/g, ' ');
    if (!nome) return erro('Escreva o nome do responsável.', '#f-pessoa');
    const ja = mesmoNome(nome);
    if (ja) return { id: ja.id };
    const id = novoId();
    return { id, nova: { id, dados: { k: 'pessoa', nome } } };
  }

  function textoSalvo(id, texto) {
    const t = achar(id);
    const aviso = Dados.nativo && t && R.proximoAviso({ tarefas: t.k === 'tarefa' ? [t] : [], reunioes: t.k === 'reuniao' ? [t] : [], feitas: Dados.listas().feitas }, Date.now());
    return aviso ? `${texto}. ${t.importancia === 'alta' ? 'Toca' : 'Avisa'} ${comHora(R.dataDe(aviso.instante), R.horaDe(aviso.instante))}` : texto;
  }

  function excluir() {
    const t = editando;
    $('#ficha').close();
    Dados.gravar([{ id: t.id, dados: Object.assign(dadosDe(t), { excluida: true }) }]);
    recado(t.k === 'reuniao' ? 'Reunião excluída' : 'Tarefa excluída');
  }

  async function colarLink() {
    let texto;
    try {
      texto = await Dados.colar();
    } catch (e) {
      $('#ficha-erro').textContent = 'O navegador não deixou colar. Toque no campo e cole por lá.';
      return;
    }
    const link = R.lerLink(texto);
    $('#ficha-erro').textContent = link ? '' : 'Não achei um link no que foi copiado.';
    if (link) $('#f-link').value = link;
    ajustarFicha();
  }

  // ---- cobrei ----
  let cobrando = null;
  function abrirCobrar(t) {
    cobrando = t;
    const agora = R.horaDe(Date.now());
    const prazoValido = t.prazoData && (t.prazoData > hoje || (t.prazoData === hoje && (!t.prazoHora || t.prazoHora > agora)));
    $('#cobrar-tarefa').textContent = nomeDe(t) ? `${t.titulo}, com ${nomeDe(t)}` : t.titulo;
    $('#c-data').value = prazoValido ? t.prazoData : hoje;
    $('#c-data').min = hoje;
    $('#c-hora').value = prazoValido ? t.prazoHora || '' : '';
    $('#cobrar-erro').textContent = '';
    $('#cobrar').showModal();
    $(prazoValido ? '#form-cobrar .principal' : '#c-hora').focus();
  }
  function salvarCobrar(ev) {
    ev.preventDefault();
    const data = $('#c-data').value;
    const hora = $('#c-hora').value;
    const erro = (texto, campo) => { $('#cobrar-erro').textContent = texto; $(campo).focus(); };
    if (!data) return erro('Escolha o dia para cobrar de novo.', '#c-data');
    if (data < hoje) return erro('Esse dia já passou.', '#c-data');
    if (data === hoje && !hora) return erro('Para cobrar hoje de novo, escolha o horário.', '#c-hora');
    if (data === hoje && hora <= R.horaDe(Date.now())) return erro('Esse horário já passou.', '#c-hora');
    const t = achar(cobrando.id) || cobrando;
    $('#cobrar').close();
    Dados.gravar([{ id: t.id, dados: dadosDe(R.cobrar(t, hoje, data, hora)) }]);
    recado(`Cobrar de novo ${comHora(data, hora)}`);
  }

  // ---- cadastro de responsáveis ----
  let pessoaEditada = null;
  const mesmoNome = (nome) => Dados.listas().pessoas.find((p) => p.nome.toLowerCase() === nome.toLowerCase());
  function abrirPessoa(p) {
    pessoaEditada = p;
    $('#pessoa-titulo').textContent = p ? 'Editar responsável' : 'Cadastrar responsável';
    $('#p-nome').value = p ? p.nome : '';
    $('#pessoa-erro').textContent = '';
    $('#pessoa-excluir').hidden = !p;
    $('#pessoa-confirmar').hidden = true;
    $('#pessoa').showModal();
    $('#p-nome').focus();
  }
  function salvarPessoa(ev) {
    ev.preventDefault();
    const nome = $('#p-nome').value.trim().replace(/\s+/g, ' ');
    const ja = nome && mesmoNome(nome);
    if (!nome || (ja && (!pessoaEditada || ja.id !== pessoaEditada.id))) {
      $('#pessoa-erro').textContent = nome ? `${ja.nome} já está cadastrado.` : 'Escreva o nome.';
      $('#p-nome').focus();
      return;
    }
    const id = pessoaEditada ? pessoaEditada.id : novoId();
    $('#pessoa').close();
    Dados.gravar([{ id, dados: Object.assign(pessoaEditada ? dadosDe(pessoaEditada) : { k: 'pessoa' }, { nome }) }]);
    recado(pessoaEditada ? 'Nome salvo' : `${nome} cadastrado`);
  }
  function confirmarPessoa() {
    const n = R.abertasPorPessoa(Dados.listas())[pessoaEditada.id].length;
    $('#pessoa-confirmar-texto').textContent = `Excluir ${pessoaEditada.nome}?${n ? ` ${n === 1 ? 'A tarefa dessa pessoa fica' : `As ${n} tarefas dessa pessoa ficam`} sem responsável.` : ''}`;
    $('#pessoa-confirmar').hidden = false;
    $('#pessoa-excluir').hidden = true;
    $('#pessoa-excluir-nao').focus();
  }
  function excluirPessoa() {
    $('#pessoa').close();
    const dele = Dados.listas().tarefas.filter((t) => t.responsavel === pessoaEditada.id);
    Dados.gravar([{ id: pessoaEditada.id, dados: Object.assign(dadosDe(pessoaEditada), { excluida: true }) },
      ...dele.map((t) => ({ id: t.id, dados: Object.assign(dadosDe(t), { responsavel: null }) }))]);
    recado(`${pessoaEditada.nome} excluído`);
  }

  // ---- ajustes ----
  let saindo = false;
  function abrirAjustes() { saindo = false; desenharAjustes(); $('#ajustes').showModal(); }
  function desenharAjustes() {
    const corpo = $('#ajustes-corpo');
    if (corpo.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return; // está digitando
    const secoes = [];
    if (Dados.nativo) {
      const campo = el('input', { type: 'time', id: 'a-resumo', onchange: (ev) => {
        Dados.definirResumo(ev.target.value);
        recado(ev.target.value ? `Resumo da manhã às ${ev.target.value}` : 'Resumo da manhã desligado');
      } });
      campo.value = Dados.resumo;
      secoes.push(el('section', null, el('h3', null, 'Resumo da manhã'),
        el('p', { class: 'ajuda' }, 'Uma notificação com as reuniões e tarefas do dia. Deixe vazio para não receber.'),
        el('label', { class: 'campo' }, 'Horário', campo)));
    } else if ('Notification' in window && 'serviceWorker' in navigator) {
      const ligado = Notification.permission === 'granted' && lembrar('avisos') === 'sim';
      const barrado = Notification.permission === 'denied';
      secoes.push(el('section', null, el('h3', null, 'Avisos neste navegador'),
        el('p', { class: 'ajuda' }, barrado
          ? 'O navegador está bloqueando as notificações desta página. Libere no cadeado ao lado do endereço.'
          : 'Avisa 15 e 5 minutos antes enquanto esta página estiver aberta. Com ela fechada, quem avisa é o celular.'),
        barrado ? null : el('button', { onclick: () => ligarAvisos(!ligado) }, ligado ? 'Desligar avisos' : 'Ligar avisos')));
    }
    secoes.push(
      el('section', null, el('h3', null, 'Sincronização'),
        el('p', { class: 'ajuda' }, textoSincronia()), el('button', { onclick: () => Dados.sincronizar() }, 'Sincronizar agora')),
      el('section', null, el('h3', null, `Usuário ${Dados.usuario || ''}`),
        saindo ? el('p', { class: 'ajuda' }, Dados.faltaEnviar
          ? 'Há anotações que ainda não foram sincronizadas. Se sair agora, elas se perdem.'
          : 'As anotações saem deste aparelho e continuam guardadas no banco.') : null,
        el('div', { class: 'acoes' },
          el('button', { onclick: () => { if (saindo) { $('#ajustes').close(); Dados.sair(); } else { saindo = true; desenharAjustes(); } } }, saindo ? 'Sair mesmo assim' : 'Sair'),
          saindo ? el('button', { onclick: () => { saindo = false; desenharAjustes(); } }, 'Ficar') : null)),
      el('button', { class: 'principal', onclick: () => $('#ajustes').close() }, 'Fechar'));
    trocar(corpo, secoes);
  }

  // ---- entrada ----
  const ERROS = {
    usuario_invalido: 'Use um usuário com pelo menos 3 letras.',
    senha_invalida: 'Use uma senha com pelo menos 8 caracteres.',
    ja_existe: 'O acesso já foi criado. Entre com o usuário e a senha.',
    acesso_negado: 'Usuário ou senha não conferem.',
    muitas_tentativas: 'Muitas senhas erradas. Espere 15 minutos e tente de novo.',
    sem_internet: 'Sem internet. Conecte e tente de novo.',
    servidor: 'O banco não respondeu. Tente de novo em alguns minutos.',
  };
  let criando = false;
  let entradaPronta = false;
  function modoEntrada(criar) {
    criando = criar;
    $('#entrada-texto').textContent = criar
      ? 'Crie seu acesso. Ele vale no celular e no computador, e só pode ser criado uma vez.'
      : 'Entre com o mesmo usuário e senha no celular e no computador.';
    $('#entrada-enviar').textContent = criar ? 'Criar acesso' : 'Entrar';
    $('#entrada-senha').autocomplete = criar ? 'new-password' : 'current-password';
  }
  async function mostrarEntrada() {
    if (entradaPronta) return;
    entradaPronta = true;
    modoEntrada(false);
    if (Dados.usuario) $('#entrada-usuario').value = Dados.usuario;
    try {
      modoEntrada(!(await Dados.temConta()));
    } catch (e) {
      entradaPronta = false;
      $('#entrada-erro').textContent = ERROS[e.message] || ERROS.servidor;
    }
  }
  async function abrirAcesso(ev) {
    ev.preventDefault();
    const botao = $('#entrada-enviar');
    $('#entrada-erro').textContent = '';
    botao.disabled = true;
    try {
      if (!entradaPronta) { await mostrarEntrada(); if (!entradaPronta) return; }
      const usuario = $('#entrada-usuario').value.trim();
      const senha = $('#entrada-senha').value;
      if (usuario.length < 3) throw new Error('usuario_invalido');
      if (criando && senha.length < 8) throw new Error('senha_invalida');
      await (criando ? Dados.criarAcesso(usuario, senha) : Dados.entrar(usuario, senha));
      $('#entrada-senha').value = '';
      if (Dados.nativo && Dados.permissoes.notificacoes === false) Dados.liberar('notificacoes');
    } catch (e) {
      if (e.message === 'ja_existe') modoEntrada(false);
      $('#entrada-erro').textContent = ERROS[e.message] || ERROS.servidor;
    } finally {
      botao.disabled = false;
    }
  }

  // ---- avisos no navegador, com a página aberta ----
  let avisadoAte = Date.now();
  const sonecas = {};
  async function ligarAvisos(ligar) {
    if (ligar && (await Notification.requestPermission()) !== 'granted') { desenharAjustes(); return; }
    lembrar('avisos', ligar ? 'sim' : 'nao');
    avisadoAte = Date.now();
    desenharAjustes();
  }
  async function avisarNoNavegador() {
    if (Dados.nativo || !Dados.dentro || !('Notification' in window)) return;
    const agora = Date.now();
    const de = Math.max(avisadoAte, agora - 20 * R.MINUTO);
    avisadoAte = agora;
    if (Notification.permission !== 'granted' || lembrar('avisos') !== 'sim') return;
    const por = {};
    R.avisosEntre(Dados.listas(), de, agora).filter((a) => a.evento > agora - 10 * R.MINUTO).forEach((a) => { por[a.id] = a; });
    for (const [id, s] of Object.entries(sonecas)) {
      if (s.quando > agora) delete por[id];
      else { delete sonecas[id]; if (pendente(id, s.aviso.dia)) por[id] = s.aviso; }
    }
    const registro = await navigator.serviceWorker.getRegistration();
    if (!registro) return;
    for (const a of Object.values(por)) {
      const t = achar(a.id);
      const link = R.lerLink(t.link);
      registro.showNotification(`${SINAL[t.importancia]} ${t.titulo}`, {
        body: R.textoAviso(a, agora) + (nomeDe(t) ? `. Responsável: ${nomeDe(t)}` : ''), tag: a.id, renotify: true, requireInteraction: t.importancia === 'alta',
        icon: 'icones/icone-192.png', badge: 'icones/aviso-96.png', data: Object.assign({ link }, a),
        actions: [link ? { action: 'entrar', title: 'Entrar' } : { action: 'concluir', title: 'Concluir' }, { action: 'adiar', title: 'Adiar 10 min' }],
      });
    }
  }
  function pendente(id, data) {
    const t = achar(id);
    return !!t && (t.tipo === 'pontual' ? !t.concluidaEm : !Dados.listas().feitas.has(R.idFeita(id, data)));
  }
  function acaoDaNotificacao(acao, aviso) {
    if (!pendente(aviso.id, aviso.dia)) return;
    if (acao === 'concluir' || acao === 'entrar') marcar(achar(aviso.id), aviso.dia, true);
    if (acao === 'adiar') sonecas[aviso.id] = { quando: Date.now() + 10 * R.MINUTO, aviso };
  }

  // ---- ligar tudo ----
  $$('.abas [data-tela]').forEach((b) => b.addEventListener('click', () => {
    if (tela === b.dataset.tela) { diaDaSemana = hoje; diaAberto = null; doComeco = true; }
    tela = b.dataset.tela;
    desenhar();
  }));
  $$('[data-nova]').forEach((b) => b.addEventListener('click', () => abrirFicha(null, null, b.dataset.nova)));
  $$('[data-fecha]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  $('[data-ajustes]').addEventListener('click', abrirAjustes);
  grande.addEventListener('change', desenhar);

  $('#form-ficha').addEventListener('submit', salvarFicha);
  $('#form-ficha').addEventListener('input', (ev) => {
    if (ev.target.name === 'tipo') sugerirHorario();
    if (ev.target.name === 'quando' && ev.target.value !== 'outro') $('#f-data').value = ev.target.value === 'hoje' ? hoje : R.somarDias(hoje, 1);
    if (ev.target.id === 'f-titulo') crescerTitulo();
    if (ev.target.id === 'f-hora') {
      horaPosta = false;
      if (ev.target.value) $('#f-fim').value = R.horaMais(ev.target.value, duracao);
    }
    if (ev.target.id === 'f-fim' && ev.target.value > $('#f-hora').value) duracao = R.minutos(ev.target.value) - R.minutos($('#f-hora').value);
    ajustarFicha();
    if (ev.target.id === 'f-responsavel' && ev.target.value === 'novo') $('#f-pessoa').focus();
  });
  $('#f-link').addEventListener('change', (ev) => { const link = R.lerLink(ev.target.value); if (link) ev.target.value = link; });
  $('#f-colar').addEventListener('click', colarLink);
  $('#f-titulo').addEventListener('keydown', (ev) => { // no computador, Enter salva; no celular, só fecha o teclado
    if (ev.key !== 'Enter') return;
    ev.preventDefault();
    if (window.matchMedia('(pointer: coarse)').matches) ev.target.blur();
    else $('#ficha-salvar').click();
  });
  $('#ficha-excluir').addEventListener('click', () => {
    const nome = editando.k === 'reuniao' ? 'esta reunião' : 'esta tarefa';
    $('#ficha-confirmar-texto').textContent = R.repete(editando) ? `Excluir ${nome} e todas as repetições?` : `Excluir ${nome}?`;
    $('#ficha-confirmar').hidden = false;
    $('#ficha-excluir').hidden = true;
    $('#ficha .miolo').scrollTop = $('#ficha .miolo').scrollHeight;
    $('#ficha-excluir-nao').focus({ preventScroll: true });
  });
  $('#ficha-excluir-sim').addEventListener('click', excluir);
  $('#ficha-excluir-nao').addEventListener('click', () => { $('#ficha-confirmar').hidden = true; $('#ficha-excluir').hidden = false; $('#ficha-excluir').focus(); });
  $('#form-cobrar').addEventListener('submit', salvarCobrar);
  $('#form-pessoa').addEventListener('submit', salvarPessoa);
  $('#pessoa-excluir').addEventListener('click', confirmarPessoa);
  $('#pessoa-excluir-sim').addEventListener('click', excluirPessoa);
  $('#pessoa-excluir-nao').addEventListener('click', () => { $('#pessoa-confirmar').hidden = true; $('#pessoa-excluir').hidden = false; $('#pessoa-excluir').focus(); });
  $('#form-entrada').addEventListener('submit', abrirAcesso);
  $('#entrada-mostrar').addEventListener('change', (ev) => { $('#entrada-senha').type = ev.target.checked ? 'text' : 'password'; });

  // Na semana do celular, arrastar para o lado troca de semana.
  let toque = null;
  $('#conteudo').addEventListener('touchstart', (ev) => {
    toque = ev.touches.length === 1 && tela === 'semana' ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null;
  }, { passive: true });
  $('#conteudo').addEventListener('touchend', (ev) => {
    if (!toque) return;
    const x = ev.changedTouches[0].clientX - toque.x;
    const y = ev.changedTouches[0].clientY - toque.y;
    if (Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(y)) mudarSemana(R.somarDias(diaDaSemana, x < 0 ? 7 : -7));
    toque = null;
  });

  // Botão voltar do Android: fecha o que está aberto ou volta para Agora; senão, sai do app.
  window.voltar = () => {
    const aberta = $('dialog[open]');
    if (aberta) { aberta.close(); return true; }
    if (Dados.dentro && tela !== 'agora') { tela = 'agora'; desenhar(); return true; }
    return false;
  };

  Dados.aoMudar(desenhar);
  Dados.iniciar();
  desenhar();

  // O relógio da tela: move a linha de agora, vira o dia e, no navegador, solta os avisos.
  let minuto = R.horaDe(Date.now());
  setInterval(() => {
    avisarNoNavegador();
    const m = R.horaDe(Date.now());
    if (m !== minuto) { minuto = m; if (Dados.dentro) desenhar(); }
  }, 10000);

  if (!Dados.nativo && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    // Versão nova do app: recarrega sozinho, menos no meio de uma anotação. A página pode ficar aberta o dia todo.
    let jaTinha = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (jaTinha && !$('dialog[open]')) location.reload();
      jaTinha = true;
    });
    navigator.serviceWorker.register('sw.js').then((r) => setInterval(() => r.update().catch(() => {}), 3600000));
    navigator.serviceWorker.addEventListener('message', (ev) => acaoDaNotificacao(ev.data.acao, ev.data.aviso));
    const m = location.hash.match(/^#acao=(concluir|adiar)&aviso=(.+)$/); // notificação clicada com a página fechada
    if (m) {
      history.replaceState(null, '', location.pathname);
      try { acaoDaNotificacao(m[1], JSON.parse(decodeURIComponent(m[2]))); } catch (e) { /* endereço estragado: ignora */ }
    }
  }
})();
