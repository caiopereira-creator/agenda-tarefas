/*
 * Regras da agenda: virada do dia, repetição, prazo e avisos.
 * O APK repete as regras de aviso em Planejador.java, porque o alarme toca com o app fechado.
 * testes/regras.test.js compara os dois; se mudar aqui, mude lá.
 *
 * Datas são textos "2026-12-24" e horas são textos "09:00", sempre no horário do aparelho.
 * "estado" é { tarefas, reunioes, pessoas, feitas }: feitas guarda "id|dia" das repetições já resolvidas.
 */
(function (raiz, criar) {
  if (typeof module === 'object' && module.exports) module.exports = criar();
  else raiz.Regras = criar();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MINUTO = 60000;
  const DIA = 86400000;
  const ANTECEDENCIAS = [15, 5, 0]; // minutos antes; 0 é na hora
  const NA_HORA = [0];
  const MANHA = '08:00'; // quando avisar do que só tem o dia
  const PESO = { alta: 0, media: 1, baixa: 2 };
  const pesoDe = (t) => (t.k === 'reuniao' ? 0 : PESO[t.importancia]); // reunião não tem importância: vem primeiro

  const dois = (n) => String(n).padStart(2, '0');

  // ---- datas ----
  function numero(data) {
    const [a, m, d] = data.split('-').map(Number);
    return Date.UTC(a, m - 1, d) / DIA;
  }
  const texto = (n) => new Date(n * DIA).toISOString().slice(0, 10);
  const somarDias = (data, n) => texto(numero(data) + n);
  const diferencaDias = (a, b) => numero(a) - numero(b);
  const diaDaSemana = (data) => (((numero(data) + 4) % 7) + 7) % 7; // 0 = domingo
  function ultimoDiaDoMes(data) {
    const [a, m] = data.split('-').map(Number);
    return new Date(Date.UTC(a, m, 0)).getUTCDate();
  }
  function dataDe(ms) {
    const d = new Date(ms);
    return `${d.getFullYear()}-${dois(d.getMonth() + 1)}-${dois(d.getDate())}`;
  }
  function horaDe(ms) {
    const d = new Date(ms);
    return `${dois(d.getHours())}:${dois(d.getMinutes())}`;
  }
  function instante(data, hora) {
    const [a, m, d] = data.split('-').map(Number);
    const [h, min] = hora.split(':').map(Number);
    return new Date(a, m - 1, d, h, min).getTime();
  }

  // ---- feriados: nacionais e da Bahia ----
  // São João é municipal por lei, mas entra porque a Bahia para. Carnaval e Corpus Christi são ponto facultativo e ficam de fora.
  const FERIADOS = {
    '01-01': 'Confraternização Universal', '04-21': 'Tiradentes', '05-01': 'Dia do Trabalho', '06-24': 'São João',
    '07-02': 'Independência da Bahia', '09-07': 'Independência do Brasil', '10-12': 'Nossa Senhora Aparecida', '11-02': 'Finados',
    '11-15': 'Proclamação da República', '11-20': 'Consciência Negra', '12-25': 'Natal',
  };
  function pascoa(ano) {
    const a = ano % 19, b = Math.floor(ano / 100), c = ano % 100, d = Math.floor(b / 4), e = b % 4;
    const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3), h = (19 * a + b - d - g + 15) % 30;
    const i = Math.floor(c / 4), k = c % 4, l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
    const n = h + l - 7 * m + 114;
    return `${ano}-${dois(Math.floor(n / 31))}-${dois((n % 31) + 1)}`;
  }
  function feriado(data) { // o nome do feriado, ou null
    return FERIADOS[data.slice(5)] || (data === somarDias(pascoa(Number(data.slice(0, 4))), -2) ? 'Sexta-feira Santa' : null);
  }
  // Sábado, domingo e feriado não contam para o que é da Sirtec. O que é pessoal continua valendo: um remédio não folga.
  const diaUtil = (dia) => diaDaSemana(dia) % 6 !== 0 && !feriado(dia);
  const ehFeriado = (t, dia) => t.categoria !== 'pessoal' && !!feriado(dia);
  const pula = (t, dia) => t.categoria !== 'pessoal' && !diaUtil(dia);
  function proximoValido(t, dia) { // o próprio dia ou o primeiro depois dele que conta
    while (pula(t, dia)) dia = somarDias(dia, 1);
    return dia;
  }
  // O dia que a pessoa escolheu: vale até no fim de semana. Só o feriado passa para o próximo dia que conta.
  const diaValido = (t, dia) => (ehFeriado(t, dia) ? proximoValido(t, dia) : dia);
  function diasValidos(t, de, ate) { // quantos dias depois de "de" e até "ate" contam
    let n = 0;
    for (let dia = de; dia < ate;) { dia = somarDias(dia, 1); if (!pula(t, dia)) n++; }
    return n;
  }

  // ---- tarefa pontual ----
  // A virada do dia é calculada, não gravada: quem não foi concluída aparece sempre no dia de hoje.
  function situacao(t, hoje) {
    const marcada = diaValido(t, t.data);
    const feitaEm = t.concluidaEm ? dataDe(t.concluidaEm) : null;
    const agora = feitaEm || (hoje > marcada ? proximoValido(t, hoje) : marcada);
    const passou = agora > marcada;
    return { data: agora, adiada: (t.adiada || 0) + (passou ? diasValidos(t, marcada, agora) : 0), concluida: !!feitaEm };
  }

  // Desde que dia a tarefa está devendo: passou do prazo ou, sem prazo, do dia e horário dela. Null se está em dia.
  // Da recorrente só conta a de hoje: a que não foi feita ontem não se acumula.
  function devendoDesde(t, hoje, hora, feitas) {
    if (t.tipo === 'recorrente') return t.hora && t.hora < hora && ocorre(t, hoje) && !feitas.has(idFeita(t.id, hoje)) ? hoje : null;
    if (t.concluidaEm) return null;
    if (t.devendoDesde) return t.devendoDesde;
    const dia = diaValido(t, t.prazoData || t.data);
    const limite = t.prazoData ? t.prazoHora : t.hora;
    return dia < hoje || (dia === hoje && !!limite && limite < hora) ? dia : null;
  }
  const vezesCobrada = (t) => (t.cobrancas == null ? Number(!!t.cobrada) : t.cobrancas); // as antigas não têm a conta

  // Cobrei: a tarefa sai de onde está e volta no dia e horário do prazo, para cobrar de novo.
  // Se já estava devendo, continua: o prazo novo é o da cobrança, não o da pessoa.
  function cobrar(t, hoje, hora, prazoData, prazoHora) {
    return Object.assign({}, t, {
      adiada: situacao(t, hoje).adiada,
      devendoDesde: devendoDesde(t, hoje, hora),
      cobrancas: vezesCobrada(t) + 1,
      data: prazoData,
      hora: prazoHora || null,
      prazoData,
      prazoHora: prazoHora || null,
      cobrada: true,
    });
  }

  // ---- o que se repete: tarefa recorrente e reunião ----
  const idFeita = (id, dia) => `${id}|${dia}`;
  const repete = (t) => (t.k === 'reuniao' ? !!t.frequencia : t.tipo === 'recorrente');

  function ocorre(t, dia) {
    if (t.k === 'reuniao' && !t.frequencia) return dia === t.data;
    if (!repete(t) || dia < t.data) return false;
    if (t.frequencia === 'mensal') return ocorreNoMes(t, dia, dia) || ocorreNoMes(t, dia, somarDias(`${dia.slice(0, 7)}-01`, -1));
    if (t.frequencia === 'diaria') return !pula(t, dia);
    return t.frequencia === 'semanal' && (t.diasSemana || []).includes(diaDaSemana(dia)) && !ehFeriado(t, dia); // sábado marcado na lista vale
  }
  // Todo mês: se cair em dia que não conta, a tarefa passa para o próximo, para não se perder até o outro mês. A reunião não acontece.
  function ocorreNoMes(t, dia, mes) {
    const marcado = `${mes.slice(0, 7)}-${dois(Math.min(t.diaMes, ultimoDiaDoMes(mes)))}`;
    if (marcado < t.data || (t.k === 'reuniao' && pula(t, marcado))) return false;
    return dia === proximoValido(t, marcado);
  }

  function ultimasOcorrencias(t, feitas, hoje, quantas) {
    const saida = [];
    for (let dia = hoje, voltas = 0; saida.length < quantas && dia >= t.data && voltas < 400; voltas++) {
      if (ocorre(t, dia)) saida.push({ dia, feita: feitas.has(idFeita(t.id, dia)) });
      dia = somarDias(dia, -1);
    }
    return saida.reverse();
  }

  // ---- listas ----
  const minutos = (hora) => Number(hora.slice(0, 2)) * 60 + Number(hora.slice(3));
  function horaMais(hora, soma) { // não passa da meia-noite
    const m = Math.min(minutos(hora) + soma, 23 * 60 + 59);
    return `${dois(Math.floor(m / 60))}:${dois(m % 60)}`;
  }

  function comparar(a, b) {
    if (a.hora !== b.hora) {
      if (!a.hora) return 1;
      if (!b.hora) return -1;
      return a.hora < b.hora ? -1 : 1;
    }
    return pesoDe(a.t) - pesoDe(b.t) || (a.t.criadaEm || 0) - (b.t.criadaEm || 0);
  }

  // Tudo o que aparece num dia: tarefas e reuniões, com horário primeiro.
  function agendaDoDia(estado, dia, hoje) {
    const itens = tarefasDoDia(estado, dia, hoje);
    for (const t of estado.reunioes || []) {
      if (ocorre(t, dia)) itens.push({ t, dia, hora: t.hora, reuniao: true, feita: false, soPrazo: false, adiada: 0 });
    }
    return itens.sort(comparar);
  }

  // Tarefas em aberto de cada pessoa. A chave '' é das que estão sem responsável (ou com um que foi excluído).
  function abertasPorPessoa(estado) {
    const saida = { '': [] };
    for (const p of estado.pessoas) saida[p.id] = [];
    for (const t of estado.tarefas) {
      if (t.tipo === 'pontual' && t.concluidaEm) continue;
      (saida[t.responsavel] || saida['']).push(t);
    }
    return saida;
  }

  function tarefasDoDia(estado, dia, hoje) {
    const itens = [];
    for (const t of estado.tarefas) {
      if (t.tipo === 'pontual') {
        const s = situacao(t, hoje);
        if (s.data !== dia) continue;
        const soPrazo = !t.hora && !!t.prazoHora && !!t.prazoData && diaValido(t, t.prazoData) === dia;
        itens.push({ t, dia, hora: t.hora || (soPrazo ? t.prazoHora : null), soPrazo, feita: s.concluida, adiada: s.adiada });
      } else if (ocorre(t, dia)) {
        itens.push({ t, dia, hora: t.hora || null, soPrazo: false, feita: estado.feitas.has(idFeita(t.id, dia)), adiada: 0 });
      }
    }
    return itens.sort(comparar);
  }

  // ---- avisos: 15 minutos antes, 5 minutos antes e na hora ----
  // Tarefa sem horário: a primeira manhã, do dia dela em diante, que ainda não tinha passado quando ela foi anotada.
  function manhaDaTarefa(t) {
    const anotada = dataDe(t.em || 0);
    const dia = anotada > t.data ? proximoValido(t, anotada) : diaValido(t, t.data);
    return instante(dia, MANHA) > (t.em || 0) ? dia : proximoValido(t, somarDias(dia, 1));
  }

  // Devolve os avisos com instante depois de "de" e até "ate".
  function avisosDaTarefa(t, feitas, de, ate) {
    const saida = [];
    const diaDoPrazo = t.prazoData && !t.prazoHora ? diaValido(t, t.prazoData) : null; // prazo só com o dia
    const incluir = (dia, hora, tipo, antecedencias) => {
      const evento = instante(dia, hora);
      for (const minutos of antecedencias || ANTECEDENCIAS) {
        const quando = evento - minutos * MINUTO;
        // Aviso de antes da última mudança na tarefa não vale: ela foi criada ou alterada depois dele.
        if (quando > de && quando <= ate && quando > (t.em || 0)) {
          saida.push({ id: t.id, dia, hora, tipo, prazoHoje: diaDoPrazo === dia && !!t.hora, instante: quando, evento });
        }
      }
    };
    const inicio = dataDe(de);
    const primeiro = inicio > t.data ? inicio : t.data;
    const ultimo = dataDe(ate + ANTECEDENCIAS[0] * MINUTO);
    if (t.k === 'reuniao') {
      for (let dia = primeiro; dia <= ultimo; dia = somarDias(dia, 1)) {
        if (!t.frequencia && dia > t.data) break;
        if (ocorre(t, dia) && !feitas.has(idFeita(t.id, dia))) incluir(dia, t.hora, 'reuniao');
      }
    } else if (t.tipo === 'pontual') {
      if (t.concluidaEm) return saida;
      if (t.hora) {
        const marcada = diaValido(t, t.data);
        for (let dia = primeiro; dia <= ultimo; dia = somarDias(dia, 1)) {
          if (dia === marcada || (dia > marcada && !pula(t, dia))) incluir(dia, t.hora, t.cobrada ? 'cobrar' : 'tarefa');
        }
      }
      const mesmoHorario = t.hora === t.prazoHora && t.prazoData >= t.data;
      if (t.prazoData && t.prazoHora && !mesmoHorario) incluir(diaValido(t, t.prazoData), t.prazoHora, 'prazo');
      if (!t.hora) { // só o dia: avisa uma vez, de manhã. Nos dias seguintes ela fica no resumo da manhã.
        if (diaDoPrazo) incluir(diaDoPrazo, MANHA, t.cobrada ? 'cobrarNoDia' : 'prazoDoDia', NA_HORA);
        const doDia = manhaDaTarefa(t);
        if (doDia !== diaDoPrazo) incluir(doDia, MANHA, 'noDia', NA_HORA);
      }
    } else {
      for (let dia = primeiro; dia <= ultimo; dia = somarDias(dia, 1)) {
        if (ocorre(t, dia) && !feitas.has(idFeita(t.id, dia))) incluir(dia, t.hora || MANHA, t.hora ? 'tarefa' : 'noDia', t.hora ? ANTECEDENCIAS : NA_HORA);
      }
    }
    return saida;
  }

  function avisosEntre(estado, de, ate) {
    const todos = [];
    for (const t of estado.tarefas) todos.push(...avisosDaTarefa(t, estado.feitas, de, ate));
    for (const t of estado.reunioes || []) todos.push(...avisosDaTarefa(t, estado.feitas, de, ate));
    return todos.sort((a, b) => a.instante - b.instante || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  function proximoAviso(estado, depois) {
    return avisosEntre(estado, depois, depois + 45 * DIA)[0] || null;
  }

  // Reunião e tarefa importante tocam como despertador, cada uma com o seu som; as outras fazem um som curto.
  const toqueDe = (t) => (t.k === 'reuniao' ? 'reuniao' : t.importancia === 'alta' ? 'importante' : 'rapido');

  function textoAviso(aviso, agora) {
    if (aviso.tipo === 'noDia') return 'É para hoje';
    if (aviso.tipo === 'prazoDoDia') return 'O prazo é hoje';
    if (aviso.tipo === 'cobrarNoDia') return 'Cobrar de novo hoje';
    const falta = Math.round((aviso.evento - agora) / MINUTO);
    const quando = falta > 1 ? `faltam ${falta} minutos` : falta === 1 ? 'falta 1 minuto' : falta === 0 ? 'é agora' : 'já passou do horário';
    const inicio = { cobrar: 'Cobrar de novo às', prazo: 'Prazo às', reuniao: 'Reunião às' }[aviso.tipo] || 'Às';
    return `${inicio} ${aviso.hora}, ${quando}${aviso.prazoHoje ? '. O prazo é hoje' : ''}`;
  }

  // ---- link da reunião ----
  // Aceita o convite inteiro colado: aproveita o primeiro endereço que achar. Só http e https.
  function lerLink(texto) {
    const s = String(texto || '').trim();
    if (!s) return null;
    const achado = s.match(/https?:\/\/[^\s<>"']+/i);
    const candidato = achado ? achado[0].replace(/[).,;]+$/, '') : /^[\w-]+(\.[\w-]+)+([/?#]\S*)?$/.test(s) ? `https://${s}` : null;
    if (!candidato) return null;
    try {
      const u = new URL(candidato);
      return u.protocol === 'https:' || u.protocol === 'http:' ? u.href : null;
    } catch (e) {
      return null;
    }
  }
  const REUNIAO = ['Google Meet', 'Microsoft Teams', 'Zoom', 'WhatsApp', 'Webex'];
  function servicoDoLink(link) {
    const h = new URL(link).hostname.replace(/^www\./, '');
    if (h === 'meet.google.com') return 'Google Meet';
    if (/(^|\.)teams\.(microsoft|live)\.com$/.test(h)) return 'Microsoft Teams';
    if (/(^|\.)zoom\.us$/.test(h)) return 'Zoom';
    if (/(^|\.)whatsapp\.com$/.test(h)) return 'WhatsApp';
    if (/(^|\.)webex\.com$/.test(h)) return 'Webex';
    return h;
  }

  // O campo "Anote ou cole um link de reunião". Link de reunião começa uma reunião; o resto é uma tarefa.
  function lerAnotacao(texto) {
    const s = String(texto || '').trim().replace(/\s+/g, ' ');
    const link = lerLink(s);
    const resto = s.replace(/https?:\/\/\S+/i, '').trim(); // sem https, o endereço continua aqui
    if (link && (REUNIAO.includes(servicoDoLink(link)) || !resto)) {
      const nome = resto === s ? '' : resto.replace(/^[\s:;,.-]+|[\s:;,.-]+$/g, '');
      return { k: 'reuniao', link, titulo: nome.length > 60 ? '' : nome }; // texto longo é o convite inteiro, não o nome
    }
    return { k: 'tarefa', titulo: s.slice(0, 200) };
  }

  return {
    MINUTO, somarDias, diferencaDias, diaDaSemana, ultimoDiaDoMes, dataDe, horaDe, instante,
    feriado, diaValido, situacao, devendoDesde, vezesCobrada, cobrar, idFeita, repete, ocorre, ultimasOcorrencias, minutos, horaMais, agendaDoDia, tarefasDoDia,
    abertasPorPessoa, avisosEntre, proximoAviso, toqueDe, textoAviso, lerLink, servicoDoLink, lerAnotacao,
  };
});
