// Silenciar vozes / Habilitar vozes. Com o bot de voz dentro do overlay (`estado.onde` 'overlay'), pede à ação Painel: Controles (versão 5) que o overlay tire ou devolva
// o alerta do bot, e o rótulo segue o estado guardado no Streamer.bot (que o aviso dela atualiza). Numa fonte própria, deixa muda (ou devolve o som) a fonte de navegador do bot
// pelo WebSocket do OBS, e o rótulo segue o estado real da fonte (mutar pelo mixer do OBS também muda o botão). `compacto`: só o ícone, para o aviso no chat geral de que as
// vozes estão silenciadas. O botão só troca quando o pedido foi confirmado; senão o motivo aparece ao lado dele (no compacto, no balão).
import { useEffect, useState } from 'react';
import { definirMudoDaEntrada } from './obsSaude.js';
import { definirVozesMudas } from './acoes.js';
import { Traco } from './Icones.jsx';

export default function BotaoVozes({ estado, obs, compacto = false }) {
  const { onde, fonte, conectado, mudo: mudoLido, erro: erroLido } = estado;
  const noOverlay = onde === 'overlay';
  const [mudoLocal, setMudoLocal] = useState(null); // o que o último clique deixou, até a próxima leitura
  const [trocando, setTrocando] = useState(false);
  const [erro, setErro] = useState('');
  useEffect(() => { setMudoLocal(null); }, [mudoLido]);

  const mudo = mudoLocal ?? mudoLido;
  let motivo = '';
  if (noOverlay) {
    if (!conectado) motivo = 'O Streamer.bot não está conectado';
    else if (mudo === null) motivo = 'Lendo o estado das vozes no Streamer.bot…';
  } else if (!fonte) motivo = 'Escolha a fonte do bot de voz em Configurações > Vozes (TTS)';
  else if (!conectado) motivo = 'O OBS não está conectado (confira o endereço e a senha nas configurações)';
  else if (mudo === null) motivo = erroLido || `Não achei a fonte “${fonte}” no OBS: escolha de novo em Configurações > Vozes (TTS)`;
  const pode = !motivo && !trocando;

  async function alternar() {
    if (!pode) return;
    setTrocando(true);
    setErro('');
    if (noOverlay) {
      const r = await definirVozesMudas(!mudo);
      if (r.nivel === 0) setMudoLocal(!mudo);
      else setErro(r.nivel === 1 ? 'O Streamer.bot não confirmou: confira a ação Painel: Controles (versão 5)' : r.texto);
    } else {
      const r = await definirMudoDaEntrada(obs, fonte, !mudo);
      if (r.ok) setMudoLocal(r.mudo);
      else setErro(r.erro);
    }
    setTrocando(false);
  }

  const rotulo = mudo ? 'Habilitar vozes' : 'Silenciar vozes';
  const alvo = noOverlay ? 'o alerta do bot de voz no overlay' : `a fonte “${fonte}”`;
  const dica = erro || motivo || (mudo ? `As vozes estão silenciadas: clique para devolver ${alvo}` : noOverlay ? 'Tira do overlay o alerta do bot de voz (os outros alertas e o LivePix continuam com som)' : `Deixa muda no OBS a fonte “${fonte}” (o bot continua recebendo os resgates)`);
  const botao = (
    <button type="button" id={compacto ? 'vozes-mudo-aviso' : 'vozes-mudo'} className={`botao-vozes${mudo ? ' vozes-silenciadas' : ''}${compacto ? ' compacto' : ''}${erro ? ' com-erro' : ''}`}
            aria-pressed={Boolean(mudo)} disabled={!pode} title={dica} aria-label={compacto ? dica : undefined} onClick={alternar}>
      <Traco nome={mudo ? 'altoMudo' : 'alto'} tamanho={14} />
      {!compacto && <span>{trocando ? '…' : rotulo}</span>}
    </button>
  );
  if (compacto || !erro) return botao;
  return <>{botao}<span className="vozes-erro" role="alert">{erro}</span></>;
}
