/*
 * Guarda tarefas, reuniões e responsáveis no aparelho e mantém tudo igual ao banco.
 * No navegador, isso é feito aqui. No APK, quem guarda e sincroniza é o Android (Ponte.java),
 * para os alarmes funcionarem com o app fechado; aqui só se repassa.
 *
 * Cada registro é { dados, em, sujo }: "em" é a hora da mudança e "sujo" quer dizer que falta enviar.
 */
const Dados = (() => {
  'use strict';

  const CHAVE = 'minhas-tarefas';
  const DIAS_GUARDADOS = 45; // concluídas e excluídas saem do aparelho depois disso; no banco ficam
  const nativo = window.Android || null;
  const vazio = () => ({ registros: {}, cursor: 0, token: null, usuario: null, ultimaSync: 0 });

  let estado = vazio();
  let situacao = 'parado'; // parado | sincronizando | sem_internet | erro
  let pronto = null; // listas prontas, refeitas quando algo muda
  let rodando = false;
  let repetir = false;
  let relogio = null;
  const ouvintes = [];

  function avisar() {
    pronto = null;
    ouvintes.forEach((f) => f());
  }

  // ---- aparelho ----
  function ler() {
    if (nativo) return JSON.parse(nativo.carregar());
    try {
      return Object.assign(vazio(), JSON.parse(localStorage.getItem(CHAVE) || '{}'));
    } catch (e) {
      return estado;
    }
  }
  // Relê antes de mudar: outra aba do navegador pode ter gravado nesse meio tempo.
  function alterar(mudanca) {
    estado = ler();
    mudanca(estado);
    try {
      localStorage.setItem(CHAVE, JSON.stringify(estado));
    } catch (e) { /* navegador sem armazenamento: vale enquanto a página estiver aberta */ }
    avisar();
  }

  function limparAntigos(e) {
    const limite = Regras.somarDias(Regras.dataDe(Date.now()), -DIAS_GUARDADOS);
    for (const [id, r] of Object.entries(e.registros)) {
      if (r.sujo || r.dados.k === 'feita') continue;
      const fim = r.dados.excluida ? r.em : r.dados.concluidaEm;
      if (fim && Regras.dataDe(fim) < limite) delete e.registros[id];
    }
  }

  // ---- banco ----
  const esperando = {};
  let pedidos = 0;
  window.respostaDoAndroid = (id, texto) => {
    const p = esperando[id];
    delete esperando[id];
    if (texto.startsWith('!')) p.falhou(new Error(texto.slice(1)));
    else p.ok(JSON.parse(texto));
  };

  async function chamar(funcao, argumentos) {
    if (nativo) {
      return new Promise((ok, falhou) => {
        const id = ++pedidos;
        esperando[id] = { ok, falhou };
        nativo.chamar(id, funcao, JSON.stringify(argumentos));
      });
    }
    let resposta;
    try {
      resposta = await fetch(`${CONFIG.url}/rest/v1/rpc/${funcao}`, {
        method: 'POST',
        headers: { apikey: CONFIG.chave, 'Content-Type': 'application/json' },
        body: JSON.stringify(argumentos),
      });
    } catch (e) {
      throw new Error('sem_internet');
    }
    if (!resposta.ok) throw new Error('servidor');
    return resposta.json();
  }

  // Com o app fechado, o celular só procura novidades a cada 15 minutos: isto chama ele para buscar já.
  // Urgente acorda o celular parado: fica para o que toca, ou tocaria, na próxima meia hora.
  function chamarCelular(token, enviados) {
    const agora = Date.now();
    const urgente = enviados.some(({ dados }) => {
      const base = dados.k === 'feita' ? (estado.registros[dados.tarefa] || {}).dados : dados;
      if (!base || (base.k !== 'tarefa' && base.k !== 'reuniao')) return false;
      const lista = [Object.assign({}, base, { id: 'x', em: 0, concluidaEm: null })];
      const tarefas = base.k === 'tarefa' ? lista : [], reunioes = base.k === 'reuniao' ? lista : [];
      return Regras.avisosEntre({ tarefas, reunioes, feitas: new Set() }, agora, agora + 30 * Regras.MINUTO).length > 0;
    });
    fetch(`${CONFIG.url}/functions/v1/tarefas-avisar`, {
      method: 'POST', keepalive: true, headers: { apikey: CONFIG.chave, 'Content-Type': 'application/json' }, body: JSON.stringify({ token, urgente }),
    }).catch(() => { /* sem o aviso, o celular busca na próxima vez */ });
  }

  // quieto = true é a conferida de poucos em poucos segundos: só mexe na tela e no que está guardado se algo mudou.
  async function sincronizar(quieto) {
    if (nativo) return nativo.sincronizar();
    if (!estado.token) return;
    if (rodando) { if (quieto !== true) repetir = true; return; }
    rodando = true;
    const antes = situacao;
    let mudou = quieto !== true;
    if (mudou) { situacao = 'sincronizando'; avisar(); }
    try {
      do {
        repetir = false;
        const token = estado.token;
        const enviar = Object.entries(estado.registros).filter(([, r]) => r.sujo).slice(0, 300)
          .map(([id, r]) => ({ id, dados: r.dados, em: r.em }));
        const r = await chamar('tarefas_sincronizar', { p_token: token, p_cursor: estado.cursor, p_mudancas: enviar });
        if (estado.token !== token) break; // saiu da conta enquanto esperava
        if (r.erro === 'sessao_invalida') { alterar((e) => { e.token = null; }); break; }
        if (r.erro) throw new Error('servidor');
        if (enviar.length || r.registros.length) mudou = true;
        if (!mudou) estado.ultimaSync = Date.now();
        else alterar((e) => {
          for (const x of enviar) {
            const local = e.registros[x.id];
            if (local && local.em === x.em) delete local.sujo;
          }
          for (const x of r.registros) {
            const local = e.registros[x.id];
            if (!local || x.em > local.em) e.registros[x.id] = { dados: x.dados, em: x.em };
          }
          e.cursor = Math.max(e.cursor, r.cursor);
          e.ultimaSync = Date.now();
          limparAntigos(e);
        });
        if (enviar.length) chamarCelular(token, enviar);
        if (Object.values(estado.registros).some((x) => x.sujo)) repetir = true;
      } while (repetir);
      situacao = 'parado';
    } catch (e) {
      situacao = e.message === 'sem_internet' ? 'sem_internet' : 'erro';
    }
    rodando = false;
    if (mudou || situacao !== antes) avisar();
  }

  // ---- o que a tela usa ----
  function listas() {
    if (pronto) return pronto;
    pronto = { tarefas: [], reunioes: [], pessoas: [], feitas: new Set() };
    const lista = { tarefa: pronto.tarefas, reuniao: pronto.reunioes, pessoa: pronto.pessoas };
    for (const [id, r] of Object.entries(estado.registros)) {
      if (r.dados.k === 'feita') { if (r.dados.feita) pronto.feitas.add(id); }
      else if (lista[r.dados.k] && !r.dados.excluida) lista[r.dados.k].push(Object.assign({}, r.dados, { id, em: r.em }));
    }
    pronto.pessoas.sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
    return pronto;
  }

  // mudancas: [{ id, dados }]
  function gravar(mudancas) {
    if (nativo) {
      nativo.gravar(JSON.stringify(mudancas));
      estado = ler();
      avisar();
      return;
    }
    alterar((e) => {
      for (const { id, dados } of mudancas) {
        const anterior = e.registros[id];
        // Quem muda depois de ver a versão anterior sempre vence, mesmo com o relógio atrasado.
        const em = Math.max(Date.now(), anterior ? anterior.em + 1 : 0);
        e.registros[id] = { dados, em, sujo: true };
      }
    });
    clearTimeout(relogio);
    relogio = setTimeout(sincronizar, 400);
  }

  async function abrirSessao(funcao, usuario, senha) {
    const r = await chamar(funcao, { p_usuario: usuario, p_senha: senha });
    if (r.erro) throw new Error(r.erro);
    if (nativo) {
      nativo.abrirSessao(r.token, r.usuario);
      estado = ler();
      avisar();
    } else {
      alterar((e) => {
        // Entrou outra conta neste navegador: não mistura as tarefas.
        if (e.usuario && e.usuario !== r.usuario) Object.assign(e, vazio());
        e.token = r.token;
        e.usuario = r.usuario;
        e.cursor = 0;
      });
    }
    sincronizar();
  }

  function sair() {
    const token = estado.token;
    if (nativo) {
      nativo.sair();
      estado = ler();
      avisar();
      return;
    }
    alterar((e) => Object.assign(e, vazio()));
    if (token) chamar('tarefas_sair', { p_token: token }).catch(() => {});
  }

  function iniciar() {
    if (nativo) {
      nativo.configurar(CONFIG.url, CONFIG.chave, CONFIG.aviso);
      // O Android chama quando algo muda por fora da tela: sincronização, botão da notificação, permissão.
      window.mudouNoAndroid = () => { estado = ler(); avisar(); };
      estado = ler();
      // Se o computador não consegue chamar este celular, com o app aberto ele mesmo confere.
      setInterval(() => { if (!document.hidden && estado.dentro && estado.chamado !== 'ok') nativo.sincronizar(); }, 10000);
      return;
    }
    estado = ler();
    window.addEventListener('storage', (ev) => { if (ev.key === CHAVE) { estado = ler(); avisar(); } });
    window.addEventListener('online', sincronizar);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) sincronizar(); });
    // O que muda no celular aparece aqui em até 3 segundos. Com a aba escondida, em 1 minuto: ela também avisa do que foi anotado lá.
    let ultima = Date.now();
    setInterval(() => {
      if (Date.now() - ultima < (document.hidden ? 59000 : situacao === 'parado' ? 0 : 14000)) return;
      ultima = Date.now();
      sincronizar(true);
    }, 3000);
    sincronizar();
  }

  return {
    nativo: !!nativo,
    iniciar, listas, gravar, sincronizar, sair,
    aoMudar: (f) => ouvintes.push(f),
    temConta: async () => (await chamar('tarefas_situacao', {})).tem_conta,
    entrar: (u, s) => abrirSessao('tarefas_entrar', u, s),
    criarAcesso: (u, s) => abrirSessao('tarefas_criar_acesso', u, s),
    get dentro() { return nativo ? !!estado.dentro : !!estado.token; },
    get usuario() { return estado.usuario; },
    get ultimaSync() { return estado.ultimaSync || 0; },
    get situacao() { return nativo ? estado.situacao : situacao; },
    get faltaEnviar() { return Object.values(estado.registros).some((r) => r.sujo); },
    // Dentro do APK quem abre link e mexe na área de transferência é o Android.
    abrirLink: (link) => (nativo ? nativo.abrirLink(link) : window.open(link, '_blank', 'noopener')),
    copiar: async (texto) => (nativo ? nativo.copiar(texto) : navigator.clipboard.writeText(texto)),
    colar: async () => (nativo ? nativo.colar() : navigator.clipboard.readText()),
    // Só no APK:
    get resumo() { return estado.resumo || ''; },
    get permissoes() { return estado.permissoes || {}; },
    definirResumo: (hora) => { nativo.definirResumo(hora); estado = ler(); },
    liberar: (qual) => nativo.liberar(qual),
    jaLiberei: (qual) => { nativo.confirmar(qual); estado = ler(); avisar(); },
    get versao() { return estado.versao; },
    get chamado() { return estado.chamado; }, // "ok" ou o motivo de o computador ainda não conseguir chamar este celular
    get toques() { return estado.toques || {}; }, // os sons escolhidos: { reuniao: { nome }, importante: { nome } }
    trocarToque: (qual) => nativo.trocarToque(qual),
    toquePadrao: (qual) => { nativo.toquePadrao(qual); estado = ler(); },
    testarAlarme: (qual) => nativo.testar(qual),
  };
})();
