// Imita as funções de banco/tarefas.sql na memória, para testar o APK sem tocar no banco de verdade.
import http from 'node:http';

const conta = { usuario: null, senha: null };
const sessoes = new Set();
const registros = new Map();
let ordem = 0;
let token = 0;
const abrir = () => { const t = `t${++token}`; sessoes.add(t); return { token: t, usuario: conta.usuario }; };

const FUNCOES = {
  tarefas_situacao: () => ({ tem_conta: !!conta.usuario }),
  tarefas_criar_acesso: ({ p_usuario, p_senha }) => {
    if (conta.usuario) return { erro: 'ja_existe' };
    Object.assign(conta, { usuario: p_usuario.toLowerCase(), senha: p_senha });
    return abrir();
  },
  tarefas_entrar: ({ p_usuario, p_senha }) => (p_usuario.toLowerCase() === conta.usuario && p_senha === conta.senha ? abrir() : { erro: 'acesso_negado' }),
  tarefas_sair: ({ p_token }) => { sessoes.delete(p_token); return { ok: true }; },
  tarefas_sincronizar: ({ p_token, p_cursor, p_mudancas }) => {
    if (!sessoes.has(p_token)) return { erro: 'sessao_invalida' };
    for (const m of p_mudancas) {
      const atual = registros.get(m.id);
      if (!atual || m.em > atual.em) registros.set(m.id, { ...m, ordem: ++ordem });
    }
    return { cursor: ordem, registros: [...registros.values()].filter((r) => r.ordem > p_cursor).map(({ id, dados, em }) => ({ id, dados, em })) };
  },
};

http.createServer(async (pedido, resposta) => {
  let corpo = '';
  for await (const parte of pedido) corpo += parte;
  const f = FUNCOES[pedido.url.split('/').pop()];
  resposta.writeHead(f ? 200 : 404, { 'Content-Type': 'application/json' });
  resposta.end(f ? JSON.stringify(f(JSON.parse(corpo || '{}'))) : '');
}).listen(8787, '0.0.0.0', () => console.log('banco falso na porta 8787'));
