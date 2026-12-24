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
  const SOLTAS_NA_SEMANA = 4; // tarefas sem horário que cabem no alto de cada dia

  const grande = window.matchMedia('(min-width: 900px)'); // computador
  let hoje = R.dataDe(Date.now());
  let tela = 'agenda'; // agenda | tarefas | recorrentes | responsaveis
  let visao = lembrar('visao') || (grande.matches ? 'semana' : 'dia');
  let dia = hoje; // dia aberto na agenda
  let categoria = lembrar('categoria') || 'tudo';
  let escondidos = (lembrar('escondidos') || '').split(',').filter(Boolean); // o que foi desmarcado em Mostrar
  let soltasAbertas = false;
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
  function tituloDaSemana(semana, curto) {
    const [a, b] = [partes(semana[0]), partes(semana[6])];
    if (a.mes === b.mes) return `${a.dia} a ${b.dia} ${curto ? b.mes.slice(0, 3) : `de ${b.mes}`}`;
    const semZero = (curta) => curta.split('/').map(Number).join('/');
    return curto ? `${semZero(a.curta)} a ${semZero(b.curta)}` : `${a.dia} de ${a.mes} a ${b.dia} de ${b.mes}`;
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
  // A linha de baixo de uma tarefa ou reunião: "09:00, João, prazo hoje às 16:00". "com" diz o que entra nela.
  function detalhes(item, com) {
    const { t } = item;
    const lista = [];
    const por = (texto, classe) => lista.push([texto, classe]);
    if (item.reuniao) {
      por(`${t.hora} às ${t.fim}`);
      const link = R.lerLink(t.link);
      if (t.local) por(t.local);
      else if (link && !com.apertado) por(R.servicoDoLink(link));
    } else {
      if (com.quando) por(t.tipo === 'recorrente' ? repeticao(t) + (item.hora ? ` às ${item.hora}` : '') : comHora(item.dia, item.hora));
      if (com.hora && item.hora) por(item.hora);
      if (!com.quando && nomeDe(t)) por(nomeDe(t));
      if (com.categoria) por(CATEGORIA[t.categoria]);
      if (com.categoria && t.tipo === 'recorrente') por(repeticao(t));
      if (t.tipo === 'pontual' && !item.feita) {
        const venceu = !!t.prazoData && (t.prazoData < hoje || (t.prazoData === hoje && !!t.prazoHora && t.prazoHora < R.horaDe(Date.now())));
        if (venceu) por(`prazo venceu ${comHora(t.prazoData, t.prazoHora)}`, 'venceu');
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
  function botaoEntrar(t, data, soIcone) {
    const link = R.lerLink(t.link);
    if (!link || data < hoje) return null;
    return el('a', {
      class: 'entrar', href: link, target: '_blank', rel: 'noopener noreferrer', 'data-foco': `e|${t.id}|${data}`, 'aria-label': `Entrar em ${t.titulo}`,
      onclick: (ev) => { entrar(t, data); if (Dados.nativo) { ev.preventDefault(); Dados.abrirLink(link); } },
    }, icone('video'), soIcone ? null : el('span', null, 'Entrar'));
  }
  const acabou = (item) => item.reuniao && R.instante(item.dia, item.t.fim) < Date.now();

  function linha(item, com) {
    const { t } = item;
    return el('li', { class: `linha${item.feita ? ' feita' : ''}${acabou(item) ? ' passou' : ''}` },
      com.coluna ? el('span', { class: 'hora' }, item.hora || '') : null,
      item.reuniao ? el('span', { class: 'quadrado' }) : caixinha(item),
      el('button', { class: 'corpo', 'data-foco': `c|${t.id}|${item.dia}`, onclick: () => abrirFicha(t, item.dia) },
        el('span', { class: 'titulo' }, t.titulo), detalhes(item, com)),
      item.reuniao ? botaoEntrar(t, item.dia) : podeCobrar(item) ? botaoCobrei(t) : null);
  }
  const listaDe = (itens, com) => el('ul', { class: 'lista' }, itens.map((i) => linha(i, com)));
  const vazio = (titulo, texto) => el('div', { class: 'vazio' }, el('strong', null, titulo), el('span', null, texto));

  const botaoAjustes = () => el('button', { class: 'so-icone so-celular', 'aria-label': 'Ajustes', 'data-foco': 'ajustes', onclick: abrirAjustes }, icone('ajustes'));
  function alternar(nome, opcoes, atual, escolher) {
    return el('div', { class: 'alternar', role: 'group', 'aria-label': nome }, opcoes.map(([valor, texto]) => el('button', {
      'aria-pressed': String(valor === atual), 'data-foco': `a|${nome}|${valor}`, onclick: () => { escolher(valor); desenhar(); },
    }, texto)));
  }

  // ---- agenda ----
  function visiveis(itens) {
    return grande.matches ? itens.filter((i) => !escondidos.includes(i.reuniao ? 'reunioes' : i.t.categoria)) : itens;
  }
  const itensDo = (data) => visiveis(R.agendaDoDia(Dados.listas(), data, hoje));
  function irPara(data) { dia = data; soltasAbertas = false; desenhar(); }
  function andar(n) { irPara(R.somarDias(dia, n * (visao === 'dia' ? 1 : 7))); }

  function topoAgenda() {
    const semana = semanaDe(dia);
    const p = partes(dia);
    const ehDia = visao === 'dia';
    const seta = (n, nome, nomeIcone) => el('button', { class: 'so-icone', 'aria-label': nome, 'data-foco': `s|${n}`, onclick: () => andar(n) }, icone(nomeIcone));
    const setaAntes = seta(-1, ehDia ? 'Dia anterior' : 'Semana anterior', 'antes');
    const setaDepois = seta(1, ehDia ? 'Próximo dia' : 'Próxima semana', 'depois');
    const longe = ehDia ? dia !== hoje : !semana.includes(hoje);
    const botaoHoje = grande.matches || longe ? el('button', { class: 'hoje', 'data-foco': 'hoje', onclick: () => irPara(hoje) }, 'Hoje') : null;
    const troca = alternar('Visão', [['dia', 'Dia'], ['semana', 'Semana']], visao, (v) => { visao = v; lembrar('visao', v); });
    const outroAno = p.ano !== partes(hoje).ano;
    let titulo;
    if (grande.matches) titulo = [el('h1', null, (ehDia ? `${maiuscula(p.semana)}, ${p.dia} de ${p.mes}` : tituloDaSemana(semana)) + (outroAno ? ` de ${p.ano}` : '')), setaAntes, setaDepois, botaoHoje];
    else if (ehDia) titulo = [el('h1', null, outroAno ? `${maiuscula(p.mes.slice(0, 3))} ${p.ano}` : maiuscula(p.mes)), botaoHoje];
    else titulo = [setaAntes, el('h1', null, tituloDaSemana(semana, true)), setaDepois];
    return [
      el('div', { class: `barra${ehDia ? '' : ' da-semana'}${!ehDia || longe ? ' apertada' : ''}` }, el('div', { class: 'nome' }, titulo), troca, botaoAjustes()),
      ehDia ? tira(semana) : null,
    ];
  }

  function pontos(itens) {
    const cores = itens.some((i) => i.reuniao) ? ['reuniao'] : [];
    for (const c of ['alta', 'media', 'baixa']) if (itens.some((i) => !i.reuniao && !i.feita && i.t.importancia === c)) cores.push(c);
    return cores.slice(0, 3);
  }
  function botaoDoDia(data, comPontos, aoTocar) {
    const p = partes(data);
    return el('button', {
      class: `dia${data === dia ? ' aberto' : ''}${data === hoje ? ' e-hoje' : ''}`, 'data-foco': `d|${data}`,
      'aria-label': `${p.semana}, ${p.dia} de ${p.mes}`, 'aria-pressed': String(data === dia), 'aria-current': data === hoje ? 'date' : null, onclick: aoTocar,
    }, el('span', null, maiuscula(p.semanaCurta)), el('strong', null, String(Number(data.slice(8)))),
      comPontos ? el('span', { class: 'pontos' }, pontos(itensDo(data)).map((c) => el('i', { class: c }))) : null);
  }
  const tira = (semana) => el('div', { class: 'tira' }, semana.map((d) => botaoDoDia(d, true, () => irPara(d))));

  function semHorario(itens) {
    if (!itens.length) return null;
    const ordem = itens.filter((i) => !i.feita).concat(itens.filter((i) => i.feita));
    return el('section', { class: `sem-horario${soltasAbertas ? ' aberta' : ''}` },
      el('div', { class: 'cabeca' }, el('h2', null, 'Sem horário'),
        el('button', { class: 'ver-mais', 'data-foco': 'soltas', hidden: true, onclick: () => { soltasAbertas = !soltasAbertas; desenhar(); } })),
      el('ul', { class: 'soltas', 'data-chave': `soltas|${dia}` }, ordem.map((i) => el('li', { class: `solta ${i.t.importancia}${i.feita ? ' feita' : ''}` }, caixinha(i),
        el('button', { class: 'corpo', 'data-foco': `c|${i.t.id}|${i.dia}`, onclick: () => abrirFicha(i.t, i.dia) },
          el('span', { class: 'titulo' }, i.t.titulo), nomeDe(i.t) ? el('span', { class: 'quem' }, nomeDe(i.t)) : null)))));
  }
  function encolherSoltas() { // mostra duas fileiras; o resto fica atrás de "Mais N"
    const botao = $('.sem-horario .ver-mais');
    if (!botao) return;
    const fichas = $$('.sem-horario .solta');
    const fileiras = [...new Set(fichas.map((f) => f.offsetTop))];
    const sobra = fichas.filter((f) => f.offsetTop > fileiras[1]);
    botao.hidden = !sobra.length;
    botao.textContent = soltasAbertas ? 'Mostrar menos' : `Mais ${sobra.length}`;
    if (!soltasAbertas) sobra.forEach((f) => { f.hidden = true; });
  }

  // Põe cada item na altura do seu horário. "px" é a altura de uma hora. O bloco tem a altura ideal quando cabe
  // antes do próximo item; senão encolhe até a mínima, para os dois não precisarem dividir a largura.
  function blocosDe(itens, px, ideal, minima) {
    const comHorario = itens.filter((i) => i.hora);
    const blocos = comHorario.map((item) => {
      const inicio = R.minutos(item.hora);
      const espaco = Math.min(...comHorario.map((i) => R.minutos(i.hora) - inicio).filter((m) => m > 0)) * (px / 60) - 2;
      const dura = item.reuniao ? (R.minutos(item.t.fim) - inicio) * (px / 60) - 2 : 0;
      return { item, topo: inicio * (px / 60), altura: Math.max(dura, minima, Math.min(ideal(item), espaco)) };
    });
    return R.encaixar(blocos);
  }
  const lugar = (b) => `top:${b.topo}px;height:${b.altura}px;left:${(b.coluna / b.colunas) * 100}%;width:calc(${(b.largura / b.colunas) * 100}% - ${b.coluna + b.largura < b.colunas ? 3 : 0}px)`;
  function bloco(b, apertado) {
    const { item } = b;
    const { t } = item;
    const estreito = b.largura < b.colunas;
    const avisa = item.reuniao && !apertado && !estreito && b.altura >= 84 && !acabou(item) ? el('span', { class: 'marcas avisa' }, `Avisa ${antes(t.hora, 15)} e ${antes(t.hora, 5)}`) : null;
    return el('div', { class: `bloco ${item.reuniao ? 'reuniao' : t.importancia}${item.feita ? ' feita' : ''}${acabou(item) ? ' passou' : ''}${b.altura >= 56 ? ' alto' : b.altura < 36 ? ' baixo' : ''}`, style: lugar(b) },
      item.reuniao ? null : caixinha(item),
      el('button', { class: 'corpo', 'data-foco': `c|${t.id}|${item.dia}`, title: t.titulo, onclick: () => abrirFicha(t, item.dia) },
        el('span', { class: 'titulo' }, t.titulo), detalhes(item, { hora: true, apertado }), avisa),
      item.reuniao ? !(estreito && apertado) && botaoEntrar(t, item.dia, estreito || apertado) : podeCobrar(item) && !estreito && !apertado && botaoCobrei(t));
  }
  function linhasDeHora(px, de, ate, passo) {
    const saida = [];
    for (let h = de; h <= ate; h += passo) saida.push(el('div', { class: 'linha-hora', style: `top:${(h - de) * px}px` }, el('span', null, passo > 1 ? `${String(h).padStart(2, '0')}h` : `${String(h).padStart(2, '0')}:00`)));
    return saida;
  }
  function linhaDeAgora(px) {
    const agora = R.horaDe(Date.now());
    return el('div', { class: 'agora', style: `top:${(R.minutos(agora) / 60) * px}px` }, el('span', { 'aria-label': `Agora, ${agora}` }, agora));
  }
  // Onde a grade abre: um pouco antes de agora ou do primeiro compromisso do dia.
  function abrirEm(px, datas, itens) {
    if (datas.includes(hoje)) return (R.minutos(R.horaDe(Date.now())) / 60) * px - px;
    const horas = itens.filter((i) => i.hora).map((i) => R.minutos(i.hora) / 60);
    return (Math.min(8, ...horas) - 0.4) * px;
  }

  // Com nome e prazo na linha de baixo, a tarefa pede uma linha a mais.
  const alturaIdeal = (item) => (podeCobrar(item) && nomeDe(item.t) && item.t.prazoData ? 64 : 46);

  function agendaDoDia() {
    const PX = 96; // meia hora dá 48, o bastante para um bloco com botão
    const itens = itensDo(dia);
    return [
      semHorario(itens.filter((i) => !i.hora)),
      el('div', { class: 'rolagem', 'data-abre': abrirEm(PX, [dia], itens), 'data-chave': `dia|${dia}` },
        el('div', { class: 'horas', style: `height:${24 * PX}px` }, linhasDeHora(PX, 0, 24, 1), dia === hoje ? linhaDeAgora(PX) : null,
          el('div', { class: 'trilho' }, blocosDe(itens, PX, alturaIdeal, 46).map((b) => bloco(b))))),
    ];
  }

  function semanaNoCelular() {
    const PX = 24;
    const semana = semanaDe(dia);
    const porDia = semana.map(itensDo);
    const horas = porDia.flat().filter((i) => i.hora);
    const de = Math.min(7, ...horas.map((i) => Math.floor(R.minutos(i.hora) / 60)));
    const ate = Math.max(18, ...horas.map((i) => Math.ceil(R.minutos(i.reuniao ? i.t.fim : i.hora) / 60)));
    const soltas = porDia.map((itens) => itens.filter((i) => !i.hora && !i.feita).slice(0, SOLTAS_NA_SEMANA));
    const alto = Math.max(...soltas.map((s) => s.length)) * 9;
    const p = partes(dia);
    const lista = itensDo(dia);
    return el('div', { class: 'rolagem', 'data-chave': `semana|${semana[0]}` },
      el('section', { class: 'mini', 'aria-label': 'Semana' },
        el('div', { class: 'mini-dias' }, semana.map((d) => botaoDoDia(d, false, () => irPara(d)))),
        el('div', { class: 'mini-grade', style: `height:${alto + (ate - de) * PX + 12}px` },
          el('div', { class: 'mini-horas', style: `top:${alto + 6}px` }, linhasDeHora(PX, de, ate, 2)),
          el('div', { class: 'mini-colunas' }, semana.map((d, n) => el('div', { class: d === dia ? 'aberta' : null, onclick: () => irPara(d) },
            soltas[n].map((i, m) => el('i', { class: i.t.importancia, style: `top:${m * 9}px;height:7px;left:2px;right:2px`, title: i.t.titulo })),
            blocosDe(porDia[n], PX, () => 7, 7).map((b) => el('i', {
              class: `${b.item.reuniao ? 'reuniao' : b.item.t.importancia}${b.item.feita ? ' feita' : ''}`, title: b.item.t.titulo,
              style: `top:${alto + 6 + b.topo - de * PX}px;height:${b.altura}px;left:calc(${(b.coluna / b.colunas) * 100}% + 2px);width:calc(${(b.largura / b.colunas) * 100}% - 4px)`,
            })))))),
        el('div', { class: 'legenda' }, [['reuniao', 'Reunião'], ['alta', 'Alta'], ['media', 'Média'], ['baixa', 'Baixa']].map(([c, texto]) => el('span', null, el('i', { class: c }), texto)))),
      el('section', { class: 'do-dia' },
        el('div', { class: 'cabeca' }, el('h2', null, `${dia === hoje ? 'Hoje, ' : ''}${dia === hoje ? p.semana : maiuscula(p.semana)}, ${p.dia}`),
          semana.includes(hoje) ? null : el('button', { class: 'hoje', 'data-foco': 'hoje', onclick: () => irPara(hoje) }, 'Hoje')),
        lista.length ? listaDe(lista, { coluna: true }) : el('p', { class: 'nada' }, 'Nada marcado.')));
  }

  function semanaNoComputador() {
    const PX = 58;
    const semana = semanaDe(dia);
    const porDia = semana.map(itensDo);
    return el('div', { class: 'rolagem quadro', 'data-chave': `semana|${semana[0]}`, 'data-abre': abrirEm(PX, semana, porDia.flat()) },
      el('div', { class: 'colunas cabecas' }, el('span'), semana.map((d, n) => {
        const soltas = porDia[n].filter((i) => !i.hora);
        const cabem = soltas.length > SOLTAS_NA_SEMANA ? SOLTAS_NA_SEMANA - 1 : SOLTAS_NA_SEMANA;
        const abrir = () => { visao = 'dia'; lembrar('visao', 'dia'); irPara(d); };
        const p = partes(d);
        return el('div', { class: d === hoje ? 'e-hoje' : null },
          el('button', { class: 'nome-dia', 'data-foco': `d|${d}`, 'aria-label': `Abrir ${p.semana}, ${p.dia} de ${p.mes}`, onclick: abrir }, el('strong', null, String(Number(d.slice(8)))), p.semanaCurta),
          soltas.slice(0, cabem).map((i) => el('div', { class: `solta ${i.t.importancia}${i.feita ? ' feita' : ''}` }, caixinha(i),
            el('button', { class: 'corpo', 'data-foco': `c|${i.t.id}|${d}`, title: i.t.titulo, onclick: () => abrirFicha(i.t, d) }, el('span', { class: 'titulo' }, i.t.titulo)))),
          soltas.length > cabem ? el('button', { class: 'ver-mais', 'data-foco': `v|${d}`, onclick: abrir }, `Mais ${soltas.length - cabem}`) : null);
      })),
      el('div', { class: 'horas', style: `height:${24 * PX}px` }, linhasDeHora(PX, 0, 24, 1),
        el('div', { class: 'colunas' }, el('span'), semana.map((d, n) => el('div', { class: 'faixa' }, d === hoje ? linhaDeAgora(PX) : null,
          el('div', { class: 'trilho' }, blocosDe(porDia[n], PX, () => 40, 27).map((b) => bloco(b, true))))))));
  }

  // ---- tarefas, recorrentes e responsáveis ----
  const daCategoria = (x) => categoria === 'tudo' || (x.t || x).categoria === categoria;
  const topoSimples = (titulo, ...resto) => [el('div', { class: 'barra' }, el('div', { class: 'nome' }, el('h1', null, titulo)), botaoAjustes()), resto];
  const filtro = () => alternar('Categoria', [['tudo', 'Tudo'], ['sirtec', 'Sirtec'], ['pessoal', 'Pessoal']], categoria, (v) => { categoria = v; lembrar('categoria', v); });
  const secao = (titulo, itens, com) => (itens.length ? el('section', { class: 'grupo' }, el('h2', null, titulo), listaDe(itens, com)) : null);
  const itemDe = (t, data) => ({ t, dia: data, hora: t.hora || null, feita: false, soPrazo: false, adiada: R.situacao(t, hoje).adiada });
  const porData = (a, b) => (a.dia + (a.hora || '99') < b.dia + (b.hora || '99') ? -1 : 1);
  function nomeDoDia(data) {
    const p = partes(data);
    const n = R.diferencaDias(data, hoje);
    const nome = n === 0 ? 'Hoje' : n === 1 ? 'Amanhã' : maiuscula(p.semana);
    return `${nome}, ${p.dia} de ${p.mes}${p.ano === partes(hoje).ano ? '' : ` de ${p.ano}`}`;
  }

  function telaTarefas() {
    const listas = Dados.listas();
    const deHoje = R.tarefasDoDia(listas, hoje, hoje).filter(daCategoria);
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
    const { tarefas, reunioes, feitas } = Dados.listas();
    const lista = tarefas.concat(reunioes).filter(R.repete).filter(daCategoria)
      .sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99') || a.titulo.localeCompare(b.titulo));
    if (!lista.length) return vazio('Nada se repete ainda', 'Numa tarefa ou reunião, escolha Repete.');
    return el('div', { class: 'rolagem paginas', 'data-chave': 'recorrentes' }, el('ul', { class: 'lista' }, lista.map((t) => {
      const ultimas = t.k === 'reuniao' ? [] : R.ultimasOcorrencias(t, feitas, hoje, 7);
      const textos = [t.hora ? `${repeticao(t)} às ${t.hora}` : repeticao(t), nomeDe(t), CATEGORIA[t.categoria]].filter(Boolean);
      return el('li', { class: 'linha recorrente' },
        t.k === 'reuniao' ? el('span', { class: 'quadrado' }) : el('span', { class: `bolinha ${t.importancia}` }),
        el('button', { class: 'corpo', 'data-foco': `r|${t.id}`, onclick: () => abrirFicha(t) },
          el('span', { class: 'titulo' }, t.titulo), el('span', { class: 'marcas' }, maiuscula(textos.join(', ')))),
        ultimas.length ? el('ul', { class: 'historico', 'aria-label': 'Últimas vezes' }, ultimas.map((o) => {
          const curta = partes(o.dia).curta;
          const estado = o.feita ? 'feita' : o.dia === hoje ? 'falta fazer hoje' : 'não feita';
          return el('li', { class: o.feita ? 'sim' : o.dia === hoje ? 'falta' : 'nao', title: `${curta}: ${estado}`, 'aria-label': `${curta}: ${estado}` },
            el('b', null, o.feita ? icone('visto') : o.dia === hoje ? null : icone('fechar')), t.frequencia === 'mensal' ? curta : String(Number(o.dia.slice(8))));
        })) : null);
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
  let irParaAgora = false;
  function desenhar() {
    const virou = R.dataDe(Date.now());
    if (dia === hoje) dia = virou; // quem estava em hoje continua em hoje depois da meia-noite
    hoje = virou;
    $('#entrada').hidden = Dados.dentro;
    $('#app').hidden = !Dados.dentro;
    if (!Dados.dentro) { desenhado = null; mostrarEntrada(); return; }
    entradaPronta = false;

    const problema = Dados.situacao === 'sem_internet' || Dados.situacao === 'erro';
    $('#sincronia').hidden = !problema;
    $('#sincronia').textContent = problema ? textoSincronia() : '';
    if ($('#ajustes').open) desenharAjustes();

    const { tarefas, reunioes, pessoas, feitas } = Dados.listas();
    const novo = JSON.stringify([tela, visao, dia, categoria, escondidos, soltasAbertas, pessoaAberta, grande.matches, Dados.permissoes, R.horaDe(Date.now()), hoje, tarefas, reunioes, pessoas, [...feitas]]);
    if (novo === desenhado && !irParaAgora) return;
    desenhado = novo;

    const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.foco : null;
    const alturas = {};
    $$('[data-chave]').forEach((n) => { alturas[n.dataset.chave] = n.scrollTop; });

    const TELAS = {
      agenda: () => [topoAgenda(), [faltaLiberar(), visao === 'dia' ? agendaDoDia() : grande.matches ? semanaNoComputador() : semanaNoCelular()]],
      tarefas: () => [topoSimples('Tarefas', filtro()), telaTarefas()],
      recorrentes: () => [topoSimples('Recorrentes', filtro()), telaRecorrentes()],
      responsaveis: () => [topoSimples('Responsáveis', el('button', { class: 'cadastrar', 'data-foco': 'cadastrar', onclick: () => abrirPessoa(null) }, icone('mais'), 'Cadastrar responsável')), telaResponsaveis()],
    };
    const [topo, corpo] = TELAS[tela]();
    trocar($('#topo'), topo);
    trocar($('#corpo'), corpo);
    $('#app').dataset.tela = tela;
    $('#nova').hidden = tela === 'responsaveis';
    encolherSoltas();

    $$('[data-chave]').forEach((n) => {
      const altura = irParaAgora ? null : alturas[n.dataset.chave];
      n.scrollTop = altura == null ? Number(n.dataset.abre || 0) : altura;
    });
    irParaAgora = false;
    if (foco) {
      const no = $$('[data-foco]').find((n) => n.dataset.foco === foco);
      if (no) no.focus({ preventScroll: true });
    }
    $$('.abas button').forEach((b) => (b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    $('#mostrar').hidden = tela !== 'agenda';
    $$('#mostrar input').forEach((c) => { c.checked = !escondidos.includes(c.value); });
  }

  // ---- ficha: tarefa ou reunião ----
  let editando = null; // registro aberto, ou null quando é novo
  let duracao = 30; // da reunião, em minutos: mudar o começo leva o fim junto
  let horaPosta = false; // o horário foi preenchido pelo app, não pela pessoa
  const escolhido = (nome) => { const n = $(`#ficha [name=${nome}]:checked`); return n && n.value; };
  const escolher = (nome, valor) => { $(`#ficha [name=${nome}][value=${valor}]`).checked = true; };
  const ehReuniao = () => escolhido('tipo') === 'reuniao';

  function ajustarFicha() {
    const reuniao = ehReuniao();
    const frequencia = escolhido('frequencia');
    $$('#ficha [data-so]').forEach((n) => { n.hidden = (n.dataset.so === 'reuniao') !== reuniao; });
    $$('#ficha [data-frequencia]').forEach((n) => { n.hidden = n.dataset.frequencia !== frequencia; });
    $('#campo-prazo').hidden = reuniao || frequencia !== 'nao';
    $('#campo-pessoa').hidden = $('#f-responsavel').value !== 'novo';
    $('#ficha .quando').classList.toggle('tres', reuniao);
    $('#f-data-nome').textContent = frequencia === 'nao' ? 'Dia' : 'A partir de';
    $('#f-hora-nome').textContent = reuniao ? 'Começa' : 'Horário (opcional)';
    const nome = reuniao ? 'Nome da reunião' : 'O que precisa ser feito';
    $('#f-titulo').placeholder = nome;
    $('#f-titulo-nome').textContent = nome;
    $('#ficha-salvar').textContent = reuniao ? 'Salvar reunião' : 'Salvar tarefa';
    $('#ficha-excluir').textContent = reuniao ? 'Excluir reunião' : 'Excluir tarefa';

    const hora = $('#f-hora').value || (!reuniao && frequencia === 'nao' ? $('#f-prazo-hora').value : '');
    const verbo = escolhido('importancia') === 'alta' ? 'toca como despertador' : 'avisa';
    $('#ficha-avisos').textContent = !hora ? (reuniao ? '' : 'Sem horário, não tem alarme.')
      : `O celular ${verbo} às ${antes(hora, 15)} e às ${antes(hora, 5)}${reuniao && R.lerLink($('#f-link').value) ? ', com o botão Entrar' : ''}.`;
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
      return link ? [botaoEntrar(t, data || hoje), el('button', { type: 'button', onclick: async () => {
        let deu = true;
        try { await Dados.copiar(link); } catch (e) { deu = false; }
        $('#ficha').close();
        recado(deu ? 'Link copiado' : 'O navegador não deixou copiar o link');
      } }, 'Copiar link')] : [];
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
    const base = t || { k: tipoNovo || 'tarefa', importancia: 'media', categoria: tela !== 'agenda' && categoria !== 'tudo' ? categoria : lembrar('ultima-categoria') || 'sirtec' };
    $('#ficha-nome').textContent = novo ? '' : base.k === 'reuniao' ? 'Reunião' : 'Tarefa';
    $('#ficha-nome').hidden = novo;
    $('#campo-tipo').hidden = !novo;
    trocar($('#ficha-atalhos'), novo ? [] : atalhos(t, data));
    $('#ficha-atalhos').hidden = !$('#ficha-atalhos').firstChild;
    escolher('tipo', base.k);
    $('#f-titulo').value = base.titulo || '';
    $('#f-link').value = base.link || '';
    $('#f-local').value = base.local || '';
    preencherResponsaveis(base.responsavel);
    escolher('importancia', base.importancia);
    escolher('categoria', base.categoria);
    escolher('frequencia', base.frequencia || 'nao');
    const diaNovo = tela === 'agenda' && dia > hoje ? dia : hoje;
    $('#f-data').value = novo ? diaNovo : t.k === 'tarefa' && t.tipo === 'pontual' ? R.situacao(t, hoje).data : t.data;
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
    const frequencia = escolhido('frequencia');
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
      { titulo, importancia: escolhido('importancia'), categoria: escolhido('categoria') });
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
    if (!editando && tela === 'agenda') dia = d.data;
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
    Dados.gravar([{ id: pessoaEditada.id, dados: Object.assign(dadosDe(pessoaEditada), { excluida: true }) }]);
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
  $$('.abas button').forEach((b) => b.addEventListener('click', () => {
    if (tela === 'agenda' && b.dataset.tela === 'agenda') { dia = hoje; irParaAgora = true; }
    tela = b.dataset.tela;
    desenhar();
  }));
  $$('[data-nova]').forEach((b) => b.addEventListener('click', () => abrirFicha(null, null, b.dataset.nova)));
  $$('[data-fecha]').forEach((b) => b.addEventListener('click', () => b.closest('dialog').close()));
  $('[data-ajustes]').addEventListener('click', abrirAjustes);
  $('#mostrar').addEventListener('change', () => {
    escondidos = $$('#mostrar input').filter((c) => !c.checked).map((c) => c.value);
    lembrar('escondidos', escondidos.join(','));
    desenhar();
  });
  grande.addEventListener('change', desenhar);

  $('#form-ficha').addEventListener('submit', salvarFicha);
  $('#form-ficha').addEventListener('input', (ev) => {
    if (ev.target.name === 'tipo') sugerirHorario();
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

  // Arrastar para o lado muda o dia; na tira de dias e na visão da semana, muda a semana.
  let toque = null;
  $('#conteudo').addEventListener('touchstart', (ev) => {
    toque = ev.touches.length === 1 && tela === 'agenda' && !grande.matches ? { x: ev.touches[0].clientX, y: ev.touches[0].clientY, naTira: !!ev.target.closest('#topo') } : null;
  }, { passive: true });
  $('#conteudo').addEventListener('touchend', (ev) => {
    if (!toque) return;
    const x = ev.changedTouches[0].clientX - toque.x;
    const y = ev.changedTouches[0].clientY - toque.y;
    if (Math.abs(x) > 60 && Math.abs(x) > 2 * Math.abs(y)) irPara(R.somarDias(dia, (x < 0 ? 1 : -1) * (toque.naTira || visao === 'semana' ? 7 : 1)));
    toque = null;
  });

  // Botão voltar do Android: fecha o que está aberto ou volta para a agenda de hoje; senão, sai do app.
  window.voltar = () => {
    const aberta = $('dialog[open]');
    if (aberta) { aberta.close(); return true; }
    if (Dados.dentro && (tela !== 'agenda' || dia !== hoje)) { tela = 'agenda'; irPara(hoje); return true; }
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
