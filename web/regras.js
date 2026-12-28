/*
 * Regras da agenda: virada do dia, repetição, prazo, avisos, paradas, a frase do campo Anote e a volta de quem ficou sem usar.
 * O APK repete em Planejador.java o que precisa funcionar com o app fechado.
 * testes/comparar.sh confere se os dois concordam; se mudar aqui, mude lá.
 *
 * Datas são textos "2026-12-24" e horas são textos "09:00", sempre no horário do aparelho.
 * "estado" é { tarefas, reunioes, pessoas, feitas, puladas, uso, parada }: feitas guarda "id|dia" das repetições já resolvidas;
 * puladas, as resolvidas com "Não vou fazer"; uso é o último dia em que a pessoa usou o app, em qualquer aparelho;
 * parada é { dia, hora, vistas }, com o que já foi respondido na última parada.
 */
(function (raiz, criar) {
  if (typeof module === 'object' && module.exports) module.exports = criar();
  else raiz.Regras = criar();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  const MINUTO = 60000;
  const DIA = 86400000;
  const ANTECEDENCIAS = [15, 5, 0]; // minutos antes; 0 é na hora
  const PARADAS = ['08:00', '13:00', '17:00'];
  const VAGAS = 5; // tarefas por parada
  const DIAS_SEM_USO = 3; // dias úteis; depois deles, quem volta escolhe o que fica para hoje
  const ESCOLHAS = 3;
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
  // Cobrança é o que depende de alguém: tem responsável ou já foi cobrado. O que se repete não tem novo prazo.
  const ehCobranca = (t) => t.k !== 'reuniao' && t.tipo === 'pontual' && !!(t.responsavel || t.cobrada);
  // Quantos prazos já foram dados além do primeiro. As de antes desta conta só têm "cobrancas", e cada uma deu um prazo.
  const vezesCobrada = (t) => (t.cobrancas == null ? Number(!!t.cobrada) : t.cobrancas);
  // "contadas" é até onde a conta foi: o Cobrei do APK até a versão 5 só soma em "cobrancas".
  const prazosAMais = (t) => (t.prazosAMais == null ? Math.max(0, vezesCobrada(t) - 1) : t.prazosAMais + (t.contadas == null ? 0 : Math.max(0, vezesCobrada(t) - t.contadas)));

  // Cobrar agora, Novo prazo: a tarefa sai de onde está e volta no dia e horário do prazo, para cobrar de novo.
  // Se já estava devendo, continua: o prazo novo é o da cobrança, não o da pessoa.
  function novoPrazo(t, hoje, hora, prazoData, prazoHora) {
    return Object.assign({}, t, {
      adiada: situacao(t, hoje).adiada,
      devendoDesde: devendoDesde(t, hoje, hora),
      prazosAMais: prazosAMais(t) + (t.prazoData ? 1 : 0),
      cobrancas: vezesCobrada(t) + 1, // as versões do APK até a 5 leem esta conta
      contadas: vezesCobrada(t) + 1,
      prazosEm: t.prazoData ? [...(t.prazosEm || []), hoje] : t.prazosEm || null, // o dia de cada prazo a mais
      data: prazoData,
      hora: prazoHora || null,
      prazoData,
      prazoHora: prazoHora || null,
      cobrada: true,
      guardada: null,
    });
  }
  // Mudar o dia: recomeça a contar dali, guardando os adiamentos que já teve e, se foi para depois, mais este. O prazo continua o mesmo.
  function mudarDia(t, hoje, data) {
    const s = situacao(t, hoje);
    return Object.assign({}, t, { data, adiada: s.adiada + (data > s.data ? 1 : 0), mudouEm: hoje, guardada: null });
  }

  // ---- volta sem acúmulo ----
  // O primeiro dia em que já se passaram 3 dias úteis inteiros sem uso; null se ninguém sabe quando foi o último.
  function ausenteDesde(uso) {
    if (!uso) return null;
    let dia = uso;
    for (let n = 0; n < DIAS_SEM_USO;) { dia = somarDias(dia, 1); if (diaUtil(dia)) n++; }
    return somarDias(dia, 1);
  }
  const ficouParaTras = (t, dia) => t.tipo === 'pontual' && !t.concluidaEm && !t.guardada && diaValido(t, t.data) < dia;
  // Está para escolher: passaram os 3 dias úteis e há o que ficou dos dias anteriores.
  function emVolta(estado, dia) {
    const desde = ausenteDesde(estado.uso);
    return !!desde && dia >= desde && estado.tarefas.some((t) => ficouParaTras(t, dia));
  }
  const atrasadas = (estado, dia) => estado.tarefas.filter((t) => ficouParaTras(t, dia))
    .sort((a, b) => pesoDe(a) - pesoDe(b) || (a.data < b.data ? -1 : a.data > b.data ? 1 : 0) || (a.criadaEm || 0) - (b.criadaEm || 0));

  // ---- o que se repete: tarefa recorrente e reunião ----
  const idFeita = (id, dia) => `${id}|${dia}`;
  const pulou = (estado, id) => !!estado.puladas && estado.puladas.has(id); // "Não vou fazer" só naquele dia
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

  function ultimasOcorrencias(t, estado, hoje, quantas) {
    const saida = [];
    for (let dia = hoje, voltas = 0; saida.length < quantas && dia >= t.data && voltas < 400; voltas++) {
      const id = idFeita(t.id, dia);
      if (ocorre(t, dia)) saida.push({ dia, feita: estado.feitas.has(id) && !pulou(estado, id), pulada: pulou(estado, id) });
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

  // O horário que vale neste dia: o da tarefa ou, sem ele, o do prazo que vence no dia.
  const prazoNoDia = (t, dia) => !!t.prazoData && !!t.prazoHora && diaValido(t, t.prazoData) === dia;
  const horaNoDia = (t, dia) => t.hora || (prazoNoDia(t, dia) ? t.prazoHora : null);

  // Fica de fora o que está guardado, o que "Não vou fazer" tirou do dia e, enquanto a pessoa não escolhe, o que ficou para trás.
  function tarefasDoDia(estado, dia, hoje) {
    const itens = [];
    const volta = emVolta(estado, hoje);
    for (const t of estado.tarefas) {
      if (t.tipo === 'pontual') {
        const s = situacao(t, hoje);
        if (s.data !== dia || (t.guardada && !s.concluida) || (volta && ficouParaTras(t, hoje))) continue;
        itens.push({ t, dia, hora: horaNoDia(t, dia), soPrazo: !t.hora && prazoNoDia(t, dia), feita: s.concluida, adiada: s.adiada });
      } else if (ocorre(t, dia) && !pulou(estado, idFeita(t.id, dia))) {
        itens.push({ t, dia, hora: t.hora || null, soPrazo: false, feita: estado.feitas.has(idFeita(t.id, dia)), adiada: 0 });
      }
    }
    return itens.sort(comparar);
  }

  // ---- o que toca sozinho: 15 minutos antes, 5 minutos antes e na hora ----
  // Reunião e tarefa importante com horário, dela ou do prazo. As outras esperam a parada.
  const tocaSozinha = (t) => t.k === 'reuniao' || (t.importancia === 'alta' && !!(t.hora || (t.prazoData && t.prazoHora)));

  // Devolve os avisos com instante depois de "de" e até "ate". De "ausente" em diante, as atrasadas não tocam.
  function avisosDaTarefa(t, feitas, de, ate, ausente) {
    const saida = [];
    if (!tocaSozinha(t) || t.guardada) return saida;
    const diaDoPrazo = t.prazoData && !t.prazoHora ? diaValido(t, t.prazoData) : null; // prazo só com o dia
    const incluir = (dia, hora, tipo) => {
      const evento = instante(dia, hora);
      for (const minutos of ANTECEDENCIAS) {
        const quando = evento - minutos * MINUTO;
        // Aviso de antes da última mudança na tarefa não vale: ela foi criada ou alterada depois dele.
        if (quando > de && quando <= ate && quando > (t.em || 0)) {
          saida.push({ id: t.id, dia, hora, tipo, prazoHoje: diaDoPrazo === dia, instante: quando, evento });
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
          const vale = dia === marcada || (dia > marcada && !pula(t, dia) && !(ausente && dia >= ausente));
          if (vale) incluir(dia, t.hora, t.cobrada ? 'cobrar' : 'tarefa');
        }
      }
      const mesmoHorario = t.hora === t.prazoHora && t.prazoData >= t.data;
      if (t.prazoData && t.prazoHora && !mesmoHorario) incluir(diaValido(t, t.prazoData), t.prazoHora, 'prazo');
    } else {
      for (let dia = primeiro; dia <= ultimo; dia = somarDias(dia, 1)) {
        if (ocorre(t, dia) && !feitas.has(idFeita(t.id, dia))) incluir(dia, t.hora, 'tarefa');
      }
    }
    return saida;
  }

  function avisosEntre(estado, de, ate) {
    const todos = [];
    const ausente = ausenteDesde(estado.uso);
    for (const t of estado.tarefas) todos.push(...avisosDaTarefa(t, estado.feitas, de, ate, ausente));
    for (const t of estado.reunioes || []) todos.push(...avisosDaTarefa(t, estado.feitas, de, ate, ausente));
    return todos.sort((a, b) => a.instante - b.instante || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
  }

  function proximoAviso(estado, depois) {
    return avisosEntre(estado, depois, depois + 45 * DIA)[0] || null;
  }

  // ---- paradas das 8h, 13h e 17h ----
  // Tudo o que falta fazer no dia espera a parada. A importante com horário só entra depois que tocou e ficou sem resposta.
  function esperaNaParada(t, dia, parada) {
    if (!tocaSozinha(t)) return true;
    const [marcada, hora] = t.tipo === 'recorrente' ? [dia, t.hora] : t.hora ? [diaValido(t, t.data), t.hora] : [diaValido(t, t.prazoData), t.prazoHora];
    return marcada < dia || (marcada === dia && hora < parada);
  }
  // Até 5: primeiro as que têm horário antes da próxima parada, na ordem dele; depois por importância e, no empate, a mais antiga.
  function tarefasDaParada(estado, dia, parada) {
    const proxima = PARADAS[PARADAS.indexOf(parada) + 1] || '24:00';
    const cedo = (i) => !!i.hora && i.hora < proxima;
    return tarefasDoDia(estado, dia, dia).filter((i) => !i.feita && esperaNaParada(i.t, dia, parada)).sort((a, b) => cedo(b) - cedo(a)
      || (cedo(a) && a.hora !== b.hora ? (a.hora < b.hora ? -1 : 1) : 0) || pesoDe(a.t) - pesoDe(b.t)
      || (a.t.criadaEm || 0) - (b.t.criadaEm || 0) || (a.t.id < b.t.id ? -1 : 1)).slice(0, VAGAS);
  }

  // As paradas depois de "de" e até "ate" que têm tarefa. Enquanto a pessoa não volta, no lugar delas vem
  // um aviso só, às 8h dos dias úteis, chamando para escolher.
  function paradasEntre(estado, de, ate) {
    const saida = [];
    for (let dia = dataDe(de); dia <= dataDe(ate); dia = somarDias(dia, 1)) {
      const volta = emVolta(estado, dia);
      for (const hora of PARADAS) {
        const quando = instante(dia, hora);
        if (quando <= de || quando > ate) continue;
        if (volta && (hora !== PARADAS[0] || !diaUtil(dia))) continue;
        const tarefas = volta ? atrasadas(estado, dia) : tarefasDaParada(estado, dia, hora).map((i) => i.t);
        if (tarefas.length) saida.push({ tipo: volta ? 'volta' : 'parada', dia, hora, instante: quando, ids: tarefas.map((t) => t.id) });
      }
    }
    return saida;
  }

  // O que falta responder numa parada que já tocou: sai o que foi resolvido ou respondido em qualquer aparelho.
  function faltaNaParada(estado, parada, hoje) {
    if (parada.dia !== hoje) return [];
    const r = estado.parada;
    const vistas = r && r.dia === parada.dia && r.hora === parada.hora ? r.vistas : [];
    const itens = tarefasDoDia(estado, hoje, hoje);
    return parada.ids.filter((id) => !vistas.includes(id)).map((id) => itens.find((i) => i.t.id === id && !i.feita)).filter(Boolean);
  }

  // Em que paradas a tarefa aparece: a primeira que vem e, se ela tem horário mais tarde, a última antes dele. { dia, horas } ou null.
  function paradasDaTarefa(t, depois) {
    const hoje = dataDe(depois);
    for (let n = 0, dia = t.data > hoje ? t.data : hoje; n < 400; n++, dia = somarDias(dia, 1)) {
      if (t.tipo === 'recorrente' ? !ocorre(t, dia) : situacao(t, dia).data !== dia) continue;
      const deste = PARADAS.filter((p) => instante(dia, p) > depois && esperaNaParada(t, dia, p));
      if (!deste.length) continue;
      const hora = horaNoDia(t, dia);
      const antes = deste.filter((p) => hora && p <= hora).pop() || deste[0];
      return { dia, horas: antes === deste[0] ? [antes] : [deste[0], antes] };
    }
    return null;
  }

  // O que toca sozinho toca como despertador, cada um com o seu som. A parada faz um som curto.
  const toqueDe = (t) => (t.k === 'reuniao' ? 'reuniao' : 'importante');

  function textoAviso(aviso, agora) {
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

  // ---- anotar em uma frase ----
  // "João enviar fotos da frota até sexta 14h importante". O que não der para entender fica no nome da tarefa.
  const DIAS = ['domingo', 'segunda', 'terca', 'quarta', 'quinta', 'sexta', 'sabado'];
  const MESES = ['janeiro', 'fevereiro', 'marco', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const semAcento = (s) => s.replace(/[\u00C0-\u017F]/g, (c) => c.normalize('NFD')[0]).toLowerCase(); // mantém o tamanho: as posições valem nos dois textos
  const FIM = '(?![\\w/:])';
  const NOME_DO_DIA = `(?:hoje|depois de amanha|amanha|(?:${DIAS.join('|')})(?:[- ]?feira)?(?:\\sque vem)?|(?:dia\\s)?\\d{1,2}/\\d{1,2}(?:/\\d{4}|/\\d{2})?|(?:dia\\s)?\\d{1,2}\\sde\\s(?:${MESES.join('|')})(?:\\sde\\s\\d{4})?|dia\\s\\d{1,2})${FIM}`;
  const QUANDO = (() => {
    const periodo = '(?:\\sda\\s(?:manha|tarde|noite))?';
    const hora = `(?:(?:(?:para|pra)\\s)?(?:(?:a partir das|pelas|pras|as|a(?=\\s0?1(?!\\d)))\\s)?\\d{1,2}(?::[0-5]\\d|\\s?(?:horas?|hrs|hs|h)(?:[0-5]\\d|\\se\\s(?:[0-5]\\d|meia))?)${periodo}`
      + `|(?:para\\s|pra\\s)?as\\s\\d{1,2}(?:\\se\\s(?:[0-5]\\d|meia))?${periodo})${FIM}`;
    const dia = `(?:(?:para|pra|pro|na|no|nesta|neste|nessa|nesse|esta|essa|este|esse|proxima|proximo|em|a partir de|o|a)\\s)*${NOME_DO_DIA}`;
    return new RegExp(`(ate\\s)?(?:(${dia})(?:,?\\s(${hora}))?|(${hora})(?:\\s(?:de\\s)?(${dia}))?)`, 'y');
  })();
  const OUTRA_HORA = /\s?(?:as|a|ate|e|-)\s?\d{1,2}(?:\s?h|:)/y; // "14h às 16h"
  const OUTRO_DIA = new RegExp(`(?:\\s(?:a|ate|e)|,)\\s(?:a\\s)?${NOME_DO_DIA}`, 'y'); // "segunda a sexta"
  const DE_ALGO = /(?:^|\s)(?:d[eao]s?|d[eo]st[ea]|dess[ea]|tod[ao]s?|cada|ultim[ao]|outr[ao]|em|por|sobre|durante|entre|apos|daqui a)\s$/; // "relatório de sexta", "toda sexta", "em 8 horas": é parte do nome
  const ORDINAL = /\s(?:via|etapa|parcela|fase|vez|turma|parte|opcao|chamada|edicao|quinzena|semana|visita|tentativa|versao|rodada|remessa|revisao)(?!\w)/y; // "segunda via"
  const LIGACAO = /(?:^|\s)(?:d[eao]s?|com|para|pra|pro|ao?s?|o|e|por|pel[ao]|sobre|n[ao]|em|entre|sem)\s$/;

  function lerDia(texto, hoje) {
    const s = texto.replace(/\sque vem$/, '');
    if (/hoje$/.test(s)) return hoje;
    if (/amanha$/.test(s)) return somarDias(hoje, /depois de amanha$/.test(s) ? 2 : 1);
    const semana = DIAS.findIndex((d) => new RegExp(`${d}(?:[- ]?feira)?$`).test(s));
    if (semana >= 0) return somarDias(hoje, ((semana - diaDaSemana(hoje) + 6) % 7) + 1); // na própria sexta, "sexta" é a que vem
    const [, d, m, curto, nome, longo] = s.match(/(\d{1,2})(?:\/(\d{1,2})(?:\/(\d{2,4}))?|\sde\s([a-z]+)(?:\sde\s(\d{4}))?)?$/);
    const a = curto || longo;
    const mes = m ? Number(m) : nome ? MESES.indexOf(nome) + 1 : 0;
    const ano = a ? Number(a.length === 2 ? `20${a}` : a) : Number(hoje.slice(0, 4));
    const monta = (y, x) => (x >= 1 && x <= 12 && d >= 1 && d <= ultimoDiaDoMes(`${y}-${dois(x)}-01`) ? `${y}-${dois(x)}-${dois(Number(d))}` : null);
    if (mes) { // sem o ano, o próximo que ainda vem
      const certo = monta(ano, mes);
      return certo && !a && certo < hoje ? monta(ano + 1, mes) : certo;
    }
    const deste = Number(hoje.slice(5, 7)); // "dia 28"
    if (Number(d) >= Number(hoje.slice(8))) return monta(ano, deste);
    return monta(deste === 12 ? ano + 1 : ano, (deste % 12) + 1);
  }
  function lerHora(s) {
    const [, h, junto, e, periodo] = s.match(/(\d{1,2})(?:(?::|\s?(?:horas?|hrs|hs|h))(\d{2})?)?(?:\se\s(\d{2}|meia))?(?:\sda\s(manha|tarde|noite))?$/);
    if (Number(h) < 6 && !periodo && !/(?:^|\s)(?:as|a|pelas|das|pras)\s\d/.test(s)) return null; // "treinamento 2h" é quanto dura, não de madrugada
    const horas = Number(h) + (/tarde|noite/.test(periodo || '') && Number(h) < 12 ? 12 : 0);
    return horas < 24 ? `${dois(horas)}:${junto || (e === 'meia' ? '30' : e) || '00'}` : null;
  }

  // Nome de quem já está cadastrado, no começo ou no fim da frase: o nome inteiro, ou o primeiro quando só uma pessoa tem.
  // Devolve { id, resto }: o que sobra da frase sem o nome.
  function lerNome(frase, pessoas) {
    const s = semAcento(frase);
    const primeiro = (p) => semAcento(p.nome).split(' ')[0];
    const nomes = [];
    for (const p of pessoas) {
      nomes.push([semAcento(p.nome), p.id]);
      if (pessoas.filter((x) => primeiro(x) === primeiro(p)).length === 1) nomes.push([primeiro(p), p.id]);
    }
    const cobrar = (s.match(/^cobrar\s(?:(?:d[eao]|[ao]o?)\s)?/) || [''])[0].length; // "Cobrar João as fotos": o nome fica na frase
    for (const [nome, id] of nomes.sort((a, b) => b[0].length - a[0].length)) {
      if (cobrar && s.startsWith(nome, cobrar) && !/^\w/.test(s.slice(cobrar + nome.length))) return { id, resto: frase };
      if (s.startsWith(nome) && /^[\s,:;-]+(?!e\s)/.test(s.slice(nome.length))) return { id, resto: frase.slice(nome.length) };
      if (s.endsWith(` ${nome}`) && !LIGACAO.test(s.slice(0, -nome.length))) {
        const resto = frase.slice(0, -nome.length);
        return { id, resto: /\s\S/.test(resto.trim()) ? resto : frase }; // "Ligar João": sem o nome, a tarefa não diria nada
      }
    }
    return null;
  }
  const limpar = (s) => s.replace(/\s+/g, ' ').replace(/\s+([,.;:])/g, '$1').replace(/^[\s,.;:-]+|[\s,;:-]+$/g, '');

  // diaPadrao é o dia à mostra na tela. Sem dia dito, o horário que já passou fica para o dia seguinte.
  function lerFrase(texto, pessoas, hoje, agora, diaPadrao, categoria) {
    const frase = texto.trim().replace(/\s+/g, ' ');
    const s = semAcento(frase);
    const d = { titulo: '', responsavel: null, importancia: 'media', data: null, hora: null, prazoData: null, prazoHora: null };
    const segue = (padrao, onde) => { padrao.lastIndex = onde; return padrao.test(s) ? padrao.lastIndex : 0; };
    let resto = '';
    for (let i = 0; i < frase.length;) {
      QUANDO.lastIndex = i;
      const m = (i === 0 || s[i - 1] === ' ') && QUANDO.exec(s);
      if (!m) { resto += frase[i++]; continue; }
      const fim = i + m[0].length;
      const [dia, hora] = [m[2] || m[5], m[3] || m[4]];
      const faixa = (hora && segue(OUTRA_HORA, fim)) || (dia && !hora && segue(OUTRO_DIA, fim));
      // "conferir as 14 equipes": sem acento e sem "h", o "as" só é horário no fim da frase.
      const semH = hora && /^(?:para\s|pra\s)?as\s\d{1,2}(?:\se\s.*)?$/.test(hora) && !/às/i.test(frase.slice(i, fim)) && fim < s.length;
      const lido = { dia: dia && lerDia(dia, hoje), hora: hora && lerHora(hora) };
      const jaTem = m[1] ? d.prazoData || d.prazoHora : (dia && d.data) || (hora && d.hora);
      const ordinal = dia && !hora && /(?:segunda|terca|quarta|quinta|sexta)$/.test(dia) && segue(ORDINAL, fim);
      const fica = faixa || semH || jaTem || ordinal || DE_ALGO.test(s.slice(0, i)) || (dia && !lido.dia) || (hora && !lido.hora);
      if (!fica && m[1]) Object.assign(d, { prazoData: lido.dia || null, prazoHora: lido.hora || null });
      else if (!fica) Object.assign(d, dia && { data: lido.dia }, hora && { hora: lido.hora });
      const ate = faixa || fim;
      if (fica) resto += frase.slice(i, ate); // não entendi: fica no nome
      i = ate;
    }

    if (/(?:^|\s)importante(?!\w)/.test(semAcento(resto))) d.importancia = 'alta';
    for (let antes = null; antes !== resto;) { // nas pontas, "importante" e o nome da pessoa saem; no meio, fazem parte da frase
      antes = resto = limpar(resto);
      const sem = semAcento(resto);
      if (/^importante[\s,:;-]/.test(sem)) resto = resto.slice(10);
      else if (/\simportante[.!]*$/.test(sem)) resto = resto.slice(0, sem.lastIndexOf('importante'));
      else {
        const nome = !d.responsavel && lerNome(resto, pessoas);
        if (nome && limpar(nome.resto)) { d.responsavel = nome.id; resto = nome.resto; }
      }
    }
    d.titulo = resto && resto[0].toUpperCase() + resto.slice(1);

    if (!d.data) {
      const semDia = diaPadrao > hoje ? diaPadrao : proximoValido({ categoria }, hoje);
      d.data = d.prazoData && d.prazoData < semDia ? hoje : semDia;
      const limite = d.hora || (!d.prazoData && d.prazoHora);
      if (d.data === hoje && limite && limite <= agora) d.data = proximoValido({ categoria }, somarDias(hoje, 1));
    }
    if (d.prazoHora && !d.prazoData) d.prazoData = d.data;
    if (d.prazoData && d.prazoData < d.data) d.data = d.prazoData;
    return d;
  }

  return {
    MINUTO, somarDias, diferencaDias, diaDaSemana, ultimoDiaDoMes, dataDe, horaDe, instante,
    feriado, pula, diaValido, proximoValido, diaUtil, situacao, devendoDesde, ehCobranca, prazosAMais, novoPrazo, mudarDia,
    idFeita, repete, ocorre, ultimasOcorrencias, minutos, horaMais, agendaDoDia, tarefasDoDia, abertasPorPessoa,
    PARADAS, ESCOLHAS, ausenteDesde, emVolta, atrasadas, tocaSozinha, tarefasDaParada, paradasEntre, faltaNaParada, paradasDaTarefa,
    avisosEntre, proximoAviso, toqueDe, textoAviso, lerLink, servicoDoLink, lerAnotacao, lerFrase,
  };
});
