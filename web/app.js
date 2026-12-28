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
  const SINAL = { alta: '🔴', media: '🟡', baixa: '🟢' }; // a reunião é 🟣

  if (/Android/.test(navigator.userAgent)) document.documentElement.classList.add('android');
  const grande = window.matchMedia('(min-width: 900px)'); // computador: a lista vira colunas e a semana, quadro
  const dedo = window.matchMedia('(pointer: coarse)'); // celular: não abrir o teclado sem precisar
  let hoje = R.dataDe(Date.now());
  let tela = 'dia'; // dia | semana | recorrentes | responsaveis | concluidas
  let dia = hoje; // o dia à mostra na tela Dia
  let diaDaSemana = hoje; // um dia da semana à mostra na tela Semana
  let porResponsavel = lembrar('por-responsavel') === 'sim'; // a lista da tela Dia
  let soReunioes = lembrar('so-reunioes') === 'sim';
  let categoria = 'tudo'; // o filtro da tela Recorrentes
  let pessoaAberta = null;
  // Desempenho: só no webapp, dentro de Responsáveis.
  let noDesempenho = !Dados.nativo && lembrar('desempenho') === 'sim';
  let periodo = ['7', '90', '0'].includes(lembrar('periodo')) ? Number(lembrar('periodo')) : 30; // em dias; 0 é tudo
  let categoriaDoDesempenho = 'tudo';
  let pessoaDoDesempenho = null; // null é todos; '' é o que está sem responsável
  let ordemDaTabela = ['concluidas', -1]; // coluna e sentido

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
  const maiuscula = (s) => s && s[0].toUpperCase() + s.slice(1);
  function partes(data) {
    const [ano, m, d] = data.split('-').map(Number);
    return {
      dia: d === 1 ? '1º' : String(d), mes: MESES[m - 1], ano, curta: `${data.slice(8)}/${data.slice(5, 7)}`,
      semana: SEMANA[R.diaDaSemana(data)], semanaCurta: CURTO[R.diaDaSemana(data)],
    };
  }
  function relativa(data) { // "hoje", "amanhã", "sáb 26/12"; de muito longe, com o ano
    const n = R.diferencaDias(data, hoje);
    if (n === 0) return 'hoje';
    if (n === 1) return 'amanhã';
    if (n === -1) return 'ontem';
    const p = partes(data);
    return `${p.semanaCurta} ${p.curta}${Math.abs(n) > 180 ? `/${p.ano}` : ''}`;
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
  function tituloDoDia(data) { // "Quinta, 24 dez"; de muito longe, com o ano
    const p = partes(data);
    const longe = Math.abs(R.diferencaDias(data, hoje)) > 180;
    return `${maiuscula(longe ? p.semanaCurta : p.semana.replace('-feira', ''))}, ${p.dia} ${p.mes.slice(0, 3)}${longe ? ` ${p.ano}` : ''}`;
  }
  function tituloDaSemana(semana) { // "21 a 27 dez"
    const [a, b] = [partes(semana[0]), partes(semana[6])];
    const longe = Math.abs(R.diferencaDias(semana[0], hoje)) > 180;
    return `${a.dia}${a.mes === b.mes ? '' : ` ${a.mes.slice(0, 3)}`} a ${b.dia} ${b.mes.slice(0, 3)}${longe ? ` ${b.ano}` : ''}`;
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

  // "Não vou fazer" e Eliminar: a tarefa sai da lista; a que se repete, só a deste dia. Sempre dá para desfazer.
  function eliminar(t, data) {
    const repete = t.tipo === 'recorrente';
    const antes = repete ? registroFeita(t, data, false) : { id: t.id, dados: dadosDe(t) };
    recado(`Eliminada: ${t.titulo}`, () => Dados.gravar([antes]));
    Dados.gravar([{ id: antes.id, dados: Object.assign({}, antes.dados, repete ? { feita: true, pulada: true } : { excluida: true }) }]);
  }

  let apagarRecado;
  window.recadoDoAndroid = recado;
  function recado(texto, desfazer) {
    const r = $('#recado');
    const aberta = $$('dialog[open]').pop(); // a janela aberta deixa o resto da página fora de alcance: o recado entra nela, sem cobrir os botões
    const [janela, rodape] = aberta ? [$('.janela', aberta), $('.janela > footer', aberta)] : [];
    (janela || aberta || document.body).insertBefore(r, rodape || null);
    trocar(r, el('span', null, texto), desfazer ? el('button', { type: 'button', onclick: () => { r.classList.remove('aparece'); desfazer(); } }, 'Desfazer') : null);
    r.classList.add('aparece');
    clearTimeout(apagarRecado);
    apagarRecado = setTimeout(() => { r.classList.remove('aparece'); desenharJanelas(); }, desfazer ? 10000 : 3500);
  }
  const podeDesfazer = () => !!$('#recado.aparece button'); // a janela que ficou vazia espera por isso antes de fechar

  // ---- o que se diz de cada item ----
  const diaDoPrazo = (t) => R.diaValido(t, t.prazoData); // prazo em feriado vale no dia seguinte
  const prazoVenceu = (t) => !!t.prazoData && (diaDoPrazo(t) < hoje || (diaDoPrazo(t) === hoje && !!t.prazoHora && t.prazoHora < R.horaDe(Date.now())));
  function prazoDe(item) {
    const { t } = item;
    if (item.reuniao || t.tipo !== 'pontual' || item.feita) return null;
    if (prazoVenceu(t)) return el('strong', { class: 'venceu' }, `Prazo venceu ${comHora(diaDoPrazo(t), t.prazoHora)}`);
    if (t.cobrada) return el('strong', null, 'Cobrar de novo');
    return t.prazoData ? el('strong', null, `Prazo ${comHora(diaDoPrazo(t), t.prazoHora)}`) : null;
  }
  const vezes = (n) => `${n} ${n === 1 ? 'vez' : 'vezes'}`;
  const quantos = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
  const prazosDados = (t) => { const n = t.tipo === 'pontual' ? R.prazosAMais(t) : 0; return n ? quantos(n, 'prazo a mais', 'prazos a mais') : ''; };
  const notasDe = (item) => [
    prazosDados(item.t),
    item.adiada && !item.feita ? `adiada ${vezes(item.adiada)}` : '',
    item.t.guardada && !item.feita ? 'guardada' : '',
    item.t.categoria === 'pessoal' ? 'pessoal' : '',
  ];
  function ondeFica(t) { // reunião
    const link = R.lerLink(t.link);
    return t.local || (link ? R.servicoDoLink(link) : '');
  }
  const horario = (item) => (item.reuniao ? `${item.t.hora} às ${item.t.fim}` : item.hora || '');
  const linhaDeTexto = (...textos) => { const s = textos.flat().filter(Boolean).join(', '); return s && el('span', { class: 'marcas' }, maiuscula(s)); };
  const titulo = (t) => el('span', { class: 'titulo' }, t.titulo);

  // ---- botões de cada item ----
  function caixinha(item) {
    const { t, feita } = item;
    if (t.tipo === 'recorrente' && item.dia > hoje) return el('span', { class: `bolinha ${t.importancia}` }); // ainda não dá para concluir
    return el('button', {
      class: `caixinha ${t.importancia}`, 'data-foco': `m|${t.id}|${item.dia}`, 'aria-pressed': String(feita),
      'aria-label': `Concluir ${t.titulo}, importância ${IMPORTANCIA[t.importancia]}`, onclick: () => marcar(t, item.dia, !feita),
    }, el('span', null, icone('visto')));
  }
  const marca = (item) => (item.reuniao ? el('span', { class: 'marca-reuniao' }, icone(R.lerLink(item.t.link) ? 'video' : 'local')) : caixinha(item));
  const botaoAbrir = (item, ...conteudo) => el('button', { class: 'corpo', 'data-foco': `c|${item.t.id}|${item.dia}`, onclick: () => abrirFicha(item.t, item.dia) }, conteudo);

  // Cobrar agora aparece no que depende de outra pessoa ou tem prazo. Nas outras tarefas ele fica dentro da ficha.
  function botaoCobrar(item) {
    const { t } = item;
    if (item.reuniao || t.tipo !== 'pontual' || item.feita || !(R.ehCobranca(t) || t.prazoData)) return null;
    return el('button', { class: 'cobrar', 'data-foco': `b|${t.id}`, 'aria-label': `Cobrar agora: ${t.titulo}`, onclick: () => abrirCobrar(t) }, 'Cobrar agora');
  }
  function entrar(t, data) {
    // Quem já está entrando não precisa do próximo aviso.
    const falta = R.instante(data, t.hora) - Date.now();
    if (falta > 0 && falta <= 30 * R.MINUTO) marcar(t, data, true);
  }
  function botaoEntrar(t, data) {
    const link = R.lerLink(t.link);
    if (!link || R.instante(data, t.fim) + 30 * R.MINUTO < Date.now()) return null; // reunião costuma passar do horário
    return el('a', {
      class: 'entrar', href: link, target: '_blank', rel: 'noopener noreferrer', 'data-foco': `e|${t.id}|${data}`, 'aria-label': `Entrar em ${t.titulo}`,
      onclick: (ev) => { entrar(t, data); if (Dados.nativo) { ev.preventDefault(); Dados.abrirLink(link); } },
    }, 'Entrar');
  }
  const acaoDe = (item) => (item.reuniao ? botaoEntrar(item.t, item.dia) : botaoCobrar(item));
  async function copiarLink(t) {
    let deu = true;
    try { await Dados.copiar(R.lerLink(t.link)); } catch (e) { deu = false; }
    $('#ficha').close();
    recado(deu ? 'Link copiado' : 'O navegador não deixou copiar o link');
  }

  const acabou = (item) => (item.reuniao ? R.instante(item.dia, item.t.fim) < Date.now() : item.dia < hoje && !item.feita);
  const classes = (nome, item) => `${nome}${item.feita ? ' feita' : ''}${acabou(item) ? ' passou' : ''}`;
  const vazio = (nome, texto) => el('div', { class: 'vazio' }, el('strong', null, nome), texto ? el('span', null, texto) : null);
  function alternar(nome, opcoes, atual, escolher) {
    return el('div', { class: 'alternar', role: 'group', 'aria-label': nome }, opcoes.map(([valor, texto]) => el('button', {
      'aria-pressed': String(valor === atual), 'data-foco': `a|${nome}|${valor}`, onclick: () => { escolher(valor); desenhar(); },
    }, texto)));
  }

  // ---- dia ----
  function linhaDoDia(item) {
    const { t } = item;
    const dono = porResponsavel ? '' : nomeDe(t); // no agrupado, o nome já está no título do grupo
    if (!grande.matches) {
      return el('li', { class: classes('linha', item) }, marca(item),
        botaoAbrir(item, titulo(t), linhaDeTexto(horario(item), item.reuniao ? ondeFica(t) : dono, notasDe(item)), prazoDe(item)), acaoDe(item));
    }
    return el('li', { class: classes('linha', item) }, marca(item), el('span', { class: 'hora' }, horario(item)), botaoAbrir(item, titulo(t)),
      el('span', { class: 'dono' }, dono), el('span', { class: 'notas' }, prazoDe(item), linhaDeTexto(item.reuniao ? ondeFica(t) : '', notasDe(item))), acaoDe(item));
  }
  // Os grupos da lista: por horário ou, com um grupo para cada pessoa, por responsável.
  function gruposDoDia(abertos) {
    if (!porResponsavel) return [['Com horário', abertos.filter((i) => i.hora)], ['Sem horário', abertos.filter((i) => !i.hora)]];
    const { pessoas } = Dados.listas();
    const tarefas = abertos.filter((i) => !i.reuniao);
    return [['Reuniões', abertos.filter((i) => i.reuniao)], ...pessoas.map((p) => [p.nome, tarefas.filter((i) => i.t.responsavel === p.id)]),
      ['Sem responsável', tarefas.filter((i) => !nomeDe(i.t))]];
  }
  function telaDia() {
    const listas = Dados.listas();
    const itens = R.agendaDoDia(listas, dia, hoje);
    const abertos = itens.filter((i) => !i.feita);
    const grupo = ([nome, lista]) => (lista.length ? el('section', null, el('h2', null, nome, porResponsavel ? el('span', null, String(lista.length)) : null), el('ul', null, lista.map(linhaDoDia))) : null);
    const folga = R.feriado(dia);
    const nada = () => (folga ? vazio(`Feriado: ${folga}`, dia < hoje ? '' : `As tarefas da Sirtec ficam para ${relativa(R.diaValido({}, dia))}.`)
      : vazio(dia === hoje ? 'Nada marcado para hoje' : 'Nada marcado neste dia'));
    const guardadas = dia === hoje ? listas.tarefas.filter((t) => t.guardada && !t.concluidaEm).length : 0;
    return [
      listas.pessoas.length || (dia !== hoje && !grande.matches) ? el('div', { class: 'filtros' },
        listas.pessoas.length ? alternar('Agrupar', [[false, 'Por horário'], [true, 'Por responsável']], porResponsavel, (v) => { porResponsavel = v; lembrar('por-responsavel', v ? 'sim' : 'nao'); }) : null,
        grande.matches || dia === hoje ? null : botaoHoje()) : null,
      el('div', { class: 'rolagem', 'data-chave': `dia|${dia}` }, faltaLiberar(), dia === hoje ? [chamadoDaVolta(), ofertaDoAtalho()] : null,
        el('div', { class: 'folha-do-dia' }, itens.length ? oFeriado(dia) : nada(), gruposDoDia(abertos).map(grupo), grupo(['Feitas', itens.filter((i) => i.feita)])),
        guardadas ? el('button', { class: 'guardadas', 'data-foco': 'guardadas', onclick: abrirGuardadas }, `Guardadas (${guardadas})`, icone('depois')) : null),
    ];
  }

  // ---- semana ----
  const itensDo = (data) => R.agendaDoDia(Dados.listas(), data, hoje).filter((i) => i.reuniao || !soReunioes);
  const oFeriado = (data) => R.feriado(data) && el('p', { class: 'nada' }, `Feriado: ${R.feriado(data)}`);
  const nadaNoDia = (data) => oFeriado(data) || el('p', { class: 'nada' }, soReunioes ? 'Nenhuma reunião' : 'Nada marcado');
  function nomeDoDia(data) { // toca no número do dia e abre a lista dele
    const p = partes(data);
    return el('h2', null, el('button', { class: 'numero', 'data-foco': `d|${data}`, 'aria-label': `Abrir ${p.semana}, ${p.dia} de ${p.mes}`, onclick: () => { tela = 'dia'; dia = data; desenhar(); } },
      el('strong', null, String(Number(data.slice(8)))), data === hoje ? 'hoje' : p.semana.replace('-feira', '')));
  }
  const semanaEmLista = (semana) => semana.map((data) => {
    const itens = itensDo(data);
    return el('section', { class: `dia${data === hoje ? ' e-hoje' : ''}` }, nomeDoDia(data), itens.length ? el('div', null, oFeriado(data), el('ul', null, itens.map((i) => el('li', { class: classes('', i) },
      el('span', { class: 'hora' }, i.hora, soReunioes ? el('span', null, i.t.fim) : null), marca(i), botaoAbrir(i, titulo(i.t), soReunioes ? linhaDeTexto(ondeFica(i.t)) : null), soReunioes ? botaoEntrar(i.t, data) : null)))) : nadaNoDia(data));
  });
  const semanaEmQuadro = (semana) => el('div', { class: 'quadro', style: `grid-template-columns:${semana.map((d) => `minmax(0,${d === hoje || R.diaDaSemana(d) % 6 ? 1 : 0.75}fr)`).join(' ')}` }, semana.map((data) => {
    const itens = itensDo(data);
    return el('section', { class: `coluna${data === hoje ? ' e-hoje' : ''}` }, nomeDoDia(data), itens.length ? [oFeriado(data), itens.map((i) => el('article', { class: classes('cartao', i) },
      el('div', { class: 'quando' }, marca(i), el('span', null, horario(i) || 'Sem horário')),
      botaoAbrir(i, titulo(i.t), linhaDeTexto(i.reuniao ? ondeFica(i.t) : nomeDe(i.t))), i.reuniao && data !== hoje && !soReunioes ? null : acaoDe(i)))] : nadaNoDia(data));
  }));
  function telaSemana(semana) {
    return [
      el('div', { class: 'filtros' }, alternar('Mostrar', [[false, 'Tudo'], [true, 'Só reuniões']], soReunioes, (v) => { soReunioes = v; lembrar('so-reunioes', v ? 'sim' : 'nao'); }),
        grande.matches || semana.includes(hoje) ? null : botaoHoje()),
      el('div', { class: 'rolagem', 'data-chave': `semana|${semana[0]}` }, grande.matches ? semanaEmQuadro(semana) : semanaEmLista(semana)),
    ];
  }

  // ---- recorrentes e responsáveis ----
  function telaRecorrentes() {
    const { tarefas } = Dados.listas();
    const todas = tarefas.filter(R.repete);
    const misturadas = new Set(todas.map((t) => t.categoria)).size > 1;
    if (!misturadas) categoria = 'tudo';
    const lista = todas.filter((t) => categoria === 'tudo' || t.categoria === categoria).sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99') || a.titulo.localeCompare(b.titulo));
    if (!lista.length) return vazio('Nenhuma tarefa recorrente', 'Ao anotar uma tarefa, escolha Repete.');
    return [
      misturadas ? el('div', { class: 'filtros' }, alternar('Mostrar', [['tudo', 'Tudo'], ['sirtec', 'Sirtec'], ['pessoal', 'Pessoal']], categoria, (v) => { categoria = v; })) : null,
      el('div', { class: 'rolagem', 'data-chave': 'recorrentes' }, el('ul', { class: 'recorrentes' }, lista.map((t) => el('li', { class: 'linha' }, el('span', { class: `bolinha ${t.importancia}` }),
        el('button', { class: 'corpo', 'data-foco': `r|${t.id}`, onclick: () => abrirFicha(t) }, titulo(t), linhaDeTexto(t.hora ? `${repeticao(t)} às ${t.hora}` : repeticao(t), nomeDe(t), notasDe({ t }))),
        el('ul', { class: 'historico', 'aria-label': 'Últimas vezes' }, R.ultimasOcorrencias(t, Dados.listas(), hoje, 7).map((o) => {
          const curta = partes(o.dia).curta;
          const falta = o.dia === hoje && !o.pulada;
          const estado = o.feita ? 'feita' : falta ? 'falta fazer hoje' : 'não feita';
          return el('li', { class: o.feita ? 'sim' : falta ? 'falta' : 'nao', title: `${curta}: ${estado}`, 'aria-label': `${curta}: ${estado}` },
            el('b', null, o.feita ? icone('visto') : falta ? null : icone('fechar')), t.frequencia === 'mensal' ? curta : String(Number(o.dia.slice(8))));
        })))))),
    ];
  }

  // Quem está devendo vem primeiro: a tarefa passou do prazo ou, sem prazo, do dia e horário dela.
  function telaResponsaveis() {
    const listas = Dados.listas();
    const por = R.abertasPorPessoa(listas);
    const agora = R.horaDe(Date.now());
    const quantas = (n) => quantos(n, 'tarefa', 'tarefas');
    const itemDe = (t) => {
      const s = t.tipo === 'pontual' ? R.situacao(t, hoje) : { data: hoje, adiada: 0 };
      return { t, dia: s.data, hora: t.hora || null, feita: false, adiada: s.adiada, desde: t.responsavel ? R.devendoDesde(t, hoje, agora, listas.feitas) : null };
    };
    const ordem = (i) => (i.desde ? `0${i.desde}` : `1${i.dia}`) + (i.hora || '99');
    const resumir = (id, pessoa) => {
      const itens = por[id].map(itemDe).sort((a, b) => (ordem(a) < ordem(b) ? -1 : 1));
      return { id, pessoa, itens, devendo: itens.filter((i) => i.desde).length, aMais: itens.reduce((n, i) => n + (i.t.tipo === 'pontual' ? R.prazosAMais(i.t) : 0), 0) };
    };
    const tarefa = (i) => el('li', { class: 'linha' }, el('span', { class: `bolinha ${i.t.importancia}` }),
      el('button', { class: 'corpo', 'data-foco': `c|${i.t.id}`, onclick: () => abrirFicha(i.t, i.t.tipo === 'pontual' ? i.dia : null) },
        titulo(i.t), linhaDeTexto(i.t.tipo === 'recorrente' ? repeticao(i.t) + (i.hora ? ` às ${i.hora}` : '') : comHora(i.dia, i.hora), notasDe(i)),
        i.desde ? el('strong', { class: 'venceu' }, `Devendo desde ${relativa(i.desde)}`) : prazoDe(i)),
      botaoCobrar(i));
    const cartao = ({ id, pessoa, itens, devendo, aMais }) => {
      const aberta = pessoaAberta === id;
      return el('li', { class: `pessoa${pessoa ? '' : ' ninguem'}` },
        el('button', { class: 'cabeca', 'aria-expanded': String(aberta), 'data-foco': `p|${id}`, onclick: () => { pessoaAberta = aberta ? null : id; desenhar(); } },
          el('span', { class: 'nome' }, el('span', { class: 'titulo' }, pessoa ? pessoa.nome : 'Sem responsável'),
            pessoa ? linhaDeTexto(devendo ? quantas(itens.length) : '', aMais ? quantos(aMais, 'prazo a mais', 'prazos a mais') : '') : null),
          el('span', { class: `quantas${devendo ? ' devendo' : ''}` }, devendo ? `${devendo} devendo` : quantas(itens.length)), icone('abre')),
        aberta ? el('div', { class: 'aberta' }, itens.length ? el('ul', null, itens.map(tarefa)) : el('p', { class: 'nada' }, 'Nenhuma tarefa em aberto.'),
          pessoa ? el('button', { class: 'editar', 'data-foco': `x|${id}`, onclick: () => abrirPessoa(pessoa) }, 'Editar nome ou excluir') : null) : null);
    };
    const todos = listas.pessoas.map((p) => resumir(p.id, p));
    const grupo = (nome, lista) => (lista.length ? el('section', null, nome ? el('h2', null, nome) : null, el('ul', null, lista.map(cartao))) : null);
    return [trocarParaDesempenho(), el('div', { class: 'rolagem', 'data-chave': 'responsaveis' },
      el('button', { class: 'cadastrar', 'data-foco': 'cadastrar', onclick: () => abrirPessoa(null) }, icone('mais'), 'Cadastrar responsável'),
      todos.length || por[''].length ? el('div', { class: 'pessoas' },
        grupo('Devendo', todos.filter((x) => x.devendo).sort((a, b) => b.devendo - a.devendo)), grupo('Em dia', todos.filter((x) => !x.devendo)), grupo('', por[''].length ? [resumir('', null)] : []))
        : vazio('Nenhum responsável cadastrado', 'Cadastre as pessoas para escolher o nome delas nas tarefas.'))];
  }

  // ---- desempenho: só no webapp, dentro de Responsáveis ----
  const escolherVista = () => alternar('Ver', [[false, 'Tarefas de cada um'], [true, 'Desempenho']], noDesempenho, (v) => { noDesempenho = v; doComeco = true; lembrar('desempenho', v ? 'sim' : 'nao'); });
  const trocarParaDesempenho = () => (Dados.nativo ? null : el('div', { class: 'filtros' }, escolherVista()));
  const numero = (x, casas = 0) => x.toLocaleString('pt-BR', { maximumFractionDigits: casas });
  const emDias = (ms) => ms / (24 * 60 * R.MINUTO);
  const quantoTempo = (ms) => (ms == null ? '–' : ms < 60 * R.MINUTO ? 'menos de 1 hora' : emDias(ms) < 1 ? quantos(Math.round(ms / (60 * R.MINUTO)), 'hora', 'horas')
    : `${numero(emDias(ms), 1)} ${numero(emDias(ms), 1) === '1' ? 'dia' : 'dias'}`);
  const porCento = (x) => (x.concluidas ? `${Math.round((100 * x.noPrazo) / x.concluidas)}%` : '–');
  const nomeNoDesempenho = (p) => (p.id ? p.nome + (p.excluida ? ' (excluído)' : '') : 'Você');
  const painel = (classe, nome, ...conteudo) => el('section', { class: `painel ${classe}` }, el('h2', null, nome), conteudo);
  const medida = (parte, todo) => el('span', { class: 'medida' }, el('span', { style: `width:${todo ? (100 * parte) / todo : 0}%` }));

  function telaDesempenho() {
    Dados.buscarHistorico();
    const r = Desempenho.calcular(Dados.tudo(), { hoje, hora: R.horaDe(Date.now()), dias: periodo || null, categoria: categoriaDoDesempenho, pessoa: pessoaDoDesempenho });
    const escolher = (id) => { pessoaDoDesempenho = pessoaDoDesempenho === id ? null : id; desenhar(); };
    const pessoas = el('select', { 'aria-label': 'Responsável', 'data-foco': 'desempenho-pessoa', onchange: (ev) => { pessoaDoDesempenho = ev.target.value === 'todos' ? null : ev.target.value; desenhar(); } },
      el('option', { value: 'todos' }, 'Todos os responsáveis'), r.pessoas.map((p) => el('option', { value: p.id }, p.id ? nomeNoDesempenho(p) : 'Você (sem responsável)')));
    pessoas.value = pessoaDoDesempenho == null ? 'todos' : pessoaDoDesempenho;
    const temNumeros = r.totais.tarefas || r.totais.pendentes || r.rotina.length || pessoaDoDesempenho != null;
    return [
      el('div', { class: 'filtros varios' }, escolherVista(),
        alternar('Período', [[7, '7 dias'], [30, '30 dias'], [90, '90 dias'], [0, 'Tudo']], periodo, (v) => { periodo = v; lembrar('periodo', v); }),
        alternar('Categoria', [['tudo', 'Tudo'], ['sirtec', 'Sirtec'], ['pessoal', 'Pessoal']], categoriaDoDesempenho, (v) => { categoriaDoDesempenho = v; }), pessoas),
      el('div', { class: 'rolagem', 'data-chave': 'desempenho' }, !temNumeros ? vazio('Nenhum número neste período', 'Eles aparecem conforme as tarefas forem concluídas ou adiadas.') : el('div', { class: 'desempenho' },
        Dados.semHistorico ? el('p', { class: 'ajuda' }, 'Sem internet: estes números são só dos últimos 45 dias.') : null,
        el('p', { class: 'leitura' }, Desempenho.emResumo(r).join(' ')), numerosDoPeriodo(r), quemMaisAdia(r, escolher), concluidasNoTempo(r), tabelaPorPessoa(r, escolher),
        maisAdiadas(r), el('div', { class: 'ao-lado' }, porImportancia(r), oQueSeRepete(r)),
        el('p', { class: 'ajuda' }, 'Adiada é a tarefa que passou do prazo sem ficar pronta ou ganhou outro prazo; sem prazo, a que foi para outro dia. No prazo é a que ficou pronta até o primeiro prazo ou, sem prazo, no dia marcado. Sábado, domingo e feriado não contam para o que é da Sirtec.'))),
    ];
  }
  function numerosDoPeriodo({ totais, antes }) {
    const era = (f) => (antes ? `${periodo} dias antes: ${f(antes)}` : '');
    const numeros = [
      ['Concluídas', numero(totais.concluidas), era((x) => numero(x.concluidas))],
      ['No prazo', porCento(totais), [totais.concluidas ? `${totais.noPrazo} de ${totais.concluidas}` : '', era(porCento)]],
      ['Adiadas', numero(totais.adiadas), [totais.tarefas ? `de ${quantos(totais.tarefas, 'tarefa', 'tarefas')}` : '', era((x) => numero(x.adiadas))]],
      ['Prazos a mais', numero(totais.prazosAMais), era((x) => numero(x.prazosAMais))],
      ['Tempo até concluir', quantoTempo(totais.tempo), era((x) => quantoTempo(x.tempo))],
      ['Em aberto hoje', numero(totais.pendentes), totais.atrasadas ? quantos(totais.atrasadas, 'atrasada', 'atrasadas') : totais.pendentes ? 'nenhuma atrasada' : ''],
    ];
    return el('dl', { class: 'numeros' }, numeros.map(([nome, valor, resto]) => el('div', null, el('dt', null, nome), el('dd', null, valor), [resto].flat().filter(Boolean).map((x) => el('dd', { class: 'era' }, x)))));
  }
  function quemMaisAdia(r, escolher) {
    const adiaram = Desempenho.quemAdia(r).slice(0, 8);
    const nenhum = r.pessoas.filter((p) => p.tarefas && !p.adiadas).map(nomeNoDesempenho);
    const maior = Math.max(...adiaram.map((p) => p.tarefas));
    const largura = (n) => `width:calc((100% - 76px) * ${n / maior})`;
    return painel('quem', 'Quem mais adia', adiaram.length ? [
      el('p', { class: 'legenda' }, el('span', { class: 'atrasou' }), 'Adiadas', el('span', { class: 'resto' }), 'Sem adiar'),
      el('ul', { class: 'barras' }, adiaram.map((p) => el('li', null, el('button', {
        class: pessoaDoDesempenho == null || pessoaDoDesempenho === p.id ? '' : 'apagada', 'aria-pressed': String(pessoaDoDesempenho === p.id), 'data-foco': `q|${p.id}`, onclick: () => escolher(p.id),
      }, el('span', { class: 'nome' }, nomeNoDesempenho(p), el('small', null, p.atraso ? quantos(p.atraso, 'dia de atraso', 'dias de atraso') : quantos(p.prazosAMais, 'prazo a mais', 'prazos a mais'))),
      el('span', { class: 'trilho' }, el('span', { class: 'atrasou', style: largura(p.adiadas) }), p.tarefas > p.adiadas ? el('span', { class: 'resto', style: largura(p.tarefas - p.adiadas) }) : null, el('b', null, `${p.adiadas} de ${p.tarefas}`))))))]
      : el('p', { class: 'nada' }, 'Nenhuma tarefa adiada neste período.'),
    adiaram.length && nenhum.length ? el('p', { class: 'ajuda' }, `Sem nenhuma adiada: ${juntar(nenhum)}.`) : null);
  }
  function concluidasNoTempo(r) {
    const total = (x) => x.noPrazo + x.fora;
    const maior = Math.max(1, ...r.tempo.map(total));
    const curta = (d) => partes(d).curta;
    const quando = (x) => (x.passo === 'mes' ? `${maiuscula(partes(x.de).mes)} de ${partes(x.de).ano}` : x.de === x.ate ? `${partes(x.de).semanaCurta} ${curta(x.de)}` : `${curta(x.de)} a ${curta(x.ate)}`);
    const embaixo = (x) => (x.passo === 'mes' ? partes(x.de).mes.slice(0, 3) : x.passo === 'dia' ? partes(x.de).semanaCurta : curta(x.de));
    const salto = Math.ceil(r.tempo.length / 9); // com muitas colunas, só algumas levam o nome
    const altura = (n) => `height:${(100 * n) / maior}%`;
    const passo = { dia: 'por dia', semana: 'por semana', mes: 'por mês' }[r.tempo[0].passo];
    return painel('tempo', `Concluídas ${passo}`, r.totais.concluidas ? [
      el('p', { class: 'legenda' }, el('span', { class: 'certas' }), 'No prazo', el('span', { class: 'atrasou' }), 'Fora do prazo'),
      el('ol', { class: 'colunas' }, r.tempo.map((x, i) => {
        const conta = `${x.noPrazo} no prazo, ${x.fora} fora do prazo`;
        return el('li', { tabindex: '0', 'aria-label': `${quando(x)}: ${quantos(total(x), 'concluída', 'concluídas')}, ${conta}` },
          el('span', { class: 'pilha' }, r.tempo.length <= 14 || total(x) === maior ? el('b', null, total(x) ? numero(total(x)) : '') : null,
            x.fora ? el('span', { class: 'atrasou', style: altura(x.fora) }) : null, x.noPrazo ? el('span', { class: 'certas', style: altura(x.noPrazo) }) : null),
          el('small', null, (r.tempo.length - 1 - i) % salto ? '' : embaixo(x)),
          el('span', { class: 'dica', role: 'presentation' }, el('strong', null, quando(x)), conta));
      }))] : el('p', { class: 'nada' }, 'Nenhuma tarefa concluída neste período.'));
  }
  const COLUNAS = [ // nome no cálculo, título, o que aparece, o que ordena
    ['nome', 'Responsável', nomeNoDesempenho, nomeNoDesempenho],
    ['concluidas', 'Concluídas', (p) => numero(p.concluidas)],
    ['noPrazo', 'No prazo', porCento, (p) => (p.concluidas ? p.noPrazo / p.concluidas : -1)],
    ['tempo', 'Tempo até concluir', (p) => quantoTempo(p.tempo), (p) => (p.tempo == null ? -1 : p.tempo)],
    ['adiadas', 'Adiadas', (p) => numero(p.adiadas)],
    ['atraso', 'Dias de atraso', (p) => numero(p.atraso)],
    ['prazosAMais', 'Prazos a mais', (p) => numero(p.prazosAMais)],
    ['pendentes', 'Em aberto', (p) => numero(p.pendentes)],
    ['atrasadas', 'Atrasadas', (p) => numero(p.atrasadas)],
  ];
  function tabelaPorPessoa(r, escolher) {
    const [qual, sentido] = ordemDaTabela;
    const [, , , ordenar = (p) => p[qual]] = COLUNAS.find(([c]) => c === qual);
    const tem = (p) => p.tarefas || p.pendentes || p.id === pessoaDoDesempenho; // quem não tem nada não ocupa uma linha de zeros
    const sem = r.pessoas.filter((p) => !tem(p)).map(nomeNoDesempenho).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    const linhas = r.pessoas.filter(tem).sort((a, b) => {
      const [x, y] = [ordenar(a), ordenar(b)];
      return (typeof x === 'string' ? x.localeCompare(y, 'pt-BR') : x - y) * sentido || a.nome.localeCompare(b.nome, 'pt-BR');
    });
    const copiar = async () => {
      const valor = (c, p, mostra) => (c === 'tempo' ? (p.tempo == null ? '' : numero(emDias(p.tempo), 1)) : mostra(p));
      const texto = [COLUNAS.map(([c, nome]) => (c === 'tempo' ? `${nome} (dias)` : nome)), ...linhas.map((p) => COLUNAS.map(([c, , mostra]) => valor(c, p, mostra)))].map((l) => l.join('\t')).join('\n');
      let deu = true;
      try { await Dados.copiar(texto); } catch (e) { deu = false; }
      recado(deu ? 'Tabela copiada. Cole no Excel.' : 'O navegador não deixou copiar');
    };
    if (!linhas.length) return painel('por-pessoa', 'Por responsável', el('p', { class: 'nada' }, 'Nenhuma tarefa neste período.'));
    return painel('por-pessoa', 'Por responsável', el('button', { class: 'copiar', 'data-foco': 'copiar-tabela', onclick: copiar }, icone('copiar'), 'Copiar para o Excel'),
      el('div', { class: 'rola-de-lado' }, el('table', null, el('thead', null, el('tr', null, COLUNAS.map(([c, nome]) => el('th', { scope: 'col', 'aria-sort': c === qual ? (sentido > 0 ? 'ascending' : 'descending') : false },
        el('button', { 'data-foco': `o|${c}`, onclick: () => { ordemDaTabela = [c, c === qual ? -sentido : c === 'nome' ? 1 : -1]; desenhar(); } }, nome, c === qual ? icone('abre') : null))))),
      el('tbody', null, linhas.map((p) => el('tr', { class: pessoaDoDesempenho === p.id ? 'escolhida' : '' }, COLUNAS.map(([c, , mostra]) => (c === 'nome'
        ? el('th', { scope: 'row' }, el('button', { 'aria-pressed': String(pessoaDoDesempenho === p.id), 'data-foco': `n|${p.id}`, onclick: () => escolher(p.id) }, mostra(p)))
        : el('td', null, mostra(p), c === 'noPrazo' && p.concluidas ? el('small', null, `${p.noPrazo} de ${p.concluidas}`) : c === 'adiadas' && p.tarefas ? el('small', null, `de ${p.tarefas}`) : null)))))))),
      sem.length ? el('p', { class: 'ajuda' }, `Sem tarefas neste período: ${juntar(sem)}.`) : null);
  }
  function maisAdiadas(r) {
    return painel('adiadas', 'Mais adiadas, ainda em aberto', r.maisAdiadas.length ? el('ul', null, r.maisAdiadas.map((x) => el('li', { class: 'linha' }, el('span', { class: `bolinha ${x.t.importancia}` }),
      el('button', { class: 'corpo', 'data-foco': `c|${x.t.id}`, onclick: () => abrirFicha(x.t, R.situacao(x.t, hoje).data) }, titulo(x.t),
        linhaDeTexto(nomeDe(x.t), x.atrasos.length ? quantos(x.atrasos.length, 'dia de atraso', 'dias de atraso') : '', prazosDados(x.t)),
        x.desde ? el('strong', { class: 'venceu' }, `${nomeDe(x.t) ? 'Devendo' : 'Atrasada'} desde ${relativa(x.desde)}`) : null), botaoCobrar({ t: x.t })))) : el('p', { class: 'nada' }, 'Nenhuma tarefa adiada em aberto.'));
  }
  const porImportancia = (r) => painel('', 'No prazo, por importância', el('ul', { class: 'medidas' }, r.importancia.map((x) => el('li', null, el('span', { class: 'nome' }, el('i', { class: `bolinha ${x.qual}` }), maiuscula(IMPORTANCIA[x.qual])),
    medida(x.noPrazo, x.concluidas), el('b', null, x.concluidas ? `${x.noPrazo} de ${x.concluidas}` : 'nenhuma')))));
  const oQueSeRepete = (r) => painel('', 'O que se repete', r.rotina.length ? el('ul', { class: 'medidas' }, r.rotina.slice(0, 8).map((x) => el('li', null,
    el('span', { class: 'nome' }, x.t.titulo, el('small', null, [maiuscula(repeticao(x.t)), nomeDe(x.t)].filter(Boolean).join(', '))), medida(x.feitas, x.previstas), el('b', null, `${x.feitas} de ${x.previstas}`)))) : el('p', { class: 'nada' }, 'Nada que se repete neste período.'));

  // ---- concluídas: as mais recentes primeiro. O que se repete tem o histórico na tela Recorrentes. ----
  function telaConcluidas() {
    const feitas = Dados.listas().tarefas.filter((t) => t.tipo === 'pontual' && t.concluidaEm).sort((a, b) => b.concluidaEm - a.concluidaEm);
    if (!feitas.length) return vazio('Nenhuma tarefa concluída', 'As dos últimos 45 dias aparecem aqui.');
    const dias = [];
    for (const t of feitas) {
      const data = R.dataDe(t.concluidaEm);
      if (!dias.length || dias[dias.length - 1].data !== data) dias.push({ data, lista: [] });
      dias[dias.length - 1].lista.push(t);
    }
    const linha = (data) => (t) => {
      const hora = R.horaDe(t.concluidaEm);
      const resto = [prazosDados(t) || (R.ehCobranca(t) || t.prazoData ? 'nenhum prazo a mais' : ''), t.categoria === 'pessoal' ? 'pessoal' : ''];
      const abrir = (...conteudo) => el('button', { class: 'corpo', 'data-foco': `c|${t.id}`, onclick: () => abrirFicha(t, data) }, titulo(t), conteudo);
      const caixa = caixinha({ t, dia: data, feita: true });
      if (!grande.matches) return el('li', { class: 'linha' }, caixa, abrir(linhaDeTexto(hora, nomeDe(t), resto)));
      return el('li', { class: 'linha' }, caixa, el('span', { class: 'hora' }, hora), abrir(), el('span', { class: 'dono' }, nomeDe(t)), el('span', { class: 'notas' }, linhaDeTexto(resto)));
    };
    return el('div', { class: 'rolagem', 'data-chave': 'concluidas' }, el('div', { class: 'folha-do-dia' }, dias.map(({ data, lista }) => el('section', null,
      el('h2', null, data === hoje ? 'Hoje' : data === R.somarDias(hoje, -1) ? 'Ontem' : tituloDoDia(data), el('span', null, String(lista.length))), el('ul', null, lista.map(linha(data)))))));
  }

  // ---- APK: o que falta liberar para o alarme funcionar ----
  const jaAbriu = new Set(); // telas de liberação que a pessoa já abriu e o celular ainda não deu como liberadas
  function faltaLiberar() {
    if (!Dados.nativo) return null;
    const p = Dados.permissoes;
    const itens = [
      ['notificacoes', 'Notificações, para os avisos aparecerem'],
      ['telaCheia', 'Tela cheia, para a tarefa aparecer com o celular bloqueado'],
      ['xiaomiTela', '“Mostrar na tela de bloqueio” e janelas em segundo plano, para a tela do alarme abrir'],
      ['sobrepor', 'Sobrepor a outros apps, para a tela do alarme abrir com o celular em uso'],
      ['xiaomiInicio', 'Início automático, para o alarme tocar com o app fechado'],
      ['bateria', 'Uso da bateria sem restrição, para o alarme não atrasar'],
    ].filter(([qual]) => p[qual] === false);
    if (!itens.length) return null;
    const liberar = (qual) => { jaAbriu.add(qual); Dados.liberar(qual); };
    return el('section', { class: 'liberar' }, el('strong', null, 'Falta liberar no celular'),
      el('ul', null, itens.map(([qual, texto]) => el('li', null, el('span', null, texto), el('button', { onclick: () => liberar(qual) }, 'Liberar'),
        jaAbriu.has(qual) && qual === 'sobrepor' ? [
          el('p', { class: 'ajuda' }, 'Apareceu “Configuração restrita”? Abra as informações do app, toque nos três pontos e em “Permitir configurações restritas”. Depois volte aqui e libere.'),
          el('button', { onclick: () => Dados.liberar('app') }, 'Informações do app')] : null,
        jaAbriu.has(qual) && qual.startsWith('xiaomi') ? el('button', { onclick: () => Dados.jaLiberei(qual) }, 'Já liberei') : null))));
  }

  function ofertaDoAtalho() {
    if (!Dados.nativo || !Dados.oferecerAtalho) return null;
    return el('section', { class: 'liberar' }, el('strong', null, 'Atalho Anotar na tela inicial'), el('p', { class: 'ajuda' }, 'Um ícone que abre direto no campo de escrever, com o teclado.'),
      el('div', { class: 'acoes' }, el('button', { onclick: () => Dados.criarAtalho() }, 'Criar atalho'), el('button', { onclick: () => Dados.jaLiberei('atalho') }, 'Agora não')));
  }

  function textoSincronia() {
    const hora = Dados.ultimaSync ? R.horaDe(Dados.ultimaSync) : null;
    if (Dados.situacao === 'sincronizando') return 'Sincronizando';
    if (Dados.situacao === 'sem_internet') return Dados.faltaEnviar ? 'Sem internet. Salvo só neste aparelho.' : 'Sem internet';
    if (Dados.situacao === 'erro') return 'Não consegui sincronizar. Vou tentar de novo.';
    return hora ? `Sincronizado ${comHora(R.dataDe(Dados.ultimaSync), hora)}` : 'Ainda não sincronizou.';
  }

  // ---- desenhar ----
  function andar(n) { // setas: um dia ou uma semana
    if (tela === 'semana') diaDaSemana = R.somarDias(diaDaSemana, n * 7);
    else dia = R.somarDias(dia, n);
    desenhar();
  }
  function irParaHoje() { dia = hoje; diaDaSemana = hoje; desenhar(); }
  const botaoHoje = () => el('button', { class: 'hoje', 'data-foco': 'hoje', onclick: irParaHoje }, 'Hoje');

  let desenhado = null; // o que está na tela: sem mudança, não refaz (a sincronização passa por aqui a cada minuto)
  let doComeco = false; // vai para o alto da tela em vez de manter a rolagem
  function desenhar() {
    const ontem = hoje;
    hoje = R.dataDe(Date.now());
    if (hoje !== ontem) { // virou o dia com o app aberto
      if (dia === ontem) dia = hoje;
      if (diaDaSemana === ontem) diaDaSemana = hoje;
    }
    $('#entrada').hidden = Dados.dentro;
    $('#app').hidden = !Dados.dentro;
    if (!Dados.dentro) { desenhado = null; mostrarEntrada(); return; }
    entradaPronta = false;
    desenharJanelas();
    if (Dados.resposta) return; // por cima do bloqueio só aparece o que é para responder

    const problema = Dados.situacao === 'sem_internet' || Dados.situacao === 'erro';
    $('#sincronia').hidden = !problema;
    $('#sincronia').textContent = problema ? textoSincronia() : '';
    if ($('#ajustes').open) desenharAjustes();

    const { tarefas, reunioes, pessoas, feitas, puladas, uso } = Dados.listas();
    const novo = JSON.stringify([tela, dia, semanaDe(diaDaSemana)[0], porResponsavel, soReunioes, categoria, pessoaAberta, grande.matches, noDesempenho && [periodo, categoriaDoDesempenho, pessoaDoDesempenho, ordemDaTabela, Dados.historicoDe, Dados.semHistorico], Dados.permissoes, Dados.nativo && Dados.oferecerAtalho, [...jaAbriu], R.horaDe(Date.now()), hoje, tarefas, reunioes, pessoas, [...feitas], [...puladas], uso]);
    if (novo === desenhado && !doComeco) return;
    desenhado = novo;

    const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.foco : null;
    const alturas = {};
    $$('[data-chave]').forEach((n) => { alturas[n.dataset.chave] = n.scrollTop; });

    const semana = semanaDe(diaDaSemana);
    const seta = (n, nome, qual) => el('button', { class: 'so-icone', 'aria-label': nome, 'data-foco': `s|${n}`, onclick: () => andar(n) }, icone(qual));
    const TELAS = {
      dia: () => [tituloDoDia(dia), [seta(-1, 'Dia anterior', 'antes'), seta(1, 'Próximo dia', 'depois')], dia !== hoje, telaDia()],
      semana: () => [tituloDaSemana(semana), [seta(-1, 'Semana anterior', 'antes'), seta(1, 'Próxima semana', 'depois')], !semana.includes(hoje), telaSemana(semana)],
      recorrentes: () => ['Recorrentes', null, false, telaRecorrentes()],
      responsaveis: () => (noDesempenho ? ['Desempenho', null, false, telaDesempenho()] : ['Responsáveis', null, false, telaResponsaveis()]),
      concluidas: () => ['Concluídas', null, false, telaConcluidas()],
    };
    const [nome, setas, longe, corpo] = TELAS[tela]();
    trocar($('#topo'), el('h1', null, nome), setas, longe && grande.matches ? botaoHoje() : null,
      el('button', { class: 'so-icone so-celular', 'aria-label': 'Ajustes', 'data-foco': 'ajustes', onclick: abrirAjustes }, icone('ajustes')));
    trocar($('#corpo'), corpo);

    $$('[data-chave]').forEach((n) => {
      const altura = doComeco ? null : alturas[n.dataset.chave];
      const deHoje = $('.dia.e-hoje', n);
      if (altura != null) n.scrollTop = altura;
      else if (deHoje) n.scrollTop = deHoje.offsetTop - n.offsetTop; // a semana do celular abre em hoje
    });
    doComeco = false;
    if (foco) {
      const no = $$('[data-foco]').find((n) => n.dataset.foco === foco);
      if (no) no.focus({ preventScroll: true });
    }
    $$('.abas [data-tela]').forEach((b) => (b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
  }

  // ---- anotar: a frase vira tarefa na hora. Campo vazio e link de reunião abrem a ficha. ----
  const ultimaCategoria = () => lembrar('ultima-categoria') || 'sirtec';
  const diaDaTela = () => (tela === 'dia' && dia > hoje ? dia : hoje); // onde entra o que é anotado sem dizer o dia
  let anotada = null; // o que acabou de ser anotado: { id, frase }
  let sumirAnotada;
  function anotar(ev) {
    ev.preventDefault();
    const campo = $('#anotar-texto');
    const frase = campo.value;
    if (dedo.matches) document.activeElement.blur(); // sem o teclado, dá para ver o que foi entendido
    let d = R.lerAnotacao(frase);
    if (d.k === 'tarefa' && d.titulo) d = Object.assign({ k: 'tarefa' }, R.lerFrase(frase, Dados.listas().pessoas, hoje, R.horaDe(Date.now()), diaDaTela(), ultimaCategoria()));
    if (d.k === 'reuniao' || !d.titulo) { fecharAnotada(); abrirFicha(null, null, d); return; } // o texto só sai do campo depois de salvar
    const id = novoId();
    Dados.gravar([{ id, dados: Object.assign(d, { tipo: 'pontual', categoria: ultimaCategoria(), criadaEm: Date.now(), adiada: 0, concluidaEm: null }) }]);
    campo.value = '';
    if (tela === 'semana') diaDaSemana = d.data;
    anotada = { id, frase };
    desenharAnotada();
    desenhar();
    clearTimeout(sumirAnotada);
    sumirAnotada = setTimeout(fecharAnotada, 30000);
  }
  function fecharAnotada() {
    anotada = null;
    desenharAnotada();
  }
  // Mostra o que o app entendeu da frase, com Editar e Desfazer.
  function desenharAnotada() {
    const t = anotada && achar(anotada.id);
    $('#anotada').hidden = !t;
    if (!t) return;
    const entendi = [nomeDe(t), maiuscula(comHora(R.diaValido(t, t.data), t.hora)), t.prazoData ? `Prazo ${comHora(diaDoPrazo(t), t.prazoHora)}` : '', t.importancia === 'alta' ? 'Importante' : ''];
    trocar($('#anotada'),
      el('strong', null, t.titulo),
      el('button', { class: 'so-icone', 'aria-label': 'Fechar', onclick: fecharAnotada }, icone('fechar')),
      el('ul', { class: 'etiquetas' }, entendi.filter(Boolean).map((x) => el('li', { class: x === 'Importante' ? 'importante' : '' }, x))),
      el('p', { class: 'ajuda' }, explicar(t)),
      el('div', { class: 'acoes' },
        el('button', { onclick: () => { fecharAnotada(); abrirFicha(t, t.data); } }, 'Editar'),
        el('button', { onclick: desfazerAnotada }, 'Desfazer')));
  }
  function desfazerAnotada() {
    const { id, frase } = anotada;
    const t = achar(id);
    fecharAnotada();
    if (t) Dados.gravar([{ id, dados: Object.assign(dadosDe(t), { excluida: true }) }]);
    if (!$('#anotar-texto').value) $('#anotar-texto').value = frase; // volta para o campo, para corrigir
    recado('Anotação desfeita');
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

    const marcados = $$('#ficha [name=dia]:checked').map((c) => c.getAttribute('aria-label').toLowerCase());
    $('#f-dias-marcados').textContent = marcados.length ? `Repete ${juntar(marcados)}.` : 'Nenhum dia marcado.';
    mostrarSe('#f-guardada', editando && editando.guardada);

    $('#ficha-avisos').textContent = explicar(daFicha(), link);
  }
  function daFicha() { // a tarefa ou reunião como está na ficha, sem conferir nada
    const reuniao = ehReuniao();
    const frequencia = $('#f-frequencia').value === 'nao' ? null : $('#f-frequencia').value;
    const pontual = !reuniao && !frequencia;
    const data = $('#f-data').value;
    const prazoHora = (pontual && $('#f-prazo-hora').value) || null;
    return {
      id: 'ficha', k: reuniao ? 'reuniao' : 'tarefa', tipo: pontual ? 'pontual' : 'recorrente', em: Date.now(), data, hora: $('#f-hora').value || null,
      categoria: $('#f-categoria').value, importancia: $('#f-importancia').value, frequencia,
      diasSemana: $$('#ficha [name=dia]:checked').map((c) => Number(c.value)), diaMes: Number($('#f-dia-mes').value) || 1,
      prazoData: (pontual && ($('#f-prazo-data').value || (prazoHora && data))) || null, prazoHora,
    };
  }
  // O que muda por causa de feriado e, usando as mesmas regras do alarme, quando toca ou em que parada aparece.
  function explicar(t, link) {
    const pontual = t.tipo === 'pontual' && t.k !== 'reuniao';
    return [pontual && caiEmFeriado(t, t.data, 'A tarefa'), pontual && caiEmFeriado(t, t.prazoData, 'O prazo'), ...quandoAvisa(t, link)].filter(Boolean).join(' ');
  }
  // "Toca hoje às 15:24, às 15:34 e às 15:39." ou "Aparece amanhã na parada das 8h." Só entra o que ainda vem;
  // na que se repete, o texto é o de um dia inteiro.
  function quandoAvisa(t, link) {
    if (!t.data) return [];
    const agora = t.frequencia ? R.instante(hoje, '00:00') - 1 : Date.now();
    if (t.frequencia) t = Object.assign({}, t, { em: 0 }); // sem isto, o que tocaria hoje antes de salvar não entra
    const reuniao = t.k === 'reuniao';
    const ultima = [t.data, t.prazoData || t.data, hoje].sort().pop();
    const avisos = R.avisosEntre({ tarefas: reuniao ? [] : [t], reunioes: reuniao ? [t] : [], feitas: new Set() }, agora, R.instante(ultima, '23:59') + 45 * 24 * 60 * R.MINUTO);
    const doPrazo = avisos.filter((a) => a.tipo === 'prazo');
    const dela = avisos.filter((a) => !doPrazo.includes(a));
    const quando = (data) => (t.frequencia ? '' : `${relativa(data)} `);
    const frase = (comeco, lista, fim) => (lista.length ? `${comeco} ${quando(lista[0].dia)}${juntar(lista.filter((a) => a.evento === lista[0].evento).map((a) => `às ${R.horaDe(a.instante)}`))}${fim}.` : '');
    const onde = reuniao ? null : R.paradasDaTarefa(t, agora);
    const antes = onde && (!avisos.length || R.instante(onde.dia, onde.horas[0]) < avisos[0].instante); // a parada vem antes do primeiro toque
    const passou = antes && !t.frequencia && onde.dia > R.diaValido(t, t.data); // já não tem parada no dia dela
    const tarde = antes && !avisos.length && !t.frequencia && onde.dia === hoje && t.hora && t.hora < onde.horas[0] && t.hora > R.horaDe(agora);
    return [
      antes ? `${passou ? 'Se não for concluída antes, aparece' : 'Aparece'} ${quando(onde.dia)}${onde.horas.length > 1 ? 'nas paradas' : 'na parada'} ${juntar(onde.horas.map(daParada))}.` : '',
      tarde ? `Para tocar às ${t.hora}, escolha importância alta.` : '',
      frase(antes ? 'Se não for concluída antes, toca' : 'Toca', dela, link ? ', com o botão Entrar' : ''), frase(dela.length ? 'No prazo, toca' : 'Toca', doPrazo, '')];
  }
  const daParada = (hora) => `das ${Number(hora.slice(0, 2))}h`;
  function caiEmFeriado(t, data, oque) { // "25/12 é feriado (Natal). A tarefa fica para sáb 26/12."
    const para = data && R.diaValido(t, data);
    return para === data ? '' : `${partes(data).curta} é feriado (${R.feriado(data)}). ${oque} fica para ${relativa(para)}.`;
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
      t.tipo === 'pontual' && !feita ? el('button', { type: 'button', onclick: fechar(() => abrirCobrar(t)) }, 'Cobrar agora') : null,
    ];
  }

  function abrirFicha(t, data, comeco) {
    editando = t || null;
    const novo = !t;
    const base = t || Object.assign({ importancia: 'media', categoria: ultimaCategoria(), data: diaDaTela() }, comeco);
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
    $('#f-importancia').value = base.importancia || 'media';
    $('#f-categoria').value = base.categoria;
    $('#f-frequencia').value = base.frequencia || 'nao';
    escolherDia(!novo && t.k === 'tarefa' && t.tipo === 'pontual' ? R.situacao(t, hoje).data : base.data);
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
    if (novo) $(dedo.matches && base.titulo ? '#ficha .miolo' : '#f-titulo').focus(); // com o nome já escrito, o celular não abre o teclado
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
    delete d.importancia; // reunião não tem
    const link = R.lerLink($('#f-link').value);
    if (!link && $('#f-link').value.trim()) return erro('Não reconheci o link. Cole o endereço que começa com https://', '#f-link');
    return Object.assign(d, rep, { data, hora, fim, link, local: $('#f-local').value.trim() || null });
  }

  function lerTarefa(d, rep, data, erro) {
    d.importancia = $('#f-importancia').value;
    d.hora = $('#f-hora').value || null;
    const era = editando && editando.tipo;
    d.tipo = rep.frequencia ? 'recorrente' : 'pontual';
    if (d.tipo === 'recorrente') {
      const mudou = era !== 'recorrente' || ['frequencia', 'diasSemana', 'diaMes'].some((c) => JSON.stringify(rep[c]) !== JSON.stringify(editando[c] || null));
      // Mudou a repetição: o histórico recomeça hoje, para não acusar falta em dia que não era dela.
      d.data = mudou && data < hoje ? hoje : data;
      ['prazoData', 'prazoHora', 'cobrada', 'cobrancas', 'contadas', 'prazosAMais', 'prazosEm', 'devendoDesde', 'adiada', 'mudouEm', 'concluidaEm', 'guardada'].forEach((c) => { delete d[c]; });
      return Object.assign(d, rep);
    }
    ['frequencia', 'diasSemana', 'diaMes'].forEach((c) => { delete d[c]; });
    const prazoHora = $('#f-prazo-hora').value || null;
    const prazoData = $('#f-prazo-data').value || (prazoHora ? data : null);
    const mesmoPrazo = era === 'pontual' && prazoData === (editando.prazoData || null) && prazoHora === (editando.prazoHora || null);
    const [comeca, limite] = [data, prazoData].map((x) => x && R.diaValido(d, x));
    // O prazo que já venceu fica antes do dia da tarefa mesmo, e não impede de mudar o resto.
    if (prazoData && !(mesmoPrazo && prazoVenceu(editando)) && (limite < comeca || (limite === comeca && prazoHora && d.hora && prazoHora < d.hora))) {
      return erro('O prazo está antes da tarefa. Confira o dia e o horário.', '#f-prazo-data');
    }
    if (!mesmoPrazo) d.devendoDesde = null; // combinou outro prazo
    if (era !== 'pontual') Object.assign(d, { data, adiada: 0, concluidaEm: null });
    else if (!editando.concluidaEm) {
      // Mudou o dia na mão: recomeça a contar dali, guardando os adiamentos que já teve.
      const antiga = R.situacao(editando, hoje);
      if (data !== antiga.data || editando.guardada) Object.assign(d, { data, adiada: antiga.adiada, mudouEm: hoje, guardada: null }); // a guardada volta para o dia escolhido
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
      { titulo, categoria: $('#f-categoria').value });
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
      // Passou para outra pessoa: os prazos a mais e o atraso eram de quem estava antes.
      if (d.tipo === 'pontual' && editando && editando.responsavel && editando.responsavel !== pessoa.id) Object.assign(d, { cobrancas: 0, contadas: 0, prazosAMais: 0, prazosEm: null, devendoDesde: null });
      if (pessoa.nova) mudancas.push(pessoa.nova);
    }
    lembrar('ultima-categoria', d.categoria);
    $('#ficha').close();
    if (!editando) $('#anotar-texto').value = '';
    if (!editando && tela === 'semana') diaDaSemana = d.data;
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
    if (aviso) return `${texto}. Toca ${comHora(R.dataDe(aviso.instante), R.horaDe(aviso.instante))}`;
    const onde = Dados.nativo && t && t.k === 'tarefa' && R.paradasDaTarefa(t, Date.now());
    if (onde) return `${texto}. Aparece ${relativa(onde.dia)} na parada ${daParada(onde.horas[0])}`;
    const data = t && !R.repete(t) && (t.k === 'reuniao' ? t.data : R.situacao(t, hoje).data);
    return data && data > hoje ? `${texto} para ${relativa(data)}` : texto;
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

  // ---- cobrar agora: quem cobra é a pessoa; aqui ela só diz se foi concluído ou qual é o novo prazo ----
  let cobrando = null; // { t, naParada }
  const itemDe = (t) => { const s = R.situacao(t, hoje); return { t, dia: s.data, hora: t.hora, feita: s.concluida, adiada: s.adiada }; };
  function abrirCobrar(t, naParada) {
    cobrando = { t, naParada };
    const item = itemDe(t);
    $('#cobrar-tarefa').textContent = t.titulo;
    trocar($('#cobrar-detalhe'), prazoDe(item), linhaDeTexto(nomeDe(t), notasDe(item)));
    pedirPrazo(false);
    $('#cobrar').showModal();
    $('#cobrar-titulo').focus();
  }
  function pedirPrazo(sim) { // primeiro as duas respostas; o dia e o horário só depois de tocar em Novo prazo
    $('#cobrar-respostas').hidden = sim;
    $('#cobrar-prazo').hidden = !sim;
    $('#cobrar-erro').textContent = '';
    $('#cobrar-aviso').textContent = '';
    if (!sim) return;
    $('#c-data').min = hoje;
    $('#c-data').value = R.proximoValido(cobrando.t, R.somarDias(hoje, 1));
    $('#c-hora').value = '';
    $('#c-data').focus();
  }
  function concluirCobranca() {
    const t = achar(cobrando.t.id) || cobrando.t;
    $('#cobrar').close();
    marcar(t, null, true);
    if (!cobrando.naParada) recado('Concluída');
  }
  function salvarCobrar(ev) {
    ev.preventDefault();
    if ($('#cobrar-prazo').hidden) return;
    const t = achar(cobrando.t.id) || cobrando.t;
    const agora = R.horaDe(Date.now());
    const data = $('#c-data').value && R.diaValido(t, $('#c-data').value);
    const hora = $('#c-hora').value || null;
    const erro = (texto, campo) => { $('#cobrar-erro').textContent = texto; $(campo).focus(); };
    if (!data) return erro('Escolha o dia do novo prazo.', '#c-data');
    if (data < hoje) return erro('Esse dia já passou.', '#c-data');
    if (data === hoje && hora && hora <= agora) return erro('Esse horário já passou.', '#c-hora');
    $('#cobrar').close();
    recado(`Novo prazo: ${comHora(data, hora)}`);
    Dados.gravar([{ id: t.id, dados: dadosDe(R.novoPrazo(t, hoje, agora, data, hora)) }, ...(cobrando.naParada && parada ? [vistaNaParada([t.id])] : [])]);
  }

  // ---- paradas das 8h, 13h e 17h: uma tarefa por vez ----
  let parada = null; // { dia, hora, ids }: as tarefas que estavam pendentes quando ela tocou
  let paradaEspera = false; // tocou no meio de uma anotação: a janela abre quando a pessoa terminar
  let mudandoDia = null; // o id da tarefa que está escolhendo outro dia
  let paradaNaTela = '';
  const COR_DA_TELA = { alta: '#fef2f2', media: '#fffbeb', baixa: '#f0fdf4' }; // as mesmas de estilo.css
  function abrirParada(p) {
    parada = p;
    mudandoDia = null;
    paradaNaTela = '';
    paradaEspera = !!$('dialog[open]:not(#parada)') || !!$('#anotar-texto').value;
    if (!paradaEspera) desenharParada();
  }
  // Com "Ainda não" ou ao fechar, a tarefa sai desta parada nos dois aparelhos e volta na próxima.
  function vistaNaParada(ids) {
    const ja = Dados.listas().parada;
    const { dia: data, hora } = parada;
    const vistas = ja && ja.dia === data && ja.hora === hora ? ja.vistas : [];
    return { id: 'parada', dados: { k: 'parada', dia: data, hora, vistas: [...new Set([...vistas, ...ids])] } };
  }
  function fecharParada() {
    if (!parada) return;
    const falta = R.faltaNaParada(Dados.listas(), parada, hoje);
    const vistas = falta.length ? [vistaNaParada(falta.map((i) => i.t.id))] : [];
    acabouParada();
    if (vistas.length) Dados.gravar(vistas);
  }
  function acabouParada() {
    parada = null;
    if ($('#parada').open) $('#parada').close();
    if (Dados.resposta) Dados.fecharResposta();
  }
  function desenharParada() {
    if (!parada || paradaEspera) return;
    const falta = R.faltaNaParada(Dados.listas(), parada, hoje);
    if (!falta.length) { // respondeu tudo. Se a última ainda pode ser desfeita, a janela espera
      if ($('#parada').open && podeDesfazer()) desenharFim(); else acabouParada();
      return;
    }
    const item = falta[0];
    const { t } = item;
    const mudando = mudandoDia === t.id;
    const chave = JSON.stringify([parada, falta.map((i) => i.t.id), t, mudando]);
    if (chave === paradaNaTela) return; // não refaz: a pessoa pode estar escolhendo o dia
    paradaNaTela = chave;
    const responder = (acao) => () => { mudandoDia = null; acao(); };
    const cobranca = R.ehCobranca(t);
    const mudar = (data) => { recado(`Mudou para ${relativa(R.diaValido(t, data))}`); Dados.gravar([{ id: t.id, dados: dadosDe(R.mudarDia(t, hoje, data)) }]); };
    $('#parada .janela').className = `janela ${t.importancia}`;
    $('#parada-nome').textContent = `Parada ${daParada(parada.hora)}`;
    $('#parada-conta').textContent = `${parada.ids.length - falta.length + 1} de ${parada.ids.length}`;
    trocar($('#parada-corpo'), el('p', { class: `importancia ${t.importancia}` }, `Importância ${IMPORTANCIA[t.importancia]}`), el('p', { class: 'oque' }, t.titulo),
      item.hora ? el('p', { class: 'quando' }, item.hora) : null, prazoDe(item), linhaDeTexto(nomeDe(t), notasDe(item)),
      t.tipo === 'recorrente' ? el('p', { class: 'ajuda' }, `Repete ${repeticao(t)}. A resposta vale só para hoje.`) : null);
    trocar($('#parada-botoes'), mudando ? escolherOutroDia(t, (data) => responder(() => mudar(data))()) : [
      cobranca ? el('button', { type: 'button', class: 'principal', onclick: () => abrirCobrar(t, true) }, 'Cobrar agora')
        : el('button', { type: 'button', class: 'principal', onclick: responder(() => marcar(t, hoje, true)) }, 'Fiz'),
      el('div', { class: 'acoes' },
        t.tipo === 'recorrente' ? null : el('button', { type: 'button', onclick: () => { mudandoDia = t.id; desenharParada(); } }, 'Mudar o dia'),
        el('button', { type: 'button', onclick: responder(() => eliminar(t, hoje)) }, 'Não vou fazer')),
      el('button', { type: 'button', class: 'simples', onclick: responder(() => Dados.gravar([vistaNaParada([t.id])])) }, 'Ainda não'),
    ]);
    if (!$('#parada').open) $('#parada').showModal();
    $('#parada-nome').focus();
    pintarTela();
  }
  function pintarTela() { // por cima do bloqueio, a cor da importância toma a tela toda
    if (Dados.resposta) Dados.pintar(COR_DA_TELA[$('#parada .janela').className.split(' ')[1]] || '#ffffff');
  }
  function escolherOutroDia(t, mudar) { // já vem com o próximo dia que conta
    const aviso = el('p', { class: 'ajuda', role: 'status' });
    const botao = el('button', { type: 'button', class: 'principal', onclick: () => mudar(campo.value) });
    const campo = el('input', { type: 'date', min: R.somarDias(hoje, 1) });
    const conferir = () => {
      const vale = campo.value > hoje;
      botao.disabled = !vale;
      botao.textContent = vale ? `Mudar para ${relativa(R.diaValido(t, campo.value))}` : 'Escolha um dia depois de hoje';
      aviso.textContent = vale ? caiEmFeriado(t, campo.value, 'A tarefa') : '';
    };
    campo.value = R.proximoValido(t, R.somarDias(hoje, 1));
    campo.addEventListener('input', conferir);
    conferir();
    return [el('label', { class: 'horario' }, el('span', null, 'Mudar para o dia'), campo), aviso, botao,
      el('button', { type: 'button', class: 'simples', onclick: () => { mudandoDia = null; desenharParada(); } }, 'Voltar')];
  }
  function desenharFim() {
    if (paradaNaTela === 'fim') return;
    paradaNaTela = 'fim';
    $('#parada .janela').className = 'janela';
    pintarTela();
    $('#parada-conta').textContent = '';
    trocar($('#parada-corpo'), el('p', { class: 'oque' }, 'Tudo respondido'));
    trocar($('#parada-botoes'), el('button', { type: 'button', class: 'principal', onclick: acabouParada }, 'Fechar'));
  }

  // ---- volta sem acúmulo: escolher até 3 do que ficou dos dias anteriores ----
  let escolhidas = new Set();
  let voltaFechada = false; // fechou sem escolher: o chamado continua no alto da lista do Dia
  const diasSemUso = (uso) => { let n = 0; for (let d = R.somarDias(uso, 1); d < hoje; d = R.somarDias(d, 1)) if (R.diaUtil(d)) n++; return n; };
  function chamadoDaVolta() {
    if (!R.emVolta(Dados.listas(), hoje)) return null;
    const n = R.atrasadas(Dados.listas(), hoje).length;
    return el('section', { class: 'chamado' }, el('span', null, `${quantos(n, 'tarefa ficou', 'tarefas ficaram')} dos dias anteriores.`), el('button', { 'data-foco': 'volta', onclick: abrirVolta }, 'Escolher'));
  }
  function abrirVolta() { escolhidas = new Set(); voltaFechada = false; desenharVolta(); }
  const itemGuardado = (t) => { // na volta e nas guardadas
    const item = itemDe(Object.assign({}, t, { guardada: null }));
    return [titulo(t), linhaDeTexto(`era para ${relativa(R.diaValido(t, t.data))}`, nomeDe(t), notasDe(item)), prazoDe(item)];
  };
  const acoesDoGuardado = (t) => [
    el('button', { type: 'button', 'aria-label': `Revisar ${t.titulo}`, onclick: () => abrirFicha(t, hoje) }, 'Revisar'),
    el('button', { type: 'button', 'aria-label': `Eliminar ${t.titulo}`, onclick: () => eliminar(t) }, 'Eliminar')];
  function desenharVolta() {
    const listas = Dados.listas();
    const lista = R.emVolta(listas, hoje) ? R.atrasadas(listas, hoje) : [];
    if (!lista.length) {
      if ($('#volta').open && !podeDesfazer()) $('#volta').close();
      if (!$('#volta').open) return;
    }
    escolhidas = new Set(lista.map((t) => t.id).filter((id) => escolhidas.has(id)));
    const cheia = escolhidas.size >= R.ESCOLHAS;
    $('#volta-texto').textContent = lista.length ? `${quantos(diasSemUso(listas.uso), 'dia útil', 'dias úteis')} sem usar o app. ${lista.length > 1 ? `Destas ${lista.length} tarefas, escolha` : 'Escolha'} até ${R.ESCOLHAS} para hoje. O que você não escolher fica guardado e não toca.` : 'Nada mais ficou dos dias anteriores.';
    const altura = $('#volta .miolo').scrollTop;
    trocar($('#volta-lista'), lista.map((t) => {
      const sim = escolhidas.has(t.id);
      return el('li', { class: sim ? 'escolhida' : '' },
        el('label', null, el('input', { type: 'checkbox', checked: sim, disabled: !sim && cheia, onchange: () => { if (sim) escolhidas.delete(t.id); else escolhidas.add(t.id); desenharVolta(); } }),
          el('span', { class: `caixa-escolha ${t.importancia}` }, icone('visto')), el('span', { class: 'corpo' }, itemGuardado(t))),
        el('div', { class: 'acoes' }, acoesDoGuardado(t)));
    }));
    $('#volta .miolo').scrollTop = altura;
    $('#volta-salvar').textContent = !lista.length ? 'Fechar' : escolhidas.size ? `Ficar com ${escolhidas.size} para hoje` : lista.length > 1 ? 'Guardar todas' : 'Guardar';
    if (!$('#volta').open) { $('#volta').showModal(); $('#volta-nome').focus(); }
  }
  function terminarVolta() {
    const listas = Dados.listas();
    const lista = R.emVolta(listas, hoje) ? R.atrasadas(listas, hoje) : [];
    const n = escolhidas.size;
    const sobra = lista.length - n;
    $('#volta').close();
    if (!lista.length) return;
    recado([n ? `${n} para hoje` : '', sobra ? quantos(sobra, 'guardada', 'guardadas') : ''].filter(Boolean).join(', '));
    Dados.gravar([...lista.map((t) => ({ id: t.id, dados: escolhidas.has(t.id) ? dadosDe(R.mudarDia(t, hoje, hoje)) : Object.assign(dadosDe(t), { guardada: Date.now() }) })),
      { id: 'uso', dados: { k: 'uso', dia: hoje } }]);
  }

  // ---- guardadas: o que ficou de fora na volta ----
  function abrirGuardadas() { desenharGuardadas(true); }
  function desenharGuardadas(abrir) {
    if (!abrir && !$('#guardadas').open) return;
    const lista = Dados.listas().tarefas.filter((t) => t.guardada && !t.concluidaEm).sort((a, b) => b.guardada - a.guardada || (a.criadaEm || 0) - (b.criadaEm || 0));
    const trazer = (t) => { recado('Está na lista de hoje'); Dados.gravar([{ id: t.id, dados: dadosDe(R.mudarDia(t, hoje, hoje)) }]); };
    trocar($('#guardadas-lista'), lista.map((t) => el('li', null, el('div', { class: 'corpo' }, itemGuardado(t)),
      el('div', { class: 'acoes' }, el('button', { type: 'button', 'aria-label': `Trazer para hoje: ${t.titulo}`, onclick: () => trazer(t) }, 'Trazer para hoje'), acoesDoGuardado(t)))));
    $('#guardadas-texto').textContent = lista.length ? 'Não tocam e não aparecem nas paradas nem na lista do Dia.' : 'Nenhuma tarefa guardada.';
    if (!$('#guardadas').open) { $('#guardadas').showModal(); $('#guardadas-nome').focus(); }
  }

  // As janelas abertas também mudam quando chega algo do outro aparelho.
  function desenharJanelas() {
    if (paradaEspera && parada && !$('dialog[open]') && !$('#anotar-texto').value) paradaEspera = false;
    desenharParada();
    const cobrada = cobrando && achar(cobrando.t.id);
    if ($('#cobrar').open && (!cobrada || cobrada.concluidaEm)) $('#cobrar').close(); // resolvida no outro aparelho
    if (Dados.resposta) return;
    const volta = R.emVolta(Dados.listas(), hoje);
    if (!volta) voltaFechada = false; // vale para a próxima vez
    if ($('#volta').open || (volta && !voltaFechada && !$('dialog[open]'))) desenharVolta();
    desenharGuardadas();
    desenharAnotada();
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
    const dele = Dados.listas().tarefas.filter((t) => t.responsavel === pessoaEditada.id && !t.concluidaEm); // o que a pessoa concluiu continua dela no Desempenho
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
      const toque = (qual, nome, padrao, depois) => {
        const escolhido = Dados.toques[qual];
        return el('section', null, el('h3', null, nome), el('p', { class: 'ajuda' }, escolhido ? escolhido.nome : padrao),
          el('div', { class: 'acoes' },
            el('button', { onclick: () => Dados.trocarToque(qual) }, 'Trocar'),
            el('button', { onclick: () => { Dados.testarAlarme(qual); $('#ajustes').close(); recado('Toca em 10 segundos. Bloqueie o celular.'); } }, 'Testar'),
            escolhido ? el('button', { 'aria-label': 'Voltar ao som padrão', onclick: () => { Dados.toquePadrao(qual); desenharAjustes(); } }, 'Padrão') : null), depois);
      };
      secoes.push(toque('reuniao', 'Toque da reunião', 'Sino do app'),
        toque('importante', 'Toque da tarefa importante', 'Som de alarme do celular', el('p', { class: 'ajuda' }, 'Toca a de importância alta com horário. As outras esperam as paradas das 8h, 13h e 17h, que fazem uma vez o som de notificação do celular.')),
        el('section', null, el('h3', null, 'Atalho para anotar'),
          el('p', { class: 'ajuda' }, Dados.temAtalho ? 'O atalho Anotar está na tela inicial do celular.' : 'Põe na tela inicial do celular o atalho Anotar, que abre direto no campo de escrever.'),
          Dados.temAtalho ? null : el('button', { onclick: () => Dados.criarAtalho() }, 'Pôr na tela inicial')),
        el('section', null, el('h3', null, 'Resumo da manhã'),
          el('p', { class: 'ajuda' }, 'Uma notificação com as reuniões e tarefas do dia. Deixe vazio para não receber.'),
          el('label', { class: 'campo' }, 'Horário', campo)));
    } else if ('Notification' in window && 'serviceWorker' in navigator) {
      const barrado = Notification.permission === 'denied';
      secoes.push(el('section', null, el('h3', null, 'Avisos neste navegador'),
        el('p', { class: 'ajuda' }, barrado
          ? 'O navegador está bloqueando as notificações desta página. Libere no cadeado ao lado do endereço.'
          : 'Reunião e tarefa importante com horário avisam 15 e 5 minutos antes e na hora. As outras esperam as paradas das 8h, 13h e 17h. Vale com esta página aberta; com ela fechada, quem avisa é o celular.'),
        barrado ? null : el('div', { class: 'alternar', role: 'group', 'aria-label': 'Avisos' }, [['sim', 'Com som'], ['mudo', 'Sem som'], ['nao', 'Desligados']]
          .map(([valor, texto]) => el('button', { 'aria-pressed': String(valor === avisosLigados()), onclick: () => ligarAvisos(valor) }, texto)))),
      el('section', null, el('h3', null, 'Toques'),
        el('p', { class: 'ajuda' }, 'Reunião e tarefa importante tocam por 20 segundos, cada uma com o seu som. A parada faz um som curto.'),
        el('div', { class: 'acoes' }, el('button', { onclick: () => tocar('reuniao') }, 'Ouvir reunião'), el('button', { onclick: () => tocar('importante') }, 'Ouvir importante'))));
    }
    secoes.push(
      el('section', null, el('h3', null, 'Sincronização'),
        el('p', { class: 'ajuda' }, textoSincronia()),
        Dados.nativo ? el('p', { class: 'ajuda' }, Dados.chamado === 'ok' ? 'O que você anota no computador chega aqui em segundos, com o app fechado.'
          : `O computador ainda não consegue chamar este celular (${Dados.chamado}). Com o app fechado, as novidades chegam a cada 15 minutos.`) : null,
        el('button', { onclick: () => Dados.sincronizar() }, 'Sincronizar agora')),
      el('section', null, el('h3', null, `Usuário ${Dados.usuario || ''}`),
        saindo ? el('p', { class: 'ajuda' }, Dados.faltaEnviar
          ? 'Há anotações que ainda não foram sincronizadas. Se sair agora, elas se perdem.'
          : 'As anotações saem deste aparelho e continuam guardadas no banco.') : null,
        el('div', { class: 'acoes' },
          el('button', { onclick: () => { if (saindo) { $('#ajustes').close(); Dados.sair(); } else { saindo = true; desenharAjustes(); } } }, saindo ? 'Sair mesmo assim' : 'Sair'),
          saindo ? el('button', { onclick: () => { saindo = false; desenharAjustes(); } }, 'Ficar') : null),
        Dados.nativo ? el('p', { class: 'ajuda' }, `Versão ${Dados.versao}`) : null),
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
  const TOCA_POR = 20000;
  let avisadoAte = Date.now();
  const sonecas = {};
  // Aberta em mais de uma aba, só uma avisa. Segurar a trava também impede o navegador de congelar a aba escondida.
  let avisaAqui = !navigator.locks;
  if (!Dados.nativo && navigator.locks) navigator.locks.request('avisos', () => { avisaAqui = true; return new Promise(() => {}); });

  const avisosLigados = () => (Notification.permission === 'granted' && lembrar('avisos')) || 'nao'; // sim | mudo | nao
  async function ligarAvisos(como) {
    if (como !== 'nao' && (await Notification.requestPermission()) !== 'granted') { desenharAjustes(); return; }
    lembrar('avisos', como);
    avisadoAte = Date.now();
    desenharAjustes();
  }

  let som = null;
  let fimDoSom;
  function calar() {
    clearTimeout(fimDoSom);
    if (som) som.pause();
  }
  // Devolve false se o navegador não deixou: ele só toca em página que já recebeu um clique.
  async function tocar(qual) {
    calar();
    som = new Audio(`sons/${qual}.ogg`);
    som.loop = qual !== 'rapido';
    fimDoSom = setTimeout(calar, TOCA_POR);
    try { await som.play(); return true; } catch (e) { return false; }
  }

  async function avisarNoNavegador() {
    if (Dados.nativo || !Dados.dentro || !('Notification' in window)) return;
    const agora = Date.now();
    const de = Math.max(avisadoAte, agora - 20 * R.MINUTO);
    avisadoAte = agora;
    const como = avisosLigados();
    if (!avisaAqui || como === 'nao') return;
    const por = {};
    R.avisosEntre(Dados.listas(), de, agora).filter((a) => a.evento > agora - 10 * R.MINUTO).forEach((a) => { por[a.id] = a; });
    for (const [id, s] of Object.entries(sonecas)) {
      if (s.quando > agora) delete por[id];
      else { delete sonecas[id]; if (pendente(id, s.aviso.dia)) por[id] = s.aviso; }
    }
    const avisos = Object.values(por);
    const chegou = R.paradasEntre(Dados.listas(), de, agora).pop();
    if (!avisos.length && !chegou) return;
    const toques = avisos.map((a) => R.toqueDe(achar(a.id))).concat(chegou ? 'rapido' : []);
    const tocou = como === 'sim' && await tocar(['reuniao', 'importante', 'rapido'].find((x) => toques.includes(x)));
    const naPagina = document.hasFocus(); // com a página em uso, a janela da parada já basta
    if (chegou) { if (chegou.tipo === 'volta') abrirVolta(); else abrirParada(chegou); }
    const registro = await navigator.serviceWorker.getRegistration();
    if (!registro) return;
    const mostrar = (titulo, texto, tag, dados, acoes) => registro.showNotification(titulo, {
      body: texto, tag, renotify: true, requireInteraction: true, silent: tocou || como === 'mudo',
      icon: 'icones/icone-192.png', badge: 'icones/aviso-96.png', data: Object.assign({ avisado: agora }, dados), actions: acoes.map(([action, title]) => ({ action, title })),
    });
    if (chegou && !naPagina) {
      const nomes = chegou.ids.map((id) => achar(id).titulo);
      if (chegou.tipo === 'volta') mostrar('Escolha o que fica para hoje', `${quantos(nomes.length, 'tarefa ficou', 'tarefas ficaram')} dos dias anteriores.`, 'parada', Object.assign({ abre: 'escolher' }, chegou), [['escolher', 'Escolher']]);
      else mostrar(`Parada ${daParada(chegou.hora)}`, `${quantos(nomes.length, 'tarefa', 'tarefas')}: ${juntar(nomes)}`, 'parada', Object.assign({ abre: 'responder' }, chegou), [['responder', 'Responder']]);
    }
    for (const a of avisos) {
      const t = achar(a.id);
      const link = R.lerLink(t.link);
      mostrar(`${t.k === 'reuniao' ? '🟣' : SINAL[t.importancia]} ${t.titulo}`, R.textoAviso(a, agora) + (nomeDe(t) ? `. Responsável: ${nomeDe(t)}` : ''), a.id, Object.assign({ link }, a),
        [link ? ['entrar', 'Entrar'] : R.ehCobranca(t) ? ['cobrar', 'Cobrar agora'] : ['concluir', 'Concluir'], ['adiar', 'Adiar 10 min']]);
    }
  }
  function pendente(id, data) {
    const t = achar(id);
    return !!t && (t.tipo === 'pontual' ? !t.concluidaEm : !Dados.listas().feitas.has(R.idFeita(id, data)));
  }
  const NA_PAGINA = ['responder', 'escolher', 'cobrar']; // estas respostas abrem uma janela aqui
  function acaoDaNotificacao(acao, aviso) {
    if (aviso.ids) { // parada ou volta
      if (acao === 'responder') abrirParada(aviso);
      if (acao === 'escolher') abrirVolta();
      if (acao === 'fechar' && aviso.tipo === 'parada') { if (!parada) parada = aviso; fecharParada(); }
      return;
    }
    if (!pendente(aviso.id, aviso.dia)) return;
    const t = achar(aviso.id);
    if (acao === 'concluir' || acao === 'entrar') marcar(t, aviso.dia, true);
    if (acao === 'cobrar') { $$('dialog[open]').forEach((d) => d.close()); abrirCobrar(t); }
    if (acao === 'adiar') sonecas[aviso.id] = { quando: Date.now() + 10 * R.MINUTO, aviso };
  }
  // O que foi respondido no celular sai também das notificações daqui.
  async function limparNotificacoes() {
    if (Dados.nativo || !Dados.dentro || !('Notification' in window) || Notification.permission !== 'granted') return;
    const registro = await navigator.serviceWorker.getRegistration();
    const listas = Dados.listas();
    const resolvido = ({ ids, tipo, id, dia: data, hora, avisado }) => (ids ? (tipo === 'volta' ? !R.emVolta(listas, hoje) : !R.faltaNaParada(listas, { dia: data, hora, ids }, hoje).length)
      : !pendente(id, data) || achar(id).em > avisado);
    for (const n of registro ? await registro.getNotifications() : []) if (n.data && resolvido(n.data)) n.close();
  }

  // ---- ligar tudo ----
  $$('.abas [data-tela]').forEach((b) => b.addEventListener('click', () => {
    doComeco = tela === b.dataset.tela;
    tela = b.dataset.tela;
    irParaHoje();
  }));
  $('#anotar').addEventListener('submit', anotar);
  $$('[data-fecha]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  $$('dialog').forEach((d) => d.addEventListener('close', () => { if (d.contains($('#recado'))) document.body.append($('#recado')); }));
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
    if (dedo.matches) ev.target.blur();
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
  $('#cobrar-concluido').addEventListener('click', concluirCobranca);
  $('#cobrar-novo').addEventListener('click', () => pedirPrazo(true));
  $('#cobrar-voltar').addEventListener('click', () => pedirPrazo(false));
  $('#c-data').addEventListener('input', (ev) => { $('#cobrar-aviso').textContent = caiEmFeriado(cobrando.t, ev.target.value, 'O prazo'); });
  $('#cobrar').addEventListener('close', () => { if (Dados.resposta && !parada) Dados.fecharResposta(); });
  $('#parada').addEventListener('close', fecharParada);
  $('#volta').addEventListener('close', () => { voltaFechada = true; desenhar(); });
  $('#volta-salvar').addEventListener('click', terminarVolta);
  $('#form-pessoa').addEventListener('submit', salvarPessoa);
  $('#pessoa-excluir').addEventListener('click', confirmarPessoa);
  $('#pessoa-excluir-sim').addEventListener('click', excluirPessoa);
  $('#pessoa-excluir-nao').addEventListener('click', () => { $('#pessoa-confirmar').hidden = true; $('#pessoa-excluir').hidden = false; $('#pessoa-excluir').focus(); });
  $('#form-entrada').addEventListener('submit', abrirAcesso);
  $('#entrada-mostrar').addEventListener('change', (ev) => { $('#entrada-senha').type = ev.target.checked ? 'text' : 'password'; });

  // No celular, arrastar para o lado troca de dia ou de semana.
  let toque = null;
  $('#conteudo').addEventListener('touchstart', (ev) => {
    toque = ev.touches.length === 1 && (tela === 'dia' || tela === 'semana') ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY } : null;
  }, { passive: true });
  $('#conteudo').addEventListener('touchend', (ev) => {
    if (!toque) return;
    const x = ev.changedTouches[0].clientX - toque.x;
    const y = ev.changedTouches[0].clientY - toque.y;
    toque = null;
    if (Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(y)) andar(x < 0 ? 1 : -1);
  });

  // Botão voltar do Android: fecha o que está aberto ou volta para o dia de hoje; senão, sai do app.
  window.voltar = () => {
    const aberta = $$('dialog[open]').pop(); // a de cima
    if (aberta) { aberta.close(); return true; }
    if (anotada) { fecharAnotada(); return true; }
    if (Dados.dentro && (tela !== 'dia' || dia !== hoje)) { tela = 'dia'; irParaHoje(); return true; }
    return false;
  };

  // Tocar ou digitar é usar o app; a página aberta sem ninguém mexer, não. Espera um pouco para não atrapalhar o toque.
  let mexeu;
  ['pointerdown', 'keydown'].forEach((x) => window.addEventListener(x, () => { clearTimeout(mexeu); mexeu = setTimeout(() => { if (Dados.dentro) Dados.usou(); }, 1500); }, true));

  // O atalho Anotar do celular e o aviso das 8h de quem ficou dias sem usar.
  window.anotarAgora = () => { $$('dialog[open]').forEach((d) => d.close()); tela = 'dia'; irParaHoje(); $('#anotar-texto').focus(); };
  window.escolherAgora = () => { if (Dados.dentro) abrirVolta(); };

  if (Dados.resposta) document.documentElement.classList.add('resposta', Dados.resposta.cobrar ? 'so-cobrar' : 'so-parada');
  Dados.aoMudar(() => { desenhar(); limparNotificacoes(); });
  Dados.iniciar();
  desenhar();
  if (Dados.resposta) {
    const t = Dados.resposta.cobrar && achar(Dados.resposta.cobrar);
    if (Dados.resposta.parada) abrirParada(Dados.resposta.parada);
    else if (t && !t.concluidaEm) abrirCobrar(t);
    else Dados.fecharResposta();
  }

  // O relógio da tela: apaga a reunião que acabou, vira o dia e, no navegador, solta os avisos.
  let minuto = R.horaDe(Date.now());
  const passarTempo = () => {
    avisarNoNavegador();
    if (paradaEspera && Dados.dentro) desenharJanelas();
    const m = R.horaDe(Date.now());
    if (m !== minuto) { minuto = m; if (Dados.dentro) desenhar(); }
  };
  if (Dados.nativo) setInterval(passarTempo, 10000);
  else new Worker('relogio.js').onmessage = passarTempo;

  if (!Dados.nativo && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    // Versão nova do app: recarrega sozinho, menos no meio de uma anotação. A página pode ficar aberta o dia todo.
    let jaTinha = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (jaTinha && !$('dialog[open]')) location.reload();
      jaTinha = true;
    });
    navigator.serviceWorker.register('sw.js').then((r) => setInterval(() => r.update().catch(() => {}), 3600000));
    navigator.serviceWorker.addEventListener('message', (ev) => { calar(); if (avisaAqui || NA_PAGINA.includes(ev.data.acao)) acaoDaNotificacao(ev.data.acao, ev.data.aviso); });
    ['pointerdown', 'keydown', 'focus'].forEach((x) => window.addEventListener(x, calar)); // mexeu na página: já viu
    const m = location.hash.match(/^#acao=(concluir|adiar|responder|escolher|cobrar)&aviso=(.+)$/); // notificação clicada com a página fechada
    if (m) {
      history.replaceState(null, '', location.pathname);
      try { acaoDaNotificacao(m[1], JSON.parse(decodeURIComponent(m[2]))); } catch (e) { /* endereço estragado: ignora */ }
    }
  }
})();
