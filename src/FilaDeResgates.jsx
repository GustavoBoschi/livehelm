// A fila de resgates da Twitch (aba Resgates do chat, ligada nas configurações): cada resgate de pontos com o nome, a recompensa, o texto que a pessoa escreveu e os
// botões Cumprir e Reembolsar (ação `Painel: Controles`). Só os resgates que chegaram com o dock aberto aparecem (o Streamer.bot não lista os que já estavam na fila
// da Twitch). Recompensa que se completa sozinha (skip queue) entra como "automático", sem botões. A Kick não tem cumprir nem reembolsar no Streamer.bot.
// Com as vozes ligadas (vozes.js), o resgate de voz ganha o botão Pular, mesmo depois de resolvido (o áudio pode estar tocando), e o alto da lista ganha o
// Silenciar vozes.
import { IconePlataforma, Traco } from './Icones.jsx';
import { PLATAFORMAS } from './plataformas.js';
import BotaoVozes from './BotaoVozes.jsx';

const ROTULO_DO_ESTADO = { cumprido: 'cumprido', reembolsado: 'reembolsado', automatico: 'automático', semid: 'sem id no evento: resolva pela Twitch', fora: 'criada fora do Streamer.bot: resolva pela Twitch' };

// `podeResolver(item)`: falso para as recompensas criadas fora do Streamer.bot (recompensas.js), que ficam sem Cumprir e Reembolsar.
export default function FilaDeResgates({ fila, aoDecidir, aoLimpar, aoPular, conectado, semAcao, podeResolver = () => true, vozes, obs }) {
  const botaoVozes = vozes && vozes.ligado ? <BotaoVozes estado={vozes} obs={obs} /> : null;
  if (fila.length === 0) {
    return <>
      {botaoVozes && <div className="fila-topo">{botaoVozes}</div>}
      <p className="vazio" id="fila-vazia">{!conectado ? 'Os resgates aparecem aqui quando o Streamer.bot estiver conectado.' : 'Nenhum resgate ainda. Os da Twitch que chegarem com o dock aberto aparecem aqui.'}</p>
    </>;
  }
  return <>
    <div className="fila-topo">
      {botaoVozes}
      <button type="button" id="limpar-resgates" onClick={aoLimpar} title="Tira todos os resgates da lista, inclusive os pendentes (na Twitch eles continuam na fila). Também: /limparresgates">Limpar tudo ({fila.length})</button>
    </div>
  {fila.map(i => {
    const semId = !i.redemptionId || !i.rewardId;
    const fora = i.estado === 'pendente' && !semId && !podeResolver(i);
    const resolvido = i.estado === 'cumprido' || i.estado === 'reembolsado' || i.estado === 'automatico' || i.estado === 'semid' || fora;
    const pular = i.voz && vozes && vozes.ligado && (
      <button type="button" className="pular-voz" id={`pular-${i.uid}`} disabled={!conectado} onClick={() => aoPular(i)}
              title="Pular a voz que está tocando agora (manda o comando de pular no chat; corta o áudio atual, que pode ser de outro resgate)">
        <Traco nome="pular" tamanho={12} /> Pular
      </button>
    );
    return (
      <div key={i.uid} className={`linha linha-fila linha-fila-${i.estado}`} id={`resgate-${i.uid}`} style={{ '--cor-plataforma': PLATAFORMAS.twitch.cor }}>
        <span className="hora">{i.hora}</span>
        <span className="marca-plataforma"><IconePlataforma id="twitch" /></span>
        <div className="conteudo">
          <b>{i.nome}</b>
          {i.detalhe && <span className="alerta-detalhe">{i.detalhe}</span>}
          {i.texto && <span className="alerta-mensagem">{i.texto}</span>}
          {resolvido && <span className="retida-status">{ROTULO_DO_ESTADO[fora ? 'fora' : i.estado]}</span>}
          {resolvido && pular && <span className="retida-botoes">{pular}</span>}
          {!resolvido && (
            <span className="retida-botoes">
              {pular}
              <button type="button" className="retida-permitir" id={`cumprir-${i.uid}`} disabled={!conectado || semAcao || semId || i.estado === 'enviando'} onClick={() => aoDecidir(i, 'cumprir')}
                      title={semId ? 'O evento deste resgate não trouxe o id: cumpra pela Twitch' : 'Marca o resgate como cumprido na Twitch'}>Cumprir</button>
              <button type="button" className="retida-negar" id={`reembolsar-${i.uid}`} disabled={!conectado || semAcao || semId || i.estado === 'enviando'} onClick={() => aoDecidir(i, 'reembolsar')}
                      title={semId ? 'O evento deste resgate não trouxe o id: reembolse pela Twitch' : 'Devolve os pontos a quem resgatou'}>Reembolsar</button>
            </span>
          )}
          {i.pulado && <span className="retida-status" role="status">voz pulada</span>}
          {i.erro && <span className="retida-status retida-erro">{i.erro}</span>}
        </div>
      </div>
    );
  })}
  </>;
}
