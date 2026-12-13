// Chat e alertas das três plataformas num feed só, com moderação (apagar, silenciar, banir), caixa de envio e os extras:
// busca e filtro por usuário, mensagens fixadas e lista de silenciados e banidos (com desfazer). Os eventos
// vêm do Streamer.bot (streamerbot.js) e as ações saem pela ação `Painel: Chat` (acoes.js). Mensagens apagadas ou de quem
// foi punido ficam riscadas; o feed guarda no máximo MAX_ITENS linhas.
import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { assinarStreamerbot } from './streamerbot.js';
import { passaNaAba } from './alertas.js';
import { lerConfig } from './configuracoes.js';
import { plataformaDe } from './plataformas.js';
import { decidirResgate, definirModoDoChat, executarChat, lerRecompensas, pularVoz, responderMensagem, temControlesAgora, NOME_DA_PLATAFORMA, PLATAFORMAS_DO_DOCK } from './acoes.js';
import { ler, gravar } from './armazenamento.js';
import FilaDeResgates from './FilaDeResgates.jsx';
import BotaoVozes from './BotaoVozes.jsx';
import { ehResgateDeVoz } from './vozes.js';
import { anotarDeFora, idsDasNossas, podeResolverAqui } from './recompensas.js';
import PerfilCard from './PerfilCard.jsx';
import { IconePlataforma, Traco } from './Icones.jsx';
import { PopupPunicoes } from './Listas.jsx';
import { registrar } from './punicoes.js';
import { lembrarResgate, mensagemRepeteResgate, mesmoTextoDoResgate } from './resgates.js';
import { COMANDOS_DE_MODO, interpretarModoDoChat } from './comandosDeModo.js';
import { comandosDoChat, sugestoesDeComando, textoDoComando } from './comandosDoChat.js';
import { copiarTexto, corLegivel, duracao, hora, partesDaMensagem, simplificar } from './texto.js';

const MAX_ITENS = 400;
const MAX_FIXADAS = 3;
const STATUS_MS = 9000;
const PERTO_DO_FIM_PX = 24;   // até essa distância do fim da lista ela segue as mensagens novas
const SILENCIO_RAPIDO_S = 300; // o silêncio do botão da linha
const COMANDOS = 'Comandos: /ban nome [motivo] · /timeout nome segundos [motivo] · /limpar (só Twitch) · /limpardock (só o chat daqui) · modos da Twitch: ' + COMANDOS_DE_MODO;

const ABAS = [
  { id: 'tudo', dica: 'Tudo: mostra as mensagens de todas as plataformas e os alertas principais (seguidor, sub, presente, apoio e raid), e envia para as ativas no alto', icone: 'globo' },
  { id: 'twitch', dica: 'Só a Twitch: mostra as mensagens e os alertas principais dela, e envia só para ela' },
  { id: 'kick', dica: 'Só a Kick: mostra as mensagens e os alertas principais dela, e envia só para ela' },
  { id: 'youtube', dica: 'Só o YouTube: mostra as mensagens e os alertas principais dele, e envia só para ele' },
  { id: 'alertas', dica: 'Todos os alertas de todas as plataformas, inclusive anúncio, resgates, hype train, votações e previsões', texto: 'Alertas' },
];

// Abas ligadas nas configurações (config.chat): a fila de resgates da Twitch e só as mensagens retidas pelo AutoMod.
const ABA_RESGATES = { id: 'resgates', dica: 'Fila de resgates de pontos da Twitch, com Cumprir e Reembolsar', texto: 'Resgates', marca: 'twitch' };
const ABA_AUTOMOD = { id: 'automod', dica: 'Só as mensagens que o AutoMod da Twitch reteve, com Permitir e Negar', texto: 'AutoMod' };
const MAX_FILA = 60;
// A fila fica guardada: recarregar o dock não perde os resgates que ainda esperam. Um "enviando" que ficou pelo caminho volta a pendente.
const lerFila = () => {
  const f = ler('filaDeResgates', []);
  return Array.isArray(f) ? f.filter(i => i && i.uid && i.nome).map(i => (i.estado === 'enviando' ? { ...i, estado: 'pendente' } : i)).slice(-MAX_FILA) : [];
};

// O motivo que vai para a plataforma no ban e no silêncio: o que foi escrito, ou o padrão (a Twitch mostra o motivo ao banido e no registro de moderação).
const MOTIVO_PADRAO = 'Violar as Regras do Chat';
const motivoDoBan = texto => String(texto || '').trim().slice(0, 300) || MOTIVO_PADRAO;

// Comandos da caixa: devolve { verbo, args, plataformas } (plataformas que aceitam) ou { erro }.
function interpretarComando(texto) {
  const partes = texto.slice(1).split(/\s+/).filter(Boolean);
  const palavra = (partes[0] || '').toLowerCase();
  const nome = (partes[1] || '').replace(/^@/, '');
  switch (palavra) {
    case 'ban':
    case 'banir':
      return nome ? { verbo: 'banir', args: { usuario: nome, motivo: motivoDoBan(partes.slice(2).join(' ')) }, plataformas: PLATAFORMAS_DO_DOCK } : { erro: 'Use /ban nome [motivo]' };
    case 'timeout':
    case 'silenciar': {
      if (!nome) return { erro: 'Use /timeout nome segundos [motivo]' };
      const s = parseInt(partes[2], 10);
      const motivo = partes.slice(Number.isFinite(s) ? 3 : 2).join(' ');
      return { verbo: 'silenciar', args: { usuario: nome, segundos: s > 0 ? s : 600, motivo: motivoDoBan(motivo) }, plataformas: PLATAFORMAS_DO_DOCK };
    }
    case 'limpar':
    case 'clear':
      return { verbo: 'limpar', args: {}, plataformas: ['twitch'] };
    default:
      return { erro: 'Comando desconhecido. ' + COMANDOS };
  }
}

// Rótulo pequeno antes do nome. O resgate de pontos fica sem rótulo: "Fulano resgatou X · 500 pontos" já diz o que é.
const ROTULO_DO_ALERTA = {
  new_follower: 'Seguidor', new_subscriber: 'Sub', resub: 'Resub', subscription_gift: 'Sub de presente', sponsorship: 'Membro',
  membermilestone: 'Membro', giftpurchase: 'Presente', giftredemption: 'Presente', cheer: 'Bits', gift: 'Presente',
  jeweldonation: 'Joias', hype_chat: 'Hype Chat', superchat: 'Superchat', supersticker: 'Super Sticker', raid: 'Raid',
  hype_train: 'Hype train', poll: 'Votação', prediction: 'Previsão', upcoming_ad: 'Anúncio', livepix: 'LivePix',
};

const mesmoUsuario = (item, nome, plataforma) => item.tipo === 'chat' && item.plataforma === plataforma && item.nome.toLowerCase() === String(nome).toLowerCase();

