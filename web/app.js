/* Telas do app. As regras ficam em regras.js e as tarefas em dados.js. */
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
  const DIAS_A_FRENTE = 7;

  let tela = 'hoje';
  let categoria = lembrar('categoria') || 'tudo';
  let hoje = R.dataDe(Date.now());

  // Só preferências desta tela; as tarefas ficam em dados.js.
  function lembrar(chave, valor) {
    try {
      if (valor === undefined) return localStorage.getItem('tela-' + chave);
      localStorage.setItem('tela-' + chave, valor);
    } catch (e) { /* sem armazenamento: começa do padrão */ }
    return null;
  }

  // ---- montar elementos ----
  function el(nome, atributos, ...filhos) {
    const no = document.createElement(nome);
    for (const [k, v] of Object.entries(atributos || {})) {
      if (v === false || v == null) continue;
      if (k.startsWith('on')) no.addEventListener(k.slice(2), v);
      else no.setAttribute(k, v === true ? '' : v);
    }
    no.append(...filhos.flat().filter((f) => f != null && f !== false));
    return no;
  }
  function desenho(html) { // só recebe texto fixo deste arquivo, nunca o que a pessoa digitou
    const molde = document.createElement('template');
    molde.innerHTML = html;
    return molde.content.firstElementChild;
  }
  const placa = (importancia, comVisto) => desenho(
    `<svg class="placa ${importancia}" aria-hidden="true"><use href="#placa-${importancia}"/>${comVisto ? '<use class="visto" href="#visto"/>' : ''}</svg>`);

  // ---- textos de data ----
  const maiuscula = (s) => s[0].toUpperCase() + s.slice(1);
  function partes(data) {
    const [, m, d] = data.split('-').map(Number);
    return { dia: d === 1 ? '1º' : String(d), mes: MESES[m - 1], curta: `${data.slice(8)}/${data.slice(5, 7)}`, semana: SEMANA[R.diaDaSemana(data)], semanaCurta: CURTO[R.diaDaSemana(data)] };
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
    let texto = 'Todo dia';
    if (t.frequencia === 'semanal' && t.diasSemana.length < 7) {
      const d = [...t.diasSemana].sort((a, b) => a - b);
      const seguidos = d.length > 2 && d[d.length - 1] - d[0] === d.length - 1;
      texto = maiuscula(seguidos ? `${CURTO[d[0]]} a ${CURTO[d[d.length - 1]]}` : juntar(d.map((x) => CURTO[x])));
    }
    if (t.frequencia === 'mensal') texto = `Todo dia ${t.diaMes} do mês`;
    return texto + (t.hora ? ` às ${t.hora}` : '');
  }

  // ---- mudar tarefas ----
  function dadosDe(t) {
    const d = Object.assign({}, t);
    delete d.id;
    delete d.em;
    return d;
  }
  function marcar(t, dia, feita) {
    if (t.tipo === 'recorrente') Dados.gravar([{ id: R.idFeita(t.id, dia), dados: { k: 'feita', tarefa: t.id, dia, feita } }]);
    else Dados.gravar([{ id: t.id, dados: Object.assign(dadosDe(t), { concluidaEm: feita ? Date.now() : null }) }]);
  }
  const acharTarefa = (id) => Dados.listas().tarefas.find((t) => t.id === id);

  let apagarRecado;
  function recado(texto) {
    const r = $('#recado');
    r.textContent = texto;
    r.classList.add('aparece');
    clearTimeout(apagarRecado);
    apagarRecado = setTimeout(() => r.classList.remove('aparece'), 3500);
  }

  // ---- linhas ----
  function marcasDe(item) {
    const { t } = item;
    const m = [el('span', null, CATEGORIA[t.categoria])];
    if (t.tipo === 'recorrente') m.push(el('span', null, repeticao(Object.assign({}, t, { hora: null }))));
    if (item.feita) return m;
    const venceu = !!t.prazoData && (t.prazoData < hoje || (t.prazoData === hoje && !!t.prazoHora && t.prazoHora < R.horaDe(Date.now())));
    if (t.cobrada && !venceu) m.push(el('strong', null, 'Cobrar de novo'));
    else if (item.soPrazo && !venceu) m.push(el('strong', null, 'Prazo'));
    else if (t.prazoData) m.push(el('strong', null, `${venceu ? 'Prazo venceu' : 'Prazo'} ${comHora(t.prazoData, t.prazoHora)}`));
    if (item.adiada) m.push(el('strong', null, `Adiada ${item.adiada} ${item.adiada === 1 ? 'vez' : 'vezes'}`));
    return m;
  }

  function linha(item, opcoes) {
    const { t, feita } = item;
    const podeMarcar = t.tipo === 'pontual' || item.dia <= hoje;
    const chave = `${t.id}|${item.dia}`;
    const mostraCobrei = t.tipo === 'pontual' && !feita;
    const semHora = opcoes && opcoes.semHora;
    return el('li', { class: `item${semHora ? ' sem-hora' : ''}${feita ? ' feita' : ''}${mostraCobrei ? ' com-cobrei' : ''}` },
      semHora ? null : el('span', { class: 'hora' }, item.hora || ''),
      podeMarcar
        ? el('button', {
          class: 'marcar-feita', 'data-foco': `m|${chave}`, 'aria-pressed': String(feita),
          'aria-label': `Concluir ${t.titulo}, importância ${IMPORTANCIA[t.importancia]}`,
          onclick: () => marcar(t, item.dia, !feita),
        }, placaMarcavel(t.importancia, feita))
        : el('span', { class: 'placa-fixa' }, placa(t.importancia)),
      el('button', { class: 'corpo', 'data-foco': `c|${chave}`, onclick: () => abrirFicha(t) },
        el('span', { class: 'titulo' }, t.titulo),
        el('span', { class: 'marcas' }, marcasDe(item))),
      mostraCobrei ? el('button', { class: 'cobrei', 'data-foco': `b|${chave}`, 'aria-label': `Cobrei ${t.titulo}`, onclick: () => abrirCobrar(t) }, 'Cobrei') : null);
  }
  function placaMarcavel(importancia, feita) {
    const p = placa(importancia, true);
    if (feita) p.classList.add('feita');
    return p;
  }
  const grupo = (titulo, linhas) => (linhas.length ? [titulo && el('h2', null, titulo), el('ul', null, linhas)] : []);
  const daCategoria = (item) => categoria === 'tudo' || (item.t || item).categoria === categoria;

  function vazio(titulo, texto) {
    return el('div', { class: 'vazio' }, el('strong', null, titulo), el('span', null, texto));
  }

  // ---- telas ----
  function telaHoje() {
    const p = partes(hoje);
    $('#titulo').replaceChildren(maiuscula(p.semana), el('span', null, `${p.dia} de ${p.mes}`));
    const itens = R.tarefasDoDia(Dados.listas(), hoje, hoje).filter(daCategoria);
    const pendentes = itens.filter((i) => !i.feita);
    const comHorario = pendentes.filter((i) => i.hora);
    const agora = R.horaDe(Date.now());

    const linhas = comHorario.map((i) => linha(i));
    if (linhas.length) {
      const passaram = comHorario.filter((i) => i.hora < agora).length;
      linhas.splice(passaram, 0, el('li', { class: 'agora' }, `Agora ${agora}`));
    }
    const saida = [
      ...grupo(null, linhas),
      ...grupo('Sem horário', pendentes.filter((i) => !i.hora).map((i) => linha(i, { semHora: true }))),
      ...grupo('Feitas', itens.filter((i) => i.feita).map((i) => linha(i, { semHora: true }))),
    ];
    if (!pendentes.length) {
      saida.unshift(itens.length
        ? vazio('Tudo feito por hoje', 'Toque numa tarefa feita para desmarcar.')
        : vazio(categoria === 'tudo' ? 'Nada para hoje' : `Nada de ${CATEGORIA[categoria]} para hoje`, 'Toque em Nova tarefa para anotar.'));
    }
    return saida;
  }

  function telaProximos() {
    $('#titulo').replaceChildren('Próximos dias');
    const listas = Dados.listas();
    const saida = [];
    for (let n = 1; n <= DIAS_A_FRENTE; n++) {
      const dia = R.somarDias(hoje, n);
      const itens = R.tarefasDoDia(listas, dia, hoje).filter(daCategoria).filter((i) => !i.feita);
      const p = partes(dia);
      const nome = n === 1 ? 'Amanhã' : maiuscula(p.semana);
      saida.push(...grupo([`${nome} `, el('span', null, `${p.dia} de ${p.mes}`)], itens.map((i) => linha(i))));
    }
    const limite = R.somarDias(hoje, DIAS_A_FRENTE);
    const depois = listas.tarefas
      .filter((t) => t.tipo === 'pontual' && !t.concluidaEm && t.data > limite).filter(daCategoria)
      .sort((a, b) => (a.data + (a.hora || '99') < b.data + (b.hora || '99') ? -1 : 1));
    let ultimoDia = null;
    for (const t of depois) {
      const p = partes(t.data);
      if (t.data !== ultimoDia) {
        const ano = t.data.slice(0, 4) !== hoje.slice(0, 4) ? ` de ${t.data.slice(0, 4)}` : '';
        saida.push(el('h2', null, `${maiuscula(p.semana)} `, el('span', null, `${p.dia} de ${p.mes}${ano}`)), el('ul'));
      }
      ultimoDia = t.data;
      saida[saida.length - 1].append(linha({ t, dia: t.data, hora: t.hora || null, feita: false, soPrazo: false, adiada: t.adiada || 0 }));
    }
    return saida.length ? saida : [vazio('Nada marcado', 'As tarefas dos próximos dias aparecem aqui.')];
  }

  function telaRecorrentes() {
    $('#titulo').replaceChildren('Recorrentes');
    const { tarefas, feitas } = Dados.listas();
    const lista = tarefas.filter((t) => t.tipo === 'recorrente').filter(daCategoria)
      .sort((a, b) => R.PESO[a.importancia] - R.PESO[b.importancia] || (a.hora || '99' ) .localeCompare(b.hora || '99') || a.titulo.localeCompare(b.titulo));
    if (!lista.length) return [vazio('Nenhuma tarefa recorrente', 'Em Nova tarefa, escolha Recorrente.')];
    return [el('ul', null, lista.map((t) => {
      const ultimas = R.ultimasOcorrencias(t, feitas, hoje, 7);
      return el('li', { class: 'item recorrente' },
        el('span', { class: 'placa-fixa' }, placa(t.importancia)),
        el('button', { class: 'corpo', 'data-foco': `r|${t.id}`, onclick: () => abrirFicha(t) },
          el('span', { class: 'titulo' }, t.titulo),
          el('span', { class: 'marcas' }, el('span', null, CATEGORIA[t.categoria]), el('span', null, repeticao(t)))),
        ultimas.length ? el('ul', { class: 'historico', 'aria-label': 'Últimas vezes' }, ultimas.map((o) => {
          const estado = o.feita ? 'feita' : o.dia === hoje ? 'falta fazer hoje' : 'não feita';
          const curta = partes(o.dia).curta;
          return el('li', { class: o.feita ? 'sim' : o.dia === hoje ? 'hoje' : 'nao', 'aria-label': `${curta}: ${estado}`, title: `${curta}: ${estado}` },
            el('b', null, o.feita ? desenho('<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M3 8.5l3.4 3.4L13 4.8"/></svg>')
              : o.dia === hoje ? null : desenho('<svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 4l8 8M12 4l-8 8"/></svg>')),
            t.frequencia === 'mensal' ? curta : o.dia.slice(8));
        })) : null);
    }))];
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
    return el('section', { class: 'liberar' }, el('strong', null, 'Falta liberar no celular:'),
      el('ul', null, itens.map(([, qual, texto]) => el('li', null, el('span', null, texto),
        el('button', { class: 'secundario', onclick: () => Dados.liberar(qual) }, 'Liberar')))));
  }

  function textoSincronia() {
    const hora = Dados.ultimaSync ? R.horaDe(Dados.ultimaSync) : null;
    if (Dados.situacao === 'sincronizando') return 'Sincronizando';
    if (Dados.situacao === 'sem_internet') return Dados.faltaEnviar ? 'Sem internet. Salvo só neste aparelho.' : 'Sem internet';
    if (Dados.situacao === 'erro') return 'Não consegui sincronizar. Vou tentar de novo.';
    if (!hora) return '';
    return R.dataDe(Dados.ultimaSync) === hoje ? `Sincronizado às ${hora}` : `Sincronizado ${comHora(R.dataDe(Dados.ultimaSync), hora)}`;
  }

  function desenhar() {
    hoje = R.dataDe(Date.now());
    $('#entrada').hidden = Dados.dentro;
    $('#app').hidden = !Dados.dentro;
    if (!Dados.dentro) { mostrarEntrada(); return; }
    entradaPronta = false;

    const foco = document.activeElement && document.activeElement.dataset ? document.activeElement.dataset.foco : null;
    const conteudo = { hoje: telaHoje, proximos: telaProximos, recorrentes: telaRecorrentes }[tela]();
    const aviso = faltaLiberar();
    $('#lista').replaceChildren(...(aviso ? [aviso] : []), ...conteudo.filter(Boolean));
    if (foco) {
      const no = $$('[data-foco]').find((n) => n.dataset.foco === foco);
      if (no) no.focus({ preventScroll: true });
    }
    $('#sincronia').textContent = textoSincronia();
    $$('.abas button').forEach((b) => (b.dataset.tela === tela ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current')));
    $$('.filtro button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.categoria === categoria)));
    if ($('#ajustes').open) desenharAjustes();
  }

  // ---- ficha da tarefa ----
  let editando = null; // tarefa aberta, ou null quando é nova
  const escolhido = (nome) => { const n = $(`#ficha [name=${nome}]:checked`); return n && n.value; };
  const escolher = (nome, valor) => { $(`#ficha [name=${nome}][value=${valor}]`).checked = true; };

  function ajustarFicha() {
    const tipo = escolhido('tipo');
    const frequencia = escolhido('frequencia');
    $$('#ficha [data-so]').forEach((n) => { n.hidden = n.dataset.so !== tipo; });
    $$('#ficha [data-frequencia]').forEach((n) => { n.hidden = n.dataset.frequencia !== frequencia; });
  }

  function abrirFicha(t) {
    editando = t || null;
    const base = t || {
      tipo: tela === 'recorrentes' ? 'recorrente' : 'pontual', importancia: 'media',
      categoria: categoria === 'tudo' ? lembrar('ultima-categoria') || 'sirtec' : categoria,
    };
    $('#ficha-titulo').textContent = t ? 'Editar tarefa' : 'Nova tarefa';
    $('#campo-tipo').hidden = !!t; // o tipo não muda depois de criada
    $('#f-titulo').value = base.titulo || '';
    escolher('tipo', base.tipo);
    escolher('importancia', base.importancia);
    escolher('categoria', base.categoria);
    escolher('frequencia', base.frequencia || 'diaria');
    $$('#ficha [name=dia]').forEach((c) => { c.checked = (base.diasSemana || [R.diaDaSemana(hoje)]).includes(Number(c.value)); });
    $('#f-dia-mes').value = base.diaMes || Number(hoje.slice(8));
    $('#f-data').value = t && t.tipo === 'pontual' ? R.situacao(t, hoje).data : hoje;
    $('#f-hora').value = base.hora || '';
    $('#f-prazo-data').value = base.prazoData || '';
    $('#f-prazo-hora').value = base.prazoHora || '';
    $('#ficha-excluir').hidden = !t;
    $('#ficha-confirmar').hidden = true;
    $('#ficha-erro').textContent = '';
    $('#f-titulo-erro').textContent = '';
    ajustarFicha();
    $('#ficha').showModal();
    $('#ficha').scrollTop = 0;
    if (!t) $('#f-titulo').focus();
  }

  function salvarFicha(ev) {
    ev.preventDefault();
    const erro = (onde, texto, campo) => { $(onde).textContent = texto; $(campo).focus(); };
    $('#ficha-erro').textContent = '';
    $('#f-titulo-erro').textContent = '';
    const titulo = $('#f-titulo').value.trim().replace(/\s+/g, ' ');
    if (!titulo) return erro('#f-titulo-erro', 'Escreva o que precisa ser feito.', '#f-titulo');

    const tipo = escolhido('tipo');
    const d = Object.assign(editando ? dadosDe(editando) : { k: 'tarefa', tipo, criadaEm: Date.now() }, {
      titulo, importancia: escolhido('importancia'), categoria: escolhido('categoria'), hora: $('#f-hora').value || null,
    });

    if (tipo === 'pontual') {
      const data = $('#f-data').value;
      if (!data) return erro('#ficha-erro', 'Escolha o dia da tarefa.', '#f-data');
      const prazoHora = $('#f-prazo-hora').value || null;
      const prazoData = $('#f-prazo-data').value || (prazoHora ? data : null);
      if (prazoData && (prazoData < data || (prazoData === data && prazoHora && d.hora && prazoHora < d.hora))) {
        return erro('#ficha-erro', 'O prazo está antes da tarefa. Confira o dia e o horário.', '#f-prazo-data');
      }
      // Mudou o dia na mão: recomeça a contar dali, guardando os adiamentos que já teve.
      const antes = editando ? R.situacao(editando, hoje) : null;
      if (!antes) d.adiada = 0;
      else if (data !== antes.data) { d.adiada = antes.adiada; d.data = data; }
      if (!antes) d.data = data;
      d.concluidaEm = editando ? editando.concluidaEm || null : null;
      if (editando && editando.concluidaEm) d.data = editando.data;
      d.prazoData = prazoData;
      d.prazoHora = prazoHora;
    } else {
      const frequencia = escolhido('frequencia');
      const diasSemana = $$('#ficha [name=dia]:checked').map((c) => Number(c.value));
      const diaMes = Number($('#f-dia-mes').value);
      if (frequencia === 'semanal' && !diasSemana.length) return erro('#ficha-erro', 'Escolha pelo menos um dia da semana.', '#ficha [name=dia]');
      if (frequencia === 'mensal' && !(Number.isInteger(diaMes) && diaMes >= 1 && diaMes <= 31)) return erro('#ficha-erro', 'O dia do mês vai de 1 a 31.', '#f-dia-mes');
      const novo = { frequencia, diasSemana: frequencia === 'semanal' ? diasSemana : null, diaMes: frequencia === 'mensal' ? diaMes : null };
      const mudou = !editando || ['frequencia', 'diasSemana', 'diaMes'].some((c) => JSON.stringify(novo[c]) !== JSON.stringify(editando[c] || null));
      Object.assign(d, novo);
      // Mudou a repetição: o histórico recomeça hoje, para não acusar falta em dia que não era dela.
      if (mudou) d.data = hoje;
    }

    const id = editando ? editando.id : crypto.randomUUID ? crypto.randomUUID() : novoId();
    lembrar('ultima-categoria', d.categoria);
    $('#ficha').close();
    Dados.gravar([{ id, dados: d }]);
    recado(Dados.nativo && !d.concluidaEm ? textoAlarme(id) : 'Tarefa salva');
  }
  function novoId() { // navegador antigo ou página sem https
    const b = crypto.getRandomValues(new Uint8Array(16));
    return [...b].map((x) => x.toString(16).padStart(2, '0')).join('');
  }

  function textoAlarme(id) {
    const t = acharTarefa(id);
    const aviso = t && R.proximoAviso({ tarefas: [t], feitas: Dados.listas().feitas }, Date.now());
    if (!aviso) return 'Tarefa salva';
    return `Tarefa salva. Alarme ${comHora(R.dataDe(aviso.instante), R.horaDe(aviso.instante))}`;
  }

  function excluir() {
    const d = Object.assign(dadosDe(editando), { excluida: true });
    $('#ficha').close();
    Dados.gravar([{ id: editando.id, dados: d }]);
    recado('Tarefa excluída');
  }

  // ---- cobrei ----
  let cobrando = null;
  function abrirCobrar(t) {
    cobrando = t;
    const agora = R.horaDe(Date.now());
    const prazoValido = t.prazoData && (t.prazoData > hoje || (t.prazoData === hoje && (!t.prazoHora || t.prazoHora > agora)));
    $('#cobrar-tarefa').textContent = t.titulo;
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
    const t = acharTarefa(cobrando.id) || cobrando;
    $('#cobrar').close();
    Dados.gravar([{ id: t.id, dados: dadosDe(R.cobrar(t, hoje, data, hora)) }]);
    recado(`Cobrar de novo ${comHora(data, hora)}`);
  }

  // ---- ajustes ----
  function desenharAjustes() {
    const corpo = $('#ajustes-corpo');
    if (corpo.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return; // está digitando
    const partesDaFicha = [];
    if (Dados.nativo) {
      const campo = el('input', { type: 'time', id: 'a-resumo', onchange: (ev) => {
        Dados.definirResumo(ev.target.value);
        recado(ev.target.value ? `Resumo da manhã às ${ev.target.value}` : 'Resumo da manhã desligado');
      } });
      campo.value = Dados.resumo;
      partesDaFicha.push(el('section', null, el('h3', null, 'Resumo da manhã'),
        el('p', { class: 'ajuda' }, 'Uma notificação com as tarefas do dia. Deixe vazio para não receber.'),
        el('label', { class: 'campo' }, 'Horário', campo)));
    } else if ('Notification' in window && 'serviceWorker' in navigator) {
      const ligado = Notification.permission === 'granted' && lembrar('avisos') === 'sim';
      partesDaFicha.push(el('section', null, el('h3', null, 'Avisos neste navegador'),
        el('p', { class: 'ajuda' }, Notification.permission === 'denied'
          ? 'O navegador está bloqueando as notificações desta página. Libere no cadeado ao lado do endereço.'
          : 'Avisa 15 e 5 minutos antes enquanto esta página estiver aberta. Com ela fechada, quem avisa é o celular.'),
        Notification.permission === 'denied' ? null
          : el('button', { class: 'secundario', onclick: () => ligarAvisos(!ligado) }, ligado ? 'Desligar avisos' : 'Ligar avisos')));
    }
    partesDaFicha.push(
      el('section', null, el('h3', null, 'Sincronização'),
        el('p', { class: 'ajuda' }, textoSincronia() || 'Ainda não sincronizou.'),
        el('button', { class: 'secundario', onclick: () => Dados.sincronizar() }, 'Sincronizar agora')),
      el('section', null, el('h3', null, `Usuário ${Dados.usuario || ''}`),
        saindo ? el('p', { class: 'ajuda' }, Dados.faltaEnviar
          ? 'Há tarefas que ainda não foram sincronizadas. Se sair agora, elas se perdem.'
          : 'As tarefas saem deste aparelho e continuam guardadas no banco.') : null,
        el('div', { class: 'acoes' },
          el('button', { onclick: () => { if (saindo) { $('#ajustes').close(); Dados.sair(); } else { saindo = true; desenharAjustes(); } } }, saindo ? 'Sair mesmo assim' : 'Sair'),
          saindo ? el('button', { onclick: () => { saindo = false; desenharAjustes(); } }, 'Ficar') : null)),
      el('div', { class: 'acoes' }, el('button', { class: 'principal', onclick: () => $('#ajustes').close() }, 'Fechar')));
    corpo.replaceChildren(...partesDaFicha);
  }
  let saindo = false;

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
  async function entrar(ev) {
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
    const listas = Dados.listas();
    const porTarefa = {};
    R.avisosEntre(listas, de, agora).filter((a) => a.evento > agora - 10 * R.MINUTO).forEach((a) => { porTarefa[a.id] = a; });
    for (const [id, s] of Object.entries(sonecas)) {
      if (s.quando > agora) delete porTarefa[id];
      else { delete sonecas[id]; if (pendente(id, s.aviso.dia)) porTarefa[id] = s.aviso; }
    }
    const registro = await navigator.serviceWorker.getRegistration();
    if (!registro) return;
    for (const a of Object.values(porTarefa)) {
      const t = acharTarefa(a.id);
      registro.showNotification(`${SINAL[t.importancia]} ${t.titulo}`, {
        body: R.textoAviso(a, agora), tag: a.id, renotify: true, requireInteraction: t.importancia === 'alta',
        icon: 'icones/icone-192.png', badge: 'icones/aviso-96.png', data: a,
        actions: [{ action: 'concluir', title: 'Concluir' }, { action: 'adiar', title: 'Adiar 10 min' }],
      });
    }
  }
  function pendente(id, dia) {
    const t = acharTarefa(id);
    return !!t && (t.tipo === 'pontual' ? !t.concluidaEm : !Dados.listas().feitas.has(R.idFeita(id, dia)));
  }
  function acaoDaNotificacao(acao, aviso) {
    if (!pendente(aviso.id, aviso.dia)) return;
    if (acao === 'concluir') marcar(acharTarefa(aviso.id), aviso.dia, true);
    if (acao === 'adiar') sonecas[aviso.id] = { quando: Date.now() + 10 * R.MINUTO, aviso };
  }

  // ---- ligar tudo ----
  $$('.abas button').forEach((b) => b.addEventListener('click', () => { tela = b.dataset.tela; desenhar(); $('#lista').scrollTop = 0; }));
  $$('.filtro button').forEach((b) => b.addEventListener('click', () => { categoria = b.dataset.categoria; lembrar('categoria', categoria); desenhar(); }));
  $('#nova').addEventListener('click', () => abrirFicha(null));
  $('#abrir-ajustes').addEventListener('click', () => { saindo = false; desenharAjustes(); $('#ajustes').showModal(); });
  $('#form-ficha').addEventListener('submit', salvarFicha);
  $('#form-ficha').addEventListener('change', ajustarFicha);
  $('#ficha-fechar').addEventListener('click', () => $('#ficha').close());
  $('#ficha-excluir').addEventListener('click', () => {
    $('#ficha-confirmar-texto').textContent = editando.tipo === 'recorrente' ? 'Excluir esta tarefa e todas as repetições?' : 'Excluir esta tarefa?';
    $('#ficha-confirmar').hidden = false;
    $('#ficha-excluir').hidden = true;
    $('#ficha').scrollTop = $('#ficha').scrollHeight;
    $('#ficha-excluir-nao').focus({ preventScroll: true });
  });
  $('#ficha-excluir-sim').addEventListener('click', excluir);
  $('#ficha-excluir-nao').addEventListener('click', () => { $('#ficha-confirmar').hidden = true; $('#ficha-excluir').hidden = false; $('#ficha-excluir').focus(); });
  $('#form-cobrar').addEventListener('submit', salvarCobrar);
  $('#cobrar-fechar').addEventListener('click', () => $('#cobrar').close());
  $('#form-entrada').addEventListener('submit', entrar);
  $('#entrada-mostrar').addEventListener('change', (ev) => { $('#entrada-senha').type = ev.target.checked ? 'text' : 'password'; });

  // Botão voltar do Android: fecha a ficha aberta ou volta para Hoje; senão, sai do app.
  window.voltar = () => {
    const aberta = $('dialog[open]');
    if (aberta) { aberta.close(); return true; }
    if (Dados.dentro && tela !== 'hoje') { tela = 'hoje'; desenhar(); return true; }
    return false;
  };

  Dados.aoMudar(desenhar);
  Dados.iniciar();
  desenhar();

  // O relógio da tela: move a faixa "Agora", vira o dia e, no navegador, solta os avisos.
  let minuto = R.horaDe(Date.now());
  setInterval(() => {
    avisarNoNavegador();
    const m = R.horaDe(Date.now());
    if (m !== minuto) { minuto = m; if (Dados.dentro) desenhar(); }
  }, 10000);

  if (!Dados.nativo && 'serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js');
    navigator.serviceWorker.addEventListener('message', (ev) => acaoDaNotificacao(ev.data.acao, ev.data.aviso));
    const m = location.hash.match(/^#acao=(concluir|adiar)&aviso=(.+)$/); // notificação clicada com a página fechada
    if (m) {
      history.replaceState(null, '', location.pathname);
      try { acaoDaNotificacao(m[1], JSON.parse(decodeURIComponent(m[2]))); } catch (e) { /* endereço estragado: ignora */ }
    }
  }
})();
