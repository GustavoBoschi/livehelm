// O estado do Silenciar vozes quando o bot de voz está dentro do overlay: lido do Streamer.bot ao conectar (global persistente) e atualizado pelo aviso que a ação
// Painel: Controles manda a cada troca. null enquanto não se sabe (desligado ou sem conexão).
import { useEffect, useState } from 'react';
import { assinarStreamerbot } from './streamerbot.js';
import { lerVozesMudas } from './acoes.js';

export function useVozesDoOverlay(ligado, conectado) {
  const [mudo, setMudo] = useState(null);
  useEffect(() => {
    setMudo(null);
    if (!ligado || !conectado) return undefined;
    let vivo = true;
    lerVozesMudas().then(v => { if (vivo) setMudo(v); });
    const cancelar = assinarStreamerbot(ev => { if (ev.tipo === 'vozes') setMudo(ev.mudo); });
    return () => { vivo = false; cancelar(); };
  }, [ligado, conectado]);
  return mudo;
}