// memo: uma linha só refaz quando o seu item muda (as atualizações mantêm a identidade das demais).
const STATUS_DA_RETIDA = { permitida: 'permitida', negada: 'negada', expirada: 'expirou sem resposta' };

const VOZES_DESLIGADAS = { ligado: false, fonte: '', conectado: false, mudo: null, erro: '' };
const PULADO_MS = 2500; // quanto tempo o "voz pulada" fica no resgate da fila
const RELER_RECOMPENSAS_MS = 20000; // um resgate de recompensa que a lista não tem relê a lista, no máximo uma vez neste intervalo

const Linha = memo(function Linha({ item, aoMenu, aoRapida, aoRetida, aoResponder, aoPular }) {
  const plat = plataformaDe(item.plataforma);
  const partes = useMemo(() => (item.tipo === 'chat' ? partesDaMensagem(item.html) : []), [item.tipo, item.html]); // DOMParser: uma vez por mensagem
  if (item.tipo === 'retida') {
    return (
      <div className="linha linha-retida" id={`retida-${item.msgId}`} style={{ '--cor-plataforma': plat.cor }}>
        <span className="hora">{item.hora}</span>
        <span className="marca-plataforma"><IconePlataforma id={item.plataforma} /></span>
        <div className="conteudo">
          <span className="alerta-rotulo">Retida pelo AutoMod</span>
          <b className="nome">{item.nome}</b>
          <span className="dois-pontos">: </span>
          <span className="texto">{item.texto}</span>
          {item.motivo && !/^\s*automod\s*$/i.test(item.motivo) && <span className="alerta-detalhe">{item.motivo}</span>}
          {item.semId ? <span className="retida-status" title="Esta mensagem chegou sem identificação, então não dá para permitir ou negar por aqui: decida no AutoMod da Twitch" /> : item.status === 'pendente' || item.status === 'enviando' ? (
            <span className="retida-botoes">
              <button type="button" className="retida-permitir" disabled={item.status === 'enviando'} onClick={() => aoRetida('permitir', item)}>Permitir</button>
              <button type="button" className="retida-negar" disabled={item.status === 'enviando'} onClick={() => aoRetida('negar', item)}>Negar</button>
            </span>
          ) : <span className="retida-status">{STATUS_DA_RETIDA[item.status]}</span>}
        </div>
      </div>
    );
  }
  if (item.tipo === 'alerta') {
    return (
      <div className={`linha linha-alerta${item.evento === 'reward' ? ' linha-resgate' : item.evento === 'livepix' ? ' linha-livepix' : ''}${item.voz && aoPular ? ' linha-voz' : ''}`} style={{ '--cor-plataforma': plat.cor }}>
        <span className="hora">{item.hora}</span>
        <span className="marca-plataforma"><IconePlataforma id={item.plataforma} /></span>
        <div className="conteudo">
          {item.rotulo && <span className="alerta-rotulo">{item.rotulo}</span>}
          <b>{item.nome}</b>
          {item.detalhe && <span className="alerta-detalhe">{item.detalhe}</span>}
          {item.mensagem && <span className="alerta-mensagem">{item.mensagem}</span>}
        </div>
        {item.voz && aoPular && (
          <div className="rapidas rapidas-voz">
            <button type="button" className="pular-voz" title="Pular a voz que está tocando agora (manda o comando de pular no chat)" aria-label="Pular a voz" onClick={() => aoPular(item)}>
              <Traco nome="pular" />
            </button>
          </div>
        )}
      </div>
    );
  }
  const insignias = (item.insignias || []).filter(b => b && b.src && /^https:\/\//i.test(b.src));
  return (
    <div className={`linha${item.apagada ? ' linha-apagada' : ''}${item.primeira ? ' linha-primeira' : ''}`} style={{ '--cor-plataforma': plat.cor }}
         onContextMenu={e => { e.preventDefault(); aoMenu(e, item); }}>
      <span className="hora">{item.hora}</span>
      <span className="marca-plataforma"><IconePlataforma id={item.plataforma} /></span>
      <div className="conteudo">
        {insignias.map((b, i) => <img key={i} className="insignia" src={b.src} alt="" />)}
        <b className="nome" style={{ color: corLegivel(item.cor) }}>{item.nome}</b>
        {item.primeira && <span className="etiqueta-primeira">primeira mensagem</span>}
        <span className="dois-pontos">: </span>
        <span className="texto">
          {partes.map((p, i) => (p.emote ? <img key={i} className="emote" src={p.emote} alt={p.alt} /> : <span key={i}>{p.texto}</span>))}
        </span>
      </div>
      <div className="rapidas">
        <button type="button" title="Banir" onClick={() => aoRapida('banir', item)}><Traco nome="banir" /></button>
        <button type="button" title="Silenciar 5 min" onClick={() => aoRapida('silenciar', item)}><Traco nome="tempo" /></button>
        {item.plataforma !== 'youtube' && <button type="button" title="Apagar mensagem" onClick={() => aoRapida('apagar', item)}><Traco nome="lixeira" /></button>}
        {aoResponder && <button type="button" title="Responder" onClick={() => aoResponder(item)}><Traco nome="responder" /></button>}
        <button type="button" title="Mais opções" onClick={e => aoMenu(e, item)}><Traco nome="mais" /></button>
      </div>
    </div>
  );
});

// `oculto`: o painel fica montado, só escondido, com as configurações abertas (o feed não se perde) e relê as escolhas de alertas ao voltar.
// `habilitadas`: as plataformas habilitadas nas configurações; as outras não têm aba e as mensagens e alertas delas não aparecem (voltam se ela for habilitada de novo).
// `vozes`: o estado do Silenciar vozes ({ ligado, onde, fonte, conectado, mudo, erro }, montado no App: do Streamer.bot com o bot dentro do overlay, da leitura do OBS numa fonte própria) e `obs`, a conexão para mudar o mudo.
export default function ChatPanel({ ativas, habilitadas = PLATAFORMAS_DO_DOCK, conectado, oculto = false, vozes = VOZES_DESLIGADAS, obs }) {
  const [itens, setItens] = useState([]);
  const [filtro, setFiltro] = useState('tudo');
  const [novas, setNovas] = useState(0);
  const [texto, setTexto] = useState('');
  const [comandoEscolhido, setComandoEscolhido] = useState(0); // a linha marcada na lista de comandos que aparece com "/"
  const [listaDeComandosFechada, setListaDeComandosFechada] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [status, setStatus] = useState(null);       // { texto, erro }
  const [menu, setMenu] = useState(null);           // { item, x, y }
  const [confirmacao, setConfirmacao] = useState(null); // { texto, aoConfirmar, campo? } (com `campo`, uma caixinha de texto cujo valor vai para aoConfirmar)
  const [motivoDaConfirmacao, setMotivoDaConfirmacao] = useState('');
  const [busca, setBusca] = useState('');
  const [barraAberta, setBarraAberta] = useState(false);
  const [usuarioFiltro, setUsuarioFiltro] = useState(null); // { plataforma, nome (minúsculo), exibir }
  const [fixadas, setFixadas] = useState([]);
  const [punicoes, setPunicoes] = useState([]);
  const [popupAberto, setPopupAberto] = useState(false);
  const [fila, setFila] = useState(lerFila);          // fila de resgates da Twitch (aba Resgates)
  // Quais resgates da fila o dock consegue resolver (recompensas.js): a lista do Streamer.bot (null até chegar ou com o código antigo) e as que a Twitch já recusou.
  const [nossas, setNossas] = useState(null);
  const [deFora, setDeFora] = useState(() => ler('recompensasDeFora', []));
  const nossasRef = useRef(null);
  nossasRef.current = nossas;
  const leituraDasNossas = useRef({ em: 0, lendo: false });
  const atualizarNossas = useCallback(async (forcar = false) => {
    const l = leituraDasNossas.current;
    if (l.lendo || (!forcar && Date.now() - l.em < RELER_RECOMPENSAS_MS) || !lerConfig().chat.resgates) return;
    l.lendo = true;
    l.em = Date.now();
    const lista = await lerRecompensas();
    l.lendo = false;
    if (lista) setNossas(idsDasNossas(lista));
  }, []);
  const [respondendo, setRespondendo] = useState(null); // { plataforma, msgId, nome, trecho }: a mensagem que a caixa vai responder
  const [perfil, setPerfil] = useState(null);         // a mensagem de quem o cartão de perfil mostra
  const [agora, setAgora] = useState(() => Date.now()); // relê quem já saiu do silêncio quando o popup abre
  const lista = useRef(null);
  const seguindo = useRef(true);
  const itensRef = useRef(itens);
  const passaRef = useRef(null);
  const escolhas = useMemo(() => lerConfig().alertasNoChat.escolhas, [oculto]);
  const chatExtra = useMemo(() => lerConfig().chat, [oculto]); // abas e ações do chat ligadas nas configurações
  const temporizadorStatus = useRef(null);
  const contador = useRef(0);
  const resgatesRecentes = useRef([]); // resgates com texto dos últimos segundos (resgates.js): a mensagem igual do chat não entra de novo
  itensRef.current = itens;

  const termo = simplificar(busca.trim());
  const chaveDasHabilitadas = habilitadas.join(',');
  const comTwitch = habilitadas.includes('twitch');
  const desabilitadas = useMemo(() => new Set(PLATAFORMAS_DO_DOCK.filter(p => !chaveDasHabilitadas.split(',').includes(p))), [chaveDasHabilitadas]);
  const passaNaBusca = useCallback(item => {
    if (desabilitadas.has(item.plataforma)) return false;
    if (usuarioFiltro && !(item.plataforma === usuarioFiltro.plataforma && String(item.nome).toLowerCase() === usuarioFiltro.nome)) return false;
    if (!termo) return true;
    return simplificar(item.tipo === 'alerta' ? `${item.rotulo} ${item.nome} ${item.detalhe} ${item.mensagem || ''}` : `${item.nome} ${item.texto}`).includes(termo);
  }, [usuarioFiltro, termo, desabilitadas]);
  passaRef.current = item => passaNaAba(item, filtro, escolhas) && passaNaBusca(item);

  const avisar = useCallback((t, erro = true) => {
    setStatus({ texto: t, erro });
    clearTimeout(temporizadorStatus.current);
    temporizadorStatus.current = setTimeout(() => setStatus(null), STATUS_MS);
  }, []);

  // Anota um silêncio ou banimento (feito pelo dock ou avisado pela plataforma).
  const registrarPunicao = useCallback(nova => {
    const achaUsuario = (plataforma, nome) => {
      const ultimo = [...itensRef.current].reverse().find(i => mesmoUsuario(i, nome, plataforma));
      return ultimo ? { login: ultimo.login, userId: ultimo.userId } : null;
    };
    setPunicoes(l => registrar(l, nova, Date.now(), achaUsuario));
  }, []);

  // ---- Eventos do Streamer.bot ----

  useEffect(() => {
    // Acima de MAX_ITENS saem as linhas mais velhas, menos as retidas pelo AutoMod que ainda esperam Permitir ou Negar (num chat rápido elas sumiriam antes de expirar).
    const esperaResposta = i => i.tipo === 'retida' && (i.status === 'pendente' || i.status === 'enviando');
    const acrescenta = (anteriores, novos) => {
      const todos = [...anteriores, ...novos];
      let sobra = todos.length - MAX_ITENS;
      if (sobra <= 0) return todos;
      const ficam = [];
      for (const i of todos) {
        if (sobra > 0 && !esperaResposta(i)) { sobra--; continue; }
        ficam.push(i);
      }
      return ficam;
    };
    const contaNovas = novos => {
      if (seguindo.current) return;
      const n = novos.filter(i => passaRef.current(i)).length;
      if (n) setNovas(v => v + n);
    };
    // `evento` é o tipo do alerta (valor de `event` em streamerbot.js); os avisos de moderação do dock (banido, silenciado e chat
    // limpo) usam 'moderacao'. Quais tipos aparecem na aba Tudo: alertas.js.
    const alertaDaPlataforma = (plataforma, nome, rotulo, detalhe = '', evento = 'moderacao', mensagem = '') => ({
      uid: ++contador.current, tipo: 'alerta', plataforma, nome, rotulo, detalhe, mensagem, evento, hora: hora(),
    });

    return assinarStreamerbot(ev => {
      switch (ev.tipo) {
        case 'chat': {
          const m = ev.mensagem;
          // A mensagem em destaque (e a de recompensa com texto) já aparece como resgate, com o texto: não repete.
          if (mensagemRepeteResgate(resgatesRecentes.current, { plataforma: m.type, nome: m.chatname, texto: m.chattexto || '' })) break;
          const item = {
            uid: ++contador.current, criadoEm: Date.now(), tipo: 'chat', plataforma: m.type, msgId: m.id, userId: m.userid, login: m.username, nome: m.chatname,
            cor: m.nameColor, avatar: m.chatimg || '', html: m.chatmessage, texto: m.chattexto || '', insignias: m.chatbadges || [], hora: hora(), apagada: false, primeira: !!m.primeira,
          };
          setItens(a => acrescenta(a, [item]));
          contaNovas([item]);
          break;
        }
        case 'alerta': {
          const a = ev.alerta;
          const rotulo = a.rotulo || ROTULO_DO_ALERTA[a.event] || '';
          const nome = a.principal || a.chatname;
          const detalhe = [a.destaque, a.detalhe].filter(Boolean).join(' · ');
          // Resgate de voz (vozes.js), decidido na chegada com as configurações de agora: ganha o botão Pular e fica no chat geral.
          const voz = ehResgateDeVoz({ plataforma: a.type, evento: a.event, titulo: a.recompensa, texto: a.mensagem }, lerConfig().vozes);
          const item = { ...alertaDaPlataforma(a.type, nome, rotulo, detalhe, a.event, a.mensagem || ''), ...(voz ? { voz: true } : {}) };
          if (a.type === 'twitch' && a.event === 'reward' && a.resgate) {
            // Os resgates da Twitch (recompensa personalizada) entram na fila da aba Resgates; os que se completam sozinhos ficam como "automático".
            const entrada = { uid: `r${Date.now().toString(36)}-${++contador.current}`, redemptionId: a.resgate.id, rewardId: a.resgate.rewardId, nome: a.chatname, detalhe: a.detalhe || '', texto: a.mensagem || '', hora: hora(), estado: a.resgate.automatico ? 'automatico' : !a.resgate.id || !a.resgate.rewardId ? 'semid' : 'pendente', ...(voz ? { voz: true } : {}) };
            setFila(l => [...l, entrada].slice(-MAX_FILA));
            if (entrada.estado === 'pendente' && !(nossasRef.current && nossasRef.current.has(String(entrada.rewardId)))) atualizarNossas();
          }
          if (a.event === 'reward' && a.mensagem) {
            // Se a mensagem do chat chegou antes do resgate, ela sai da lista (o resgate fica com o texto).
            const resgate = { plataforma: a.type, nome: a.chatname, texto: a.mensagem };
            resgatesRecentes.current = lembrarResgate(resgatesRecentes.current, resgate);
            setItens(l => l.filter(i => !(i.tipo === 'chat' && mesmoTextoDoResgate({ ...resgate, quando: Date.now() }, { plataforma: i.plataforma, nome: i.nome, texto: i.texto, quando: i.criadoEm || 0 }))));
          }
          setItens(l => acrescenta(l, [item]));
          contaNovas([item]);
          break;
        }
        case 'apagar':
          setItens(l => l.map(i => {
            const alvo = ev.id !== undefined ? i.tipo === 'chat' && String(i.msgId) === String(ev.id) : mesmoUsuario(i, ev.chatname, ev.plataforma);
            return alvo && !i.apagada ? { ...i, apagada: true } : i;
          }));
          break;
        case 'apagarUsuario': {
          const banido = ev.punicao === 'banido';
          const item = alertaDaPlataforma(ev.plataforma, ev.chatname, banido ? 'Banido' : 'Silenciado', ev.segundos ? duracao(ev.segundos) : '');
          setItens(l => acrescenta(l.map(i => (mesmoUsuario(i, ev.chatname, ev.plataforma) && !i.apagada ? { ...i, apagada: true } : i)), [item]));
          contaNovas([item]);
          registrarPunicao({ plataforma: ev.plataforma, nome: ev.chatname, banido, segundos: ev.segundos || 0, login: ev.login, userId: ev.userid });
          break;
        }
        case 'retida': {
          const item = { uid: ++contador.current, tipo: 'retida', plataforma: ev.plataforma, msgId: ev.id, semId: Boolean(ev.semId), nome: ev.nome, texto: ev.texto, motivo: ev.motivo, status: 'pendente', hora: hora() };
          setItens(l => acrescenta(l, [item]));
          contaNovas([item]);
          break;
        }
        case 'retidaAtualizada':
          setItens(l => l.map(i => (i.tipo === 'retida' && String(i.msgId) === String(ev.id) ? { ...i, status: ev.status } : i)));
          break;
        case 'limpar': {
          const item = alertaDaPlataforma(ev.plataforma, '', 'Chat limpo');
          setItens(l => acrescenta(l.map(i => (i.tipo === 'chat' && (!ev.plataforma || i.plataforma === ev.plataforma) && !i.apagada ? { ...i, apagada: true } : i)), [item]));
          break;
        }
        default:
      }
    });
  }, [registrarPunicao]);

  // A fila de resgates fica guardada; e uma aba desligada nas configurações não pode continuar escolhida.
  useEffect(() => { gravar('filaDeResgates', fila.slice(-MAX_FILA)); }, [fila]);
  useEffect(() => { gravar('recompensasDeFora', deFora); }, [deFora]);
  // A lista de recompensas: ao conectar (depois de o App ler as ações) e ao abrir a aba Resgates sem ela.
  useEffect(() => {
    if (!conectado || !chatExtra.resgates) return undefined;
    const t = setTimeout(() => atualizarNossas(true), 1500);
    return () => clearTimeout(t);
  }, [conectado, chatExtra.resgates, atualizarNossas]);
  useEffect(() => { if (filtro === 'resgates' && conectado && !nossas) atualizarNossas(); }, [filtro, conectado, nossas, atualizarNossas]);
  // O mesmo vale para a aba de uma plataforma desabilitada nas configurações (e para as abas da Twitch sem a Twitch).
  useEffect(() => {
    if ((filtro === 'resgates' && !(chatExtra.resgates && comTwitch)) || (filtro === 'automod' && !(chatExtra.automod && comTwitch))) setFiltro('tudo');
    else if (Array.isArray(filtro) && filtro.some(p => !habilitadas.includes(p))) {
      const restantes = filtro.filter(p => habilitadas.includes(p));
      setFiltro(restantes.length ? restantes : 'tudo');
    }
  }, [filtro, chatExtra, comTwitch, chaveDasHabilitadas]);

  // ---- Rolagem ----

  const visiveis = useMemo(() => itens.filter(i => passaNaAba(i, filtro, escolhas) && passaNaBusca(i)), [itens, filtro, escolhas, passaNaBusca]);

  useLayoutEffect(() => {
    const el = lista.current;
    if (el && seguindo.current) el.scrollTop = el.scrollHeight;
  }, [visiveis, filtro, oculto, fila]);

  // Ao mexer no tamanho do dock (a janela do OBS) a lista ganha ou perde altura sem que chegue mensagem nenhuma: quem estava no fim continua no fim (senão o chat ficava mostrando mensagens do meio
  // da lista até a próxima chegar).
  useEffect(() => {
    const el = lista.current;
    if (!el || typeof ResizeObserver === 'undefined') return undefined;
    const observador = new ResizeObserver(() => { if (seguindo.current) el.scrollTop = el.scrollHeight; });
    observador.observe(el);
    return () => observador.disconnect();
  }, [filtro, oculto]);

  function aoRolar() {
    const el = lista.current;
    seguindo.current = el.scrollHeight - el.scrollTop - el.clientHeight <= PERTO_DO_FIM_PX;
    if (seguindo.current) setNovas(0);
  }
  function irParaOFim() {
    seguindo.current = true;
    setNovas(0);
    const el = lista.current;
    if (el) el.scrollTop = el.scrollHeight;
  }
  // Tudo e Alertas são abas sozinhas (clicar de novo na ativa volta para Tudo). As plataformas se somam: cada clique marca ou desmarca uma, e as
  // marcadas formam a lista que vê o chat e recebe o que for enviado; desmarcar a última volta para Tudo.
  function trocarFiltro(id) {
    setFiltro(atual => {
      if (!PLATAFORMAS_DO_DOCK.includes(id)) return id === atual ? 'tudo' : id;
      const marcadas = Array.isArray(atual) ? atual : [];
      if (!marcadas.includes(id)) return [...marcadas, id];
      return marcadas.length === 1 ? 'tudo' : marcadas.filter(p => p !== id);
    });
    seguindo.current = true;
    setNovas(0);
  }

  // ---- Busca e filtro por usuário ----

  const abrirBusca = useCallback(() => {
    setBarraAberta(true);
    setTimeout(() => { const c = document.getElementById('campo-busca'); if (c) { c.focus(); c.select(); } }, 0);
  }, []);
  function fecharBusca() {
    setBusca('');
    setUsuarioFiltro(null);
    setBarraAberta(false);
    seguindo.current = true;
  }
  function verSoEsteUsuario(item) {
    setMenu(null);
    setUsuarioFiltro({ plataforma: item.plataforma, nome: String(item.nome).toLowerCase(), exibir: item.nome });
    setBarraAberta(true);
    seguindo.current = true;
  }
  useEffect(() => {
    const tecla = e => { if (!oculto && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { e.preventDefault(); abrirBusca(); } };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [abrirBusca, oculto]);

  // ---- Fixadas ----

  function fixar(item) {
    setMenu(null);
    setFixadas(l => (l.some(f => f.plataforma === item.plataforma && f.nome === item.nome && f.texto === item.texto)
      ? l : [...l, { uid: ++contador.current, plataforma: item.plataforma, nome: item.nome, texto: item.texto }].slice(-MAX_FIXADAS)));
  }

  // ---- Moderação ----

  async function moderar(verbo, item, segundos = 0, motivo = '') {
    const infinitivo = { apagar: 'apagar', silenciar: 'silenciar', banir: 'banir' }[verbo];
    const erro = await executarChat(verbo, { plataforma: item.plataforma, usuario: item.login || item.nome, usuarioId: item.userId, mensagemId: item.msgId, segundos, motivo: motivoDoBan(motivo) });
    if (erro) { avisar(`Não consegui ${infinitivo}: ${erro}`); return; }
    if (verbo === 'apagar') setItens(l => l.map(i => (i.uid === item.uid ? { ...i, apagada: true } : i)));
    else registrarPunicao({ plataforma: item.plataforma, nome: item.nome, banido: verbo === 'banir', segundos, login: item.login, userId: item.userId });
  }
  // Banir pede confirmação dentro da página (não dá pra contar com a janela de confirmar do navegador no OBS), com uma caixinha para o motivo: vazia, vai o padrão.
  function pedirBanir(item) {
    setMenu(null);
    setMotivoDaConfirmacao('');
    setConfirmacao({ texto: `Banir ${item.nome} (${NOME_DA_PLATAFORMA[item.plataforma] || item.plataforma})?`, campo: `Motivo (vazio: ${MOTIVO_PADRAO})`, aoConfirmar: motivo => moderar('banir', item, 0, motivo) });
  }
  // Permitir ou negar uma mensagem retida pelo AutoMod: a ação do Streamer.bot responde se aceitou; o evento de atualização confirma depois.
  async function moderarRetida(verbo, item) {
    const mudar = status => setItens(l => l.map(i => (i.uid === item.uid ? { ...i, status } : i)));
    mudar('enviando');
    const erro = await executarChat(verbo, { plataforma: 'twitch', mensagemId: item.msgId });
    if (erro) { mudar('pendente'); avisar(erro); return; }
    mudar(verbo === 'permitir' ? 'permitida' : 'negada');
  }

  // Cumpre ou reembolsa um resgate da fila (ação Painel: Controles). Se a Twitch ou o código da ação recusar, o item volta a pendente com o motivo.
  async function decidirResgateDaFila(item, decisao) {
    const mudar = parte => setFila(l => l.map(i => (i.uid === item.uid ? { ...i, ...parte } : i)));
    mudar({ estado: 'enviando', erro: '' });
    const r = await decidirResgate({ rewardId: item.rewardId, redemptionId: item.redemptionId, decisao });
    if (r.nivel === 2 && /a Twitch recusou/.test(r.texto)) { mudar({ estado: 'pendente', erro: '' }); setDeFora(l => anotarDeFora(l, item.rewardId)); }
    else if (r.nivel === 2) mudar({ estado: 'pendente', erro: /desconhecida|atualize/i.test(r.texto) ? 'Cole de novo o código de Painel-Controles.cs na ação Painel: Controles.' : r.texto });
    else mudar({ estado: decisao === 'cumprir' ? 'cumprido' : 'reembolsado', erro: r.nivel === 1 ? '(sem confirmação)' : '' });
  }

  // Pular a voz (do chat ou da fila): manda o comando de pular do bot de voz. Na fila, o resgate mostra "voz pulada" por um instante; no chat, o aviso curto.
  async function pularVozDoItem(item, daFila = false) {
    const erro = await pularVoz(lerConfig().vozes.comandoPular);
    if (erro) { avisar(`Não consegui pular a voz: ${erro}`); return; }
    if (!daFila) { avisar('Pedi para pular a voz que está tocando.', false); return; }
    setFila(l => l.map(i => (i.uid === item.uid ? { ...i, pulado: true } : i)));
    setTimeout(() => setFila(l => l.map(i => (i.uid === item.uid ? { ...i, pulado: false } : i))), PULADO_MS);
  }

  // A caixa passa a responder a essa mensagem (na Twitch e na Kick é resposta de verdade; no YouTube, que não tem, sai com @nome).
  function iniciarResposta(item) {
    setMenu(null);
    setPerfil(null);
    setRespondendo({ plataforma: item.plataforma, msgId: item.msgId, nome: item.nome, trecho: String(item.texto || '').slice(0, 70) });
    setTimeout(() => document.getElementById('caixa-mensagem')?.focus(), 0);
  }
  function mostrarPerfil(item) {
    setMenu(null);
    setPopupAberto(false);
    setPerfil(item);
  }

  function acaoRapida(verbo, item) {
    if (verbo === 'banir') pedirBanir(item);
    else if (verbo === 'silenciar') moderar('silenciar', item, SILENCIO_RAPIDO_S);
    else moderar('apagar', item);
  }

  // Pede ao Streamer.bot para liberar o usuário (verbo reverter da ação Painel: Chat). A ação responde ok mesmo com código
  // antigo, então o item fica na lista marcado com a hora do pedido, e dá pra tentar de novo.
  async function reverter(p) {
    const erro = await executarChat('reverter', { plataforma: p.plataforma, usuario: p.login || p.nome, usuarioId: p.userId || '' });
    if (erro) { avisar(`Não consegui reverter: ${erro}`); return; }
    setPunicoes(l => l.map(x => (x.id === p.id ? { ...x, pedido: Date.now() } : x)));
    avisar(`Pedi ao Streamer.bot para liberar ${p.nome}. Se nada mudar, atualize o código da ação Painel: Chat (docs/INSTRUCOES.md, “Criar as ações no Streamer.bot”).`, false);
  }
  function alternarPopup(e) {
    e.stopPropagation();
    setAgora(Date.now());
    setPopupAberto(a => !a);
  }

  // As linhas (memo) recebem funções que não mudam a cada desenho; elas chamam a versão atual destas, que leem o estado de agora.
  const acoesDaLinha = useRef(null);
  acoesDaLinha.current = { acaoRapida, moderarRetida, iniciarResposta, pularVozDoItem };
  const aoRapida = useCallback((verbo, item) => acoesDaLinha.current.acaoRapida(verbo, item), []);
  const aoPular = useCallback(item => acoesDaLinha.current.pularVozDoItem(item), []);
  const aoRetida = useCallback((verbo, item) => acoesDaLinha.current.moderarRetida(verbo, item), []);
  const aoResponder = useCallback(item => acoesDaLinha.current.iniciarResposta(item), []);

  const abrirMenu = useCallback((e, item) => {
    e.stopPropagation();
    setPopupAberto(false);
    setPerfil(null);
    setMenu({ item, x: Math.min(e.clientX, window.innerWidth - 190), y: Math.min(e.clientY, window.innerHeight - 340) });
  }, []);
  useEffect(() => {
    if (!menu && !popupAberto && !perfil) return undefined;
    const fecha = () => { setMenu(null); setPopupAberto(false); setPerfil(null); };
    const tecla = e => { if (e.key === 'Escape') fecha(); };
    window.addEventListener('click', fecha);
    window.addEventListener('keydown', tecla);
    return () => { window.removeEventListener('click', fecha); window.removeEventListener('keydown', tecla); };
  }, [menu, popupAberto, perfil]);

  function mencionar(nome) {
    setTexto(t => `${t} @${nome} `.trimStart());
    document.getElementById('caixa-mensagem')?.focus();
  }

  // ---- Envio ----

  // Limpa a lista de resgates INTEIRA, inclusive os pendentes (os que a Twitch não deixa cumprir ou reembolsar por aqui, por exemplo, ficariam para sempre). Com pendentes pede
  // confirmação: eles só somem do dock, na Twitch continuam na fila de resgates.
  function limparResgates() {
    if (fila.length === 0) { avisar('Não há resgates para limpar', false); return; }
    const total = fila.length;
    const pendentes = fila.filter(i => i.estado === 'pendente' || i.estado === 'enviando').length;
    const limpar = () => { setFila([]); avisar(`Resgates limpos (${total})`, false); };
    if (pendentes === 0) { limpar(); return; }
    setConfirmacao({ texto: `Limpar os resgates? ${pendentes === 1 ? '1 ainda está pendente' : `${pendentes} ainda estão pendentes`}: eles só somem daqui, na Twitch continuam na fila.`, aoConfirmar: limpar });
  }

  async function enviar() {
    const t = texto.trim();
    if (!t || enviando) return;
    // /limpardock: esvazia só a lista de mensagens do LiveHelm; nada é apagado nas plataformas.
    if (/^\/(limpardock|limparlocal)\s*$/i.test(t)) {
      setItens([]);
      setNovas(0);
      setTexto('');
      avisar('Chat do LiveHelm limpo (nada foi apagado nas plataformas)', false);
      return;
    }
    // /limparresgates: tira da aba Resgates os que já foram resolvidos (cumprido, reembolsado, automático); os que ainda esperam ficam.
    if (/^\/limparresgates?\s*$/i.test(t)) { limparResgates(); setTexto(''); return; }
    // /emotes, /subs, /lento, /seguidores e /escudo: modos do chat da Twitch (ação Painel: Controles); a Kick e o YouTube não têm esses controles no Streamer.bot.
    if (t.startsWith('/')) {
      const modo = interpretarModoDoChat(t, ler('modosDoChat', {}), lerConfig().modosDoChat);
      if (modo) {
        if (modo.erro) { avisar(modo.erro); return; }
        if (!temControlesAgora()) { avisar('Os modos do chat precisam da ação Painel: Controles no Streamer.bot (veja as Instruções).'); return; }
        setEnviando(true);
        const r = await definirModoDoChat(modo.modo, modo.ligar, { segundos: modo.segundos, minutos: modo.minutos });
        setEnviando(false);
        if (r.nivel === 2) { avisar(`${modo.rotulo}: ${r.texto}`); return; }
        gravar('modosDoChat', { ...ler('modosDoChat', {}), [modo.modo]: modo.ligar }); // lembrado para o próximo comando sem argumento alternar
        setTexto('');
        avisar(`${modo.rotulo} ${modo.ligar ? 'ligado' : 'desligado'} na Twitch${modo.modo === 'lento' && modo.ligar ? ` (${modo.segundos} s)` : modo.modo === 'seguidores' && modo.ligar && modo.minutos > 0 ? ` (${modo.minutos} min)` : ''}`, false);
        return;
      }
    }
    // Respondendo a uma mensagem: sai só para a plataforma dela (comando com / continua sendo comando).
    if (respondendo && !t.startsWith('/')) {
      const alvo = respondendo;
      setEnviando(true);
      // Com a ação Painel: Controles a resposta fica ligada à mensagem (Twitch e Kick); sem ela, vale o jeito mais simples: a mensagem sai para a plataforma com @nome.
      let r;
      if (temControlesAgora()) r = await responderMensagem({ plataforma: alvo.plataforma, mensagemId: alvo.msgId, mensagem: t, usuario: alvo.nome });
      else {
        const erro = await executarChat('enviar', { plataforma: alvo.plataforma, mensagem: `@${alvo.nome} ${t}` });
        r = erro ? { nivel: 2, texto: erro } : { nivel: 1, texto: 'enviada com @nome (a resposta ligada à mensagem precisa da ação Painel: Controles)' };
      }
      setEnviando(false);
      if (r.nivel === 2) { avisar(`Não respondi: ${r.texto}`); return; }
      setTexto('');
      setRespondendo(null);
      avisar(r.nivel === 1 ? `Resposta a ${alvo.nome} ${r.texto}` : `Resposta enviada a ${alvo.nome}`, false);
      return;
    }
    let destinos = Array.isArray(filtro) ? filtro : PLATAFORMAS_DO_DOCK.filter(p => ativas[p]);
    if (destinos.length === 0) { avisar('Ative uma plataforma no alto ou escolha a aba de uma delas.'); return; }
    let verbo = 'enviar';
    let base = { mensagem: t };
    if (t.startsWith('/')) {
      const c = interpretarComando(t);
      if (c.erro) { avisar(c.erro); return; }
      verbo = c.verbo;
      base = c.args;
      destinos = destinos.filter(p => c.plataformas.includes(p));
      if (destinos.length === 0) { avisar('Nenhuma das plataformas escolhidas aceita esse comando.'); return; }
    }
    setEnviando(true);
    const erros = [];
    for (const p of destinos) {
      const erro = await executarChat(verbo, { ...base, plataforma: p });
      if (erro) erros.push(`${NOME_DA_PLATAFORMA[p]}: ${erro}`);
      else if (verbo === 'banir' || verbo === 'silenciar') registrarPunicao({ plataforma: p, nome: base.usuario, banido: verbo === 'banir', segundos: base.segundos || 0 });
    }
    setEnviando(false);
    if (erros.length === 0) {
      setTexto('');
      if (verbo !== 'enviar') avisar(`Comando enviado: ${t} (${destinos.map(p => NOME_DA_PLATAFORMA[p]).join(', ')})`, false);
    } else {
      avisar(`Não enviei — ${[...new Set(erros)].join('; ')}`);
    }
  }

  const plataformasDoChat = Array.isArray(filtro) ? filtro : PLATAFORMAS_DO_DOCK.filter(p => ativas[p]);
  const sugestoes = listaDeComandosFechada || respondendo ? [] : sugestoesDeComando(texto, comandosDoChat(plataformasDoChat, { temControles: temControlesAgora() }));
  const marcado = Math.min(comandoEscolhido, Math.max(0, sugestoes.length - 1));
  function escolherComando(c) {
    setTexto(textoDoComando(c));
    setComandoEscolhido(0);
    document.getElementById('caixa-mensagem')?.focus();
  }
  function aoTeclar(e) {
    if (sugestoes.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setComandoEscolhido((marcado + 1) % sugestoes.length); return; }
      if (e.key === 'ArrowUp') { e.preventDefault(); setComandoEscolhido((marcado - 1 + sugestoes.length) % sugestoes.length); return; }
      if (e.key === 'Tab') { e.preventDefault(); escolherComando(sugestoes[marcado]); return; }
      if (e.key === 'Escape') { setListaDeComandosFechada(true); return; }
      // Enter com o nome ainda incompleto completa o comando marcado em vez de enviar; com o nome inteiro, envia.
      if (e.key === 'Enter' && texto.trim().toLowerCase() !== `/${sugestoes[marcado].nome}`) { e.preventDefault(); escolherComando(sugestoes[marcado]); return; }
    }
    if (e.key === 'Enter') enviar();
    else if (e.key === 'Escape' && respondendo) setRespondendo(null);
  }
  const pendentesDaFila = fila.filter(i => (i.estado === 'pendente' && podeResolverAqui(i.rewardId, nossas, deFora)) || i.estado === 'enviando').length;
  const pendentesDoAutomod = itens.filter(i => i.tipo === 'retida' && (i.status === 'pendente' || i.status === 'enviando')).length;
  const comResgates = chatExtra.resgates && comTwitch;
  const comAutomod = chatExtra.automod && comTwitch;
  const abas = [
    ...ABAS.filter(a => !PLATAFORMAS_DO_DOCK.includes(a.id) || habilitadas.includes(a.id)),
    ...(comResgates ? [{ ...ABA_RESGATES, contagem: pendentesDaFila }] : []),
    ...(comAutomod ? [{ ...ABA_AUTOMOD, contagem: pendentesDoAutomod }] : []),
  ];
  const placeholder = respondendo ? `Responder a ${respondendo.nome} (${NOME_DA_PLATAFORMA[respondendo.plataforma] || respondendo.plataforma})` : Array.isArray(filtro) ? `Mensagem para ${filtro.map(p => NOME_DA_PLATAFORMA[p]).join(' e ')}` : 'Mensagem';
  const vazio = visiveis.length === 0;
  const marcada = id => (Array.isArray(filtro) ? filtro.includes(id) : filtro === id);

  return (
    <section className="cartao chat" id="painel-chat" style={oculto ? { display: 'none' } : undefined}>
      <div className={`abas${comResgates || comAutomod ? ' abas-compactas' : ''}`} role="tablist">
        {abas.map(a => {
          const plat = PLATAFORMAS_DO_DOCK.includes(a.id) ? plataformaDe(a.id) : null;
          return (
            <button key={a.id} type="button" role="tab" aria-selected={marcada(a.id)} title={plat ? `${a.dica}: clique em mais de uma para ver e falar em várias` : a.dica} id={`aba-${a.id}`}
                    className={`aba${marcada(a.id) ? ' aba-ativa' : ''}`} style={plat ? { '--cor-aba': plat.cor } : undefined} onClick={() => trocarFiltro(a.id)}>
              {a.icone && <Traco nome={a.icone} />}
              {plat && <IconePlataforma id={a.id} tamanho={13} />}
              {a.marca && <IconePlataforma id={a.marca} tamanho={13} />}
              {a.texto}
              {a.contagem > 0 && <span className="contador" id={`contador-${a.id}`}>{a.contagem}</span>}
            </button>
          );
        })}
        <span className="espaco" />
        {vozes.ligado && vozes.mudo === true && filtro !== 'resgates' && <BotaoVozes estado={vozes} obs={obs} compacto />}
        <button type="button" id="botao-busca" className="aba aba-icone" title="Buscar no chat (Ctrl+F)" aria-label="Buscar no chat" onClick={() => (barraAberta ? fecharBusca() : abrirBusca())}><Traco nome="lupa" /></button>
        <button type="button" id="botao-punicoes" className="aba aba-icone" title="Silenciados e banidos desta sessão" aria-label="Silenciados e banidos" onClick={alternarPopup}>
          <Traco nome="banir" />{punicoes.length > 0 && <span className="contador contador-neutro">{punicoes.length}</span>}
        </button>
      </div>

      {popupAberto && <PopupPunicoes punicoes={punicoes} agora={agora} aoReverter={reverter} />}

      {barraAberta && (
        <div className="barra-busca" id="barra-busca">
          <input id="campo-busca" type="text" value={busca} placeholder="Buscar por nome ou texto" spellCheck={false}
                 onChange={e => { setBusca(e.target.value); seguindo.current = true; }} onKeyDown={e => { if (e.key === 'Escape') fecharBusca(); }} />
          {usuarioFiltro && (
            <span className="chip-usuario" id="chip-usuario">
              {usuarioFiltro.exibir}
              <button type="button" title="Ver todos de novo" aria-label="Ver todos de novo" onClick={() => setUsuarioFiltro(null)}>✕</button>
            </span>
          )}
          <button type="button" className="link" onClick={fecharBusca} title="Fecha a busca e limpa os filtros (Esc)">Fechar</button>
        </div>
      )}

      {fixadas.length > 0 && (
        <div className="fixadas" id="fixadas">
          {fixadas.map(f => (
            <div key={f.uid} className="fixada">
              <Traco nome="fixar" tamanho={13} />
              <span className="fixada-texto" title={f.texto}><b>{f.nome}</b>: {f.texto}</span>
              <button type="button" title="Desafixar" aria-label="Desafixar" onClick={() => setFixadas(l => l.filter(x => x.uid !== f.uid))}>✕</button>
            </div>
          ))}
        </div>
      )}

      <div className="lista-chat" ref={lista} onScroll={aoRolar} id="lista-chat">
        {filtro === 'resgates' ? <FilaDeResgates fila={fila} aoDecidir={decidirResgateDaFila} aoLimpar={limparResgates} aoPular={i => pularVozDoItem(i, true)} conectado={conectado} semAcao={!temControlesAgora()} podeResolver={i => podeResolverAqui(i.rewardId, nossas, deFora)} vozes={vozes} obs={obs} /> : <>
          {vazio && <p className="vazio">{!conectado ? 'As mensagens aparecem aqui quando o Streamer.bot estiver conectado.' : termo || usuarioFiltro ? 'Nenhuma mensagem encontrada.' : filtro === 'automod' ? 'Nenhuma mensagem retida pelo AutoMod.' : 'Nenhuma mensagem ainda.'}</p>}
          {visiveis.map(i => <Linha key={i.uid} item={i} aoMenu={abrirMenu} aoRapida={aoRapida} aoRetida={aoRetida} aoResponder={i.tipo === 'chat' ? aoResponder : undefined} aoPular={vozes.ligado ? aoPular : undefined} />)}
        </>}
      </div>
      {novas > 0 && <button type="button" className="novas primario" onClick={irParaOFim}>{novas === 1 ? '1 nova ↓' : `${novas} novas ↓`}</button>}

      {menu && (
        <div className="menu" style={{ left: menu.x, top: menu.y }} onClick={e => e.stopPropagation()} role="menu">
          <button type="button" role="menuitem" id="menu-responder" onClick={() => iniciarResposta(menu.item)}>Responder</button>
          <button type="button" role="menuitem" id="menu-perfil" onClick={() => mostrarPerfil(menu.item)}>Ver perfil</button>
          <hr />
          <button type="button" role="menuitem" onClick={() => { mencionar(menu.item.nome); setMenu(null); }}>Mencionar</button>
          <button type="button" role="menuitem" onClick={() => { copiarTexto(`${menu.item.nome}: ${menu.item.texto}`); setMenu(null); }}>Copiar mensagem</button>
          <hr />
          <button type="button" role="menuitem" onClick={() => fixar(menu.item)}>Fixar mensagem</button>
          <button type="button" role="menuitem" onClick={() => verSoEsteUsuario(menu.item)}>Ver só este usuário</button>
          <hr />
          <button type="button" role="menuitem" disabled={menu.item.plataforma === 'youtube'} title={menu.item.plataforma === 'youtube' ? 'O YouTube não permite apagar mensagens por aqui' : undefined}
                  onClick={() => { moderar('apagar', menu.item); setMenu(null); }}>Apagar mensagem</button>
          <button type="button" role="menuitem" onClick={() => { moderar('silenciar', menu.item, 60); setMenu(null); }}>Silenciar por 1 minuto</button>
          <button type="button" role="menuitem" onClick={() => { moderar('silenciar', menu.item, 600); setMenu(null); }}>Silenciar por 10 minutos</button>
          <button type="button" role="menuitem" className="perigo" onClick={() => pedirBanir(menu.item)}>Banir</button>
        </div>
      )}

      {confirmacao && (
        <div className={`confirmacao${confirmacao.campo ? ' confirmacao-com-campo' : ''}`} id="confirmacao">
          <span>{confirmacao.texto}</span>
          {confirmacao.campo && (
            <input id="confirmacao-motivo" type="text" value={motivoDaConfirmacao} placeholder={confirmacao.campo} maxLength={300} autoFocus spellCheck
                   onChange={e => setMotivoDaConfirmacao(e.target.value)}
                   onKeyDown={e => { if (e.key === 'Enter') { const f = confirmacao.aoConfirmar; setConfirmacao(null); f(motivoDaConfirmacao.trim()); } else if (e.key === 'Escape') setConfirmacao(null); }} />
          )}
          <button type="button" className="perigo" onClick={() => { const f = confirmacao.aoConfirmar; setConfirmacao(null); f(motivoDaConfirmacao.trim()); }}>Sim</button>
          <button type="button" onClick={() => setConfirmacao(null)}>Não</button>
        </div>
      )}
      {status && <p className={`status${status.erro ? ' status-erro' : ''}`} id="status-chat">{status.texto}</p>}

      {perfil && <PerfilCard item={perfil} itens={itens} punicoes={punicoes} aoFechar={() => setPerfil(null)} aoResponder={() => iniciarResposta(perfil)}
                             aoVerSo={() => { verSoEsteUsuario(perfil); setPerfil(null); }} />}
      {respondendo && (
        <div className="respondendo" id="respondendo">
          <Traco nome="responder" tamanho={13} />
          <span className="respondendo-texto" title={respondendo.trecho}>Respondendo a <b>{respondendo.nome}</b>{respondendo.trecho ? `: ${respondendo.trecho}` : ''}{respondendo.plataforma === 'youtube' ? ' (no YouTube sai com @nome)' : ''}</span>
          <button type="button" title="Cancelar a resposta (Esc)" aria-label="Cancelar a resposta" onClick={() => setRespondendo(null)}>✕</button>
        </div>
      )}
      <div className="envio">
        {sugestoes.length > 0 && (
          <ul className="comandos-lista" id="comandos-lista" role="listbox" aria-label="Comandos">
            {sugestoes.map((c, i) => (
              <li key={c.nome} role="option" aria-selected={i === marcado} className={`comando-item${i === marcado ? ' comando-marcado' : ''}${c.semAcao ? ' comando-sem-acao' : ''}`} id={`comando-${c.nome}`}
                  onMouseDown={e => { e.preventDefault(); escolherComando(c); }}>
                <b>{c.uso}</b>
                <span>{c.descricao}{c.semAcao ? ' (precisa da ação Painel: Controles)' : ''}</span>
              </li>
            ))}
          </ul>
        )}
        <input id="caixa-mensagem" type="text" value={texto} placeholder={placeholder} title={COMANDOS} spellCheck autoComplete="off"
               onChange={e => { setTexto(e.target.value); setComandoEscolhido(0); setListaDeComandosFechada(false); }} onKeyDown={aoTeclar} />
        <button type="button" id="botao-enviar" disabled={enviando || !conectado} onClick={enviar}>Enviar</button>
      </div>
    </section>
  );
}
