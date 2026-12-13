// Os links das redes: o botão no alto da barra (ao lado esquerdo da bolinha azul) e a janelinha que ele abre, só com os símbolos das redes que a pessoa preencheu nas
// configurações. Um clique abre o endereço no navegador padrão do computador pela ação `Painel: Controles` (o navegador do OBS só abriria uma janela dele); sem a
// ação, com o código antigo ou sem o Streamer.bot, o link é copiado para colar no navegador. O botão direito sempre copia. O clique nunca navega o próprio dock.
import { useEffect, useState } from 'react';
import { Traco } from './Icones.jsx';
import { copiarTexto } from './texto.js';
import { abrirLinkNoPc } from './acoes.js';

export function BotaoLinks({ aberto, aoAlternar }) {
  return (
    <button type="button" id="botao-links" className="botao-links" aria-pressed={aberto} aria-haspopup="dialog" title="Links das redes" aria-label="Links das redes"
            onClick={e => { e.stopPropagation(); aoAlternar(); }}>
      <Traco nome="link" tamanho={15} />
    </button>
  );
}

function SimboloDaRede({ rede, tamanho }) {
  if (!rede.icone) return <Traco nome="globo" tamanho={tamanho} />;
  return (
    <svg className="icone" width={tamanho} height={tamanho} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
      <path d={rede.icone} />
    </svg>
  );
}

export default function LinksDoDock({ links, aoFechar }) {
  const [copiado, setCopiado] = useState('');
  const [aviso, setAviso] = useState(''); // por que o link foi copiado em vez de aberto
  useEffect(() => {
    const tecla = e => { if (e.key === 'Escape') aoFechar(); };
    window.addEventListener('keydown', tecla);
    return () => window.removeEventListener('keydown', tecla);
  }, [aoFechar]);
  useEffect(() => {
    if (!copiado) return undefined;
    const t = setTimeout(() => { setCopiado(''); setAviso(''); }, aviso ? 6000 : 1800);
    return () => clearTimeout(t);
  }, [copiado, aviso]);

  async function abrir(e, rede) {
    e.preventDefault();
    const r = await abrirLinkNoPc(rede.url);
    if (r.nivel < 2) { aoFechar(); return; }
    copiarTexto(rede.url);
    setAviso(r.texto);
    setCopiado(rede.nome);
  }
  function copiar(e, rede) {
    e.preventDefault();
    copiarTexto(rede.url);
    setCopiado(rede.nome);
  }

  return (
    <div className="links-fundo" id="links-fundo" onClick={aoFechar}>
      <div className="links-modal" id="links-modal" role="dialog" aria-label="Links das redes" onClick={e => e.stopPropagation()}>
        <div className="links-topo">
          <b>Links</b>
          <button type="button" className="perfil-fechar" id="links-fechar" onClick={aoFechar} title="Fechar" aria-label="Fechar os links">✕</button>
        </div>
        {links.length === 0 ? (
          <p className="dica">Nenhum link ainda: coloque os endereços das suas redes em Configurações &gt; Links das redes.</p>
        ) : (
          <div className="links-grade">
            {links.map(rede => (
              <a key={rede.id} id={`link-${rede.id}`} className="link-rede" href={rede.url} target="_blank" rel="noopener noreferrer" style={rede.cor ? { '--cor-rede': rede.cor } : undefined}
                 title={`${rede.nome}: ${rede.url}`} aria-label={rede.nome} onClick={e => abrir(e, rede)} onAuxClick={e => e.preventDefault()} onContextMenu={e => copiar(e, rede)}>
                <SimboloDaRede rede={rede} tamanho={24} />
              </a>
            ))}
          </div>
        )}
        <p className="links-dica" role="status">{copiado ? `Link do ${copiado} copiado${aviso ? ` (não abri: ${aviso})` : ''}` : 'Clique abre no navegador · botão direito copia o link'}</p>
      </div>
    </div>
  );
}
