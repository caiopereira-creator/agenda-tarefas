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
  let tela = 'dia'; // dia | semana | recorrentes | responsaveis
  let dia = hoje; // o dia à mostra na tela Dia
  let diaDaSemana = hoje; // um dia da semana à mostra na tela Semana
  let soReunioes = lembrar('so-reunioes') === 'sim';
  let categoria = 'tudo'; // o filtro da tela Recorrentes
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
  const maiuscula = (s) => s && s[0].toUpperCase() + s.slice(1);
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

  let apagarRecado;
  window.recadoDoAndroid = recado;
  function recado(texto) {
    const r = $('#recado');
    r.textContent = texto;
    r.classList.add('aparece');
    clearTimeout(apagarRecado);
    apagarRecado = setTimeout(() => r.classList.remove('aparece'), 3500);
  }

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
  const notasDe = (item) => [
    item.adiada && !item.feita ? `adiada ${vezes(item.adiada)}` : '',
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

  // Cobrei aparece no que depende de outra pessoa. Nas outras tarefas ele fica dentro da ficha.
  function botaoCobrei(item) {
    const { t } = item;
    if (item.reuniao || t.tipo !== 'pontual' || item.feita || !(t.responsavel || t.prazoData || t.cobrada)) return null;
    return el('button', { class: 'cobrei', 'data-foco': `b|${t.id}`, 'aria-label': `Cobrei ${t.titulo}`, onclick: () => abrirCobrar(t) }, 'Cobrei');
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
  const acaoDe = (item) => (item.reuniao ? botaoEntrar(item.t, item.dia) : botaoCobrei(item));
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
    if (!grande.matches) {
      return el('li', { class: classes('linha', item) }, marca(item),
        botaoAbrir(item, titulo(t), linhaDeTexto(horario(item), item.reuniao ? ondeFica(t) : nomeDe(t), notasDe(item)), prazoDe(item)), acaoDe(item));
    }
    return el('li', { class: classes('linha', item) }, marca(item), el('span', { class: 'hora' }, horario(item)), botaoAbrir(item, titulo(t)),
      el('span', { class: 'dono' }, nomeDe(t)), el('span', { class: 'notas' }, prazoDe(item), linhaDeTexto(item.reuniao ? ondeFica(t) : '', notasDe(item))), acaoDe(item));
  }
  function telaDia() {
    const itens = R.agendaDoDia(Dados.listas(), dia, hoje);
    const abertos = itens.filter((i) => !i.feita);
    const grupo = (nome, lista) => (lista.length ? el('section', null, el('h2', null, nome), el('ul', null, lista.map(linhaDoDia))) : null);
    const folga = R.feriado(dia);
    const nada = () => (folga ? vazio(`Feriado: ${folga}`, dia < hoje ? '' : `As tarefas da Sirtec ficam para ${relativa(R.diaValido({}, dia))}.`)
      : vazio(dia === hoje ? 'Nada marcado para hoje' : 'Nada marcado neste dia'));
    return el('div', { class: 'rolagem', 'data-chave': `dia|${dia}` }, faltaLiberar(),
      el('div', { class: 'folha-do-dia' }, itens.length ? oFeriado(dia) : nada(),
        grupo('Com horário', abertos.filter((i) => i.hora)), grupo('Sem horário', abertos.filter((i) => !i.hora)), grupo('Feitas', itens.filter((i) => i.feita))));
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
    const { tarefas, feitas } = Dados.listas();
    const todas = tarefas.filter(R.repete);
    const misturadas = new Set(todas.map((t) => t.categoria)).size > 1;
    if (!misturadas) categoria = 'tudo';
    const lista = todas.filter((t) => categoria === 'tudo' || t.categoria === categoria).sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99') || a.titulo.localeCompare(b.titulo));
    if (!lista.length) return vazio('Nenhuma tarefa recorrente', 'Ao anotar uma tarefa, escolha Repete.');
    return [
      misturadas ? el('div', { class: 'filtros' }, alternar('Mostrar', [['tudo', 'Tudo'], ['sirtec', 'Sirtec'], ['pessoal', 'Pessoal']], categoria, (v) => { categoria = v; })) : null,
      el('div', { class: 'rolagem', 'data-chave': 'recorrentes' }, el('ul', { class: 'recorrentes' }, lista.map((t) => el('li', { class: 'linha' }, el('span', { class: `bolinha ${t.importancia}` }),
        el('button', { class: 'corpo', 'data-foco': `r|${t.id}`, onclick: () => abrirFicha(t) }, titulo(t), linhaDeTexto(t.hora ? `${repeticao(t)} às ${t.hora}` : repeticao(t), nomeDe(t), notasDe({ t }))),
        el('ul', { class: 'historico', 'aria-label': 'Últimas vezes' }, R.ultimasOcorrencias(t, feitas, hoje, 7).map((o) => {
          const curta = partes(o.dia).curta;
          const estado = o.feita ? 'feita' : o.dia === hoje ? 'falta fazer hoje' : 'não feita';
          return el('li', { class: o.feita ? 'sim' : o.dia === hoje ? 'falta' : 'nao', title: `${curta}: ${estado}`, 'aria-label': `${curta}: ${estado}` },
            el('b', null, o.feita ? icone('visto') : o.dia === hoje ? null : icone('fechar')), t.frequencia === 'mensal' ? curta : String(Number(o.dia.slice(8))));
        })))))),
    ];
  }

  // Quem está devendo vem primeiro: a tarefa passou do prazo ou, sem prazo, do dia e horário dela.
  function telaResponsaveis() {
    const listas = Dados.listas();
    const por = R.abertasPorPessoa(listas);
    const agora = R.horaDe(Date.now());
    const contar = (n, um, varios) => `${n} ${n === 1 ? um : varios}`;
    const quantas = (n) => contar(n, 'tarefa', 'tarefas');
    const itemDe = (t) => {
      const s = t.tipo === 'pontual' ? R.situacao(t, hoje) : { data: hoje, adiada: 0 };
      return { t, dia: s.data, hora: t.hora || null, feita: false, adiada: s.adiada, desde: t.responsavel ? R.devendoDesde(t, hoje, agora, listas.feitas) : null, cobrancas: R.vezesCobrada(t) };
    };
    const ordem = (i) => (i.desde ? `0${i.desde}` : `1${i.dia}`) + (i.hora || '99');
    const resumir = (id, pessoa) => {
      const itens = por[id].map(itemDe).sort((a, b) => (ordem(a) < ordem(b) ? -1 : 1));
      return { id, pessoa, itens, devendo: itens.filter((i) => i.desde).length, cobrancas: itens.reduce((n, i) => n + i.cobrancas, 0) };
    };
    const tarefa = (i) => el('li', { class: 'linha' }, el('span', { class: `bolinha ${i.t.importancia}` }),
      el('button', { class: 'corpo', 'data-foco': `c|${i.t.id}`, onclick: () => abrirFicha(i.t, i.t.tipo === 'pontual' ? i.dia : null) },
        titulo(i.t), linhaDeTexto(i.t.tipo === 'recorrente' ? repeticao(i.t) + (i.hora ? ` às ${i.hora}` : '') : comHora(i.dia, i.hora), notasDe(i), i.cobrancas ? `cobrada ${vezes(i.cobrancas)}` : ''),
        i.desde ? el('strong', { class: 'venceu' }, `Devendo desde ${relativa(i.desde)}`) : prazoDe(i)),
      botaoCobrei(i));
    const cartao = ({ id, pessoa, itens, devendo, cobrancas }) => {
      const aberta = pessoaAberta === id;
      return el('li', { class: `pessoa${pessoa ? '' : ' ninguem'}` },
        el('button', { class: 'cabeca', 'aria-expanded': String(aberta), 'data-foco': `p|${id}`, onclick: () => { pessoaAberta = aberta ? null : id; desenhar(); } },
          el('span', { class: 'nome' }, el('span', { class: 'titulo' }, pessoa ? pessoa.nome : 'Sem responsável'),
            pessoa ? linhaDeTexto(devendo ? quantas(itens.length) : '', cobrancas ? contar(cobrancas, 'cobrança', 'cobranças') : '') : null),
          el('span', { class: `quantas${devendo ? ' devendo' : ''}` }, devendo ? `${devendo} devendo` : quantas(itens.length)), icone('abre')),
        aberta ? el('div', { class: 'aberta' }, itens.length ? el('ul', null, itens.map(tarefa)) : el('p', { class: 'nada' }, 'Nenhuma tarefa em aberto.'),
          pessoa ? el('button', { class: 'editar', 'data-foco': `x|${id}`, onclick: () => abrirPessoa(pessoa) }, 'Editar nome ou excluir') : null) : null);
    };
    const todos = listas.pessoas.map((p) => resumir(p.id, p));
    const grupo = (nome, lista) => (lista.length ? el('section', null, nome ? el('h2', null, nome) : null, el('ul', null, lista.map(cartao))) : null);
    return el('div', { class: 'rolagem', 'data-chave': 'responsaveis' },
      el('button', { class: 'cadastrar', 'data-foco': 'cadastrar', onclick: () => abrirPessoa(null) }, icone('mais'), 'Cadastrar responsável'),
      todos.length || por[''].length ? el('div', { class: 'pessoas' },
        grupo('Devendo', todos.filter((x) => x.devendo).sort((a, b) => b.devendo - a.devendo)), grupo('Em dia', todos.filter((x) => !x.devendo)), grupo('', por[''].length ? [resumir('', null)] : []))
        : vazio('Nenhum responsável cadastrado', 'Cadastre as pessoas para escolher o nome delas nas tarefas.'));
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

    const problema = Dados.situacao === 'sem_internet' || Dados.situacao === 'erro';
    $('#sincronia').hidden = !problema;
    $('#sincronia').textContent = problema ? textoSincronia() : '';
    if ($('#ajustes').open) desenharAjustes();

    const { tarefas, reunioes, pessoas, feitas } = Dados.listas();
    const novo = JSON.stringify([tela, dia, semanaDe(diaDaSemana)[0], soReunioes, categoria, pessoaAberta, grande.matches, Dados.permissoes, [...jaAbriu], R.horaDe(Date.now()), hoje, tarefas, reunioes, pessoas, [...feitas]]);
    if (novo === desenhado && !doComeco) return;
    desenhado = novo;

    const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.foco : null;
    const alturas = {};
    $$('[data-chave]').forEach((n) => { alturas[n.dataset.chave] = n.scrollTop; });

    const semana = semanaDe(diaDaSemana);
    const seta = (n, nome, qual) => el('button', { class: 'so-icone', 'aria-label': nome, 'data-foco': `s|${n}`, onclick: () => andar(n) }, icone(qual));
    const TELAS = {
      dia: () => [tituloDoDia(dia), [seta(-1, 'Dia anterior', 'antes'), seta(1, 'Próximo dia', 'depois')], dia !== hoje, [grande.matches || dia === hoje ? null : el('div', { class: 'filtros' }, botaoHoje()), telaDia()]],
      semana: () => [tituloDaSemana(semana), [seta(-1, 'Semana anterior', 'antes'), seta(1, 'Próxima semana', 'depois')], !semana.includes(hoje), telaSemana(semana)],
      recorrentes: () => ['Recorrentes', null, false, telaRecorrentes()],
      responsaveis: () => ['Responsáveis', null, false, telaResponsaveis()],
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

  // ---- anotar: abre a ficha já começada. O texto só sai do campo depois de salvar. ----
  function anotar(ev) {
    ev.preventDefault();
    const campo = $('#anotar-texto');
    if (dedo.matches) campo.blur(); // senão o teclado volta quando a ficha fecha
    abrirFicha(null, null, R.lerAnotacao(campo.value));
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

    const pontual = !reuniao && frequencia === 'nao';
    const t = { categoria: $('#f-categoria').value };
    $('#ficha-avisos').textContent = [pontual && caiEmFeriado(t, $('#f-data').value, 'A tarefa'), pontual && caiEmFeriado(t, $('#f-prazo-data').value, 'O prazo'), quandoToca(link)].filter(Boolean).join(' ');
  }
  // "Toca hoje às 15:24, às 15:34 e às 15:39." Usa a mesma regra do alarme: só entra o que ainda vai tocar.
  function quandoToca(link) {
    const reuniao = ehReuniao();
    const agora = Date.now();
    const data = $('#f-data').value;
    const frequencia = $('#f-frequencia').value;
    const pontual = !reuniao && frequencia === 'nao';
    const prazoHora = (pontual && $('#f-prazo-hora').value) || null;
    const t = {
      id: 'ficha', k: reuniao ? 'reuniao' : 'tarefa', tipo: pontual ? 'pontual' : 'recorrente', em: agora, data, hora: $('#f-hora').value || null, categoria: $('#f-categoria').value,
      frequencia: frequencia === 'nao' ? null : frequencia, diasSemana: $$('#ficha [name=dia]:checked').map((c) => Number(c.value)), diaMes: Number($('#f-dia-mes').value) || 1,
      prazoData: (pontual && ($('#f-prazo-data').value || (prazoHora && data))) || null, prazoHora,
    };
    if (!data) return '';
    const ultima = [data, t.prazoData || data, hoje].sort().pop();
    const avisos = R.avisosEntre({ tarefas: reuniao ? [] : [t], reunioes: reuniao ? [t] : [], feitas: new Set() }, agora, R.instante(ultima, '23:59') + 45 * 24 * 60 * R.MINUTO);
    const doPrazo = avisos.filter((a) => a.tipo.startsWith('prazo'));
    const dela = avisos.filter((a) => !doPrazo.includes(a));
    const passou = pontual && !t.hora && dela.length && dela[0].dia > R.diaValido(t, data); // anotada para hoje depois das 8
    const frase = (comeco, lista, fim) => (lista.length ? `${comeco} ${t.frequencia ? '' : `${relativa(lista[0].dia)} `}${juntar(lista.filter((a) => a.evento === lista[0].evento).map((a) => `às ${R.horaDe(a.instante)}`))}${fim}.` : '');
    return [frase(passou ? 'Se não for concluída antes, toca' : 'Toca', dela, link ? ', com o botão Entrar' : ''), frase(dela.length ? 'No prazo, toca' : 'Toca', doPrazo, '')].filter(Boolean).join(' ');
  }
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
      t.tipo === 'pontual' && !feita ? el('button', { type: 'button', onclick: fechar(() => abrirCobrar(t)) }, 'Cobrei') : null,
    ];
  }

  function abrirFicha(t, data, comeco) {
    editando = t || null;
    const novo = !t;
    const base = t || Object.assign({ importancia: 'media', categoria: lembrar('ultima-categoria') || 'sirtec' }, comeco);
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
    escolherDia(novo ? (tela === 'dia' && dia > hoje ? dia : hoje) : t.k === 'tarefa' && t.tipo === 'pontual' ? R.situacao(t, hoje).data : t.data);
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
      ['prazoData', 'prazoHora', 'cobrada', 'cobrancas', 'devendoDesde', 'adiada', 'concluidaEm'].forEach((c) => { delete d[c]; });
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
      // Passou para outra pessoa: as cobranças e o atraso eram de quem estava antes.
      if (d.tipo === 'pontual' && editando && editando.responsavel && editando.responsavel !== pessoa.id) Object.assign(d, { cobrancas: 0, devendoDesde: null });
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
    $('#cobrar-aviso').textContent = caiEmFeriado(t, $('#c-data').value, 'A cobrança');
    $('#cobrar').showModal();
    $(prazoValido ? '#form-cobrar .principal' : '#c-hora').focus();
  }
  function salvarCobrar(ev) {
    ev.preventDefault();
    const t = achar(cobrando.id) || cobrando;
    const agora = R.horaDe(Date.now());
    const data = $('#c-data').value && R.diaValido(t, $('#c-data').value);
    const hora = $('#c-hora').value;
    const erro = (texto, campo) => { $('#cobrar-erro').textContent = texto; $(campo).focus(); };
    if (!data) return erro('Escolha o dia para cobrar de novo.', '#c-data');
    if (data < hoje) return erro('Esse dia já passou.', '#c-data');
    if (data === hoje && !hora) return erro('Para cobrar hoje de novo, escolha o horário.', '#c-hora');
    if (data === hoje && hora <= agora) return erro('Esse horário já passou.', '#c-hora');
    $('#cobrar').close();
    Dados.gravar([{ id: t.id, dados: dadosDe(R.cobrar(t, hoje, agora, data, hora)) }]);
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
      const toque = (qual, nome, padrao, depois) => {
        const escolhido = Dados.toques[qual];
        return el('section', null, el('h3', null, nome), el('p', { class: 'ajuda' }, escolhido ? escolhido.nome : padrao),
          el('div', { class: 'acoes' },
            el('button', { onclick: () => Dados.trocarToque(qual) }, 'Trocar'),
            el('button', { onclick: () => { Dados.testarAlarme(qual); $('#ajustes').close(); recado('Toca em 10 segundos. Bloqueie o celular.'); } }, 'Testar'),
            escolhido ? el('button', { 'aria-label': 'Voltar ao som padrão', onclick: () => { Dados.toquePadrao(qual); desenharAjustes(); } }, 'Padrão') : null), depois);
      };
      secoes.push(toque('reuniao', 'Toque da reunião', 'Sino do app'),
        toque('importante', 'Toque da tarefa importante', 'Som de alarme do celular', el('p', { class: 'ajuda' }, 'As outras tarefas fazem uma vez o som de notificação do celular.')),
        el('section', null, el('h3', null, 'Resumo da manhã'),
          el('p', { class: 'ajuda' }, 'Uma notificação com as reuniões e tarefas do dia. Deixe vazio para não receber.'),
          el('label', { class: 'campo' }, 'Horário', campo)));
    } else if ('Notification' in window && 'serviceWorker' in navigator) {
      const barrado = Notification.permission === 'denied';
      secoes.push(el('section', null, el('h3', null, 'Avisos neste navegador'),
        el('p', { class: 'ajuda' }, barrado
          ? 'O navegador está bloqueando as notificações desta página. Libere no cadeado ao lado do endereço.'
          : 'Avisa 15 e 5 minutos antes e na hora, enquanto esta página estiver aberta. Com ela fechada, quem avisa é o celular.'),
        barrado ? null : el('div', { class: 'alternar', role: 'group', 'aria-label': 'Avisos' }, [['sim', 'Com som'], ['mudo', 'Sem som'], ['nao', 'Desligados']]
          .map(([valor, texto]) => el('button', { 'aria-pressed': String(valor === avisosLigados()), onclick: () => ligarAvisos(valor) }, texto)))),
      el('section', null, el('h3', null, 'Toques'),
        el('p', { class: 'ajuda' }, 'Reunião e tarefa importante tocam por 20 segundos, cada uma com o seu som. As outras fazem um som curto.'),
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
    const registro = avisos.length && await navigator.serviceWorker.getRegistration();
    if (!registro) return;
    const toques = avisos.map((a) => R.toqueDe(achar(a.id)));
    const tocou = como === 'sim' && await tocar(['reuniao', 'importante', 'rapido'].find((x) => toques.includes(x)));
    for (const a of avisos) {
      const t = achar(a.id);
      const link = R.lerLink(t.link);
      registro.showNotification(`${t.k === 'reuniao' ? '🟣' : SINAL[t.importancia]} ${t.titulo}`, {
        body: R.textoAviso(a, agora) + (nomeDe(t) ? `. Responsável: ${nomeDe(t)}` : ''), tag: a.id, renotify: true, requireInteraction: R.toqueDe(t) !== 'rapido', silent: tocou || como === 'mudo',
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
    doComeco = tela === b.dataset.tela;
    tela = b.dataset.tela;
    irParaHoje();
  }));
  $('#anotar').addEventListener('submit', anotar);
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
  $('#c-data').addEventListener('input', (ev) => { $('#cobrar-aviso').textContent = caiEmFeriado(cobrando, ev.target.value, 'A cobrança'); });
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
    const aberta = $('dialog[open]');
    if (aberta) { aberta.close(); return true; }
    if (Dados.dentro && (tela !== 'dia' || dia !== hoje)) { tela = 'dia'; irParaHoje(); return true; }
    return false;
  };

  Dados.aoMudar(desenhar);
  Dados.iniciar();
  desenhar();

  // O relógio da tela: apaga a reunião que acabou, vira o dia e, no navegador, solta os avisos.
  let minuto = R.horaDe(Date.now());
  const passarTempo = () => {
    avisarNoNavegador();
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
    navigator.serviceWorker.addEventListener('message', (ev) => { calar(); if (avisaAqui) acaoDaNotificacao(ev.data.acao, ev.data.aviso); });
    ['pointerdown', 'keydown', 'focus'].forEach((x) => window.addEventListener(x, calar)); // mexeu na página: já viu
    const m = location.hash.match(/^#acao=(concluir|adiar)&aviso=(.+)$/); // notificação clicada com a página fechada
    if (m) {
      history.replaceState(null, '', location.pathname);
      try { acaoDaNotificacao(m[1], JSON.parse(decodeURIComponent(m[2]))); } catch (e) { /* endereço estragado: ignora */ }
    }
  }
})();
