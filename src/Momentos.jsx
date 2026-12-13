// Marcação de momentos: um clique anota o tempo da live num arquivo de texto, "Clipes - <título da live>.txt", com uma linha
// por marcação ("Clipe 3 - 00:12:34", ou "<título> - 00:12:34" quando o título de clipe está ligado nas configurações). O
// tempo vem do OBS (obs.js) e quem escreve o arquivo é a ação `Painel: Momentos` do Streamer.bot (um navegador não grava em
// disco). A numeração e a lista da sessão ficam lembradas por arquivo.
import { useState } from 'react';
import { ler, gravar } from './armazenamento.js';
import { lerConfig, pastaPadraoDosClipes } from './configuracoes.js';
import { pastaDeClipesValida } from './pastaClipes.js';
import { tempoDoOBS, formatarTempo } from './obs.js';
import { criarClipe, registrarMomento, temAcaoDeControles, temAcaoDeMomentos, NOME_DA_ACAO_DE_CONTROLES, NOME_DA_ACAO_DE_MOMENTOS } from './acoes.js';
import { copiarTexto } from './texto.js';
import { IconePlataforma } from './Icones.jsx';

const MAX_LISTA = 40;
const MARCA = ['✓', '!', '✕'];

// "Clipes - <título da live>": sem título, "Clipes - Sem título".
const nomeDoArquivo = titulo => `Clipes - ${titulo.trim() || 'Sem título'}`;

// `comTwitch`: a Twitch está habilitada nas configurações (sem ela o botão de clipe não aparece).
export default function Momentos({ conectado, nomesDeAcoes, ativas, comTwitch = true }) {
  const [recolhido, setRecolhido] = useState(() => ler('momentosRecolhido', false));
  const [titulo, setTitulo] = useState('');
  const [marcando, setMarcando] = useState(false);
  const [resultado, setResultado] = useState(null); // { nivel, texto }
  const [versao, setVersao] = useState(0);          // força reler a lista gravada
  const [criandoClipe, setCriandoClipe] = useState(false);
  const [clipe, setClipe] = useState(null);             // { nivel, texto, url? } do último clipe pedido
  const [copiado, setCopiado] = useState(false);
  const config = lerConfig();
  const arquivo = nomeDoArquivo(ler('titulo', ''));
  const lista = ler(`momentos.${arquivo}`, []);
  const faltaAcao = nomesDeAcoes && !temAcaoDeMomentos(nomesDeAcoes);
  const pode = conectado && !marcando && !faltaAcao && nomesDeAcoes !== null;
  const faltaAcaoDeClipe = nomesDeAcoes && !temAcaoDeControles(nomesDeAcoes);
  const podeClipe = conectado && !criandoClipe && !faltaAcaoDeClipe && nomesDeAcoes !== null && (!ativas || ativas.twitch);

  function alternarRecolhido() {
    gravar('momentosRecolhido', !recolhido);
    setRecolhido(!recolhido);
  }

  async function marcar() {
    if (!pode) return;
    setMarcando(true);
    setResultado(null);
    const cfg = lerConfig();
    const pasta = cfg.momentos.pasta.trim() || pastaPadraoDosClipes();
    if (!pastaDeClipesValida(pasta)) {
      setResultado({ nivel: 2, texto: 'A pasta dos clipes precisa ser um caminho completo de uma unidade local, como C:\\Clipes (veja as configurações).' });
      setMarcando(false);
      return;
    }
    const nomeAtual = nomeDoArquivo(ler('titulo', ''));
    const tempo = await tempoDoOBS(cfg.obs);
    if (!tempo.ok) {
      setResultado({ nivel: 2, texto: tempo.erro });
      setMarcando(false);
      return;
    }
    const numero = ler(`contador.${nomeAtual}`, 0) + 1;
    const escrito = cfg.momentos.tituloDeClipe ? titulo.trim() : '';
    const linha = `${escrito || `Clipe ${numero}`} - ${formatarTempo(tempo.ms)}`;
    const erro = await registrarMomento({ linha, arquivo: nomeAtual, pasta });
    if (erro) {
      setResultado({ nivel: 2, texto: erro });
    } else {
      gravar(`contador.${nomeAtual}`, numero);
      gravar(`momentos.${nomeAtual}`, [linha, ...ler(`momentos.${nomeAtual}`, [])].slice(0, MAX_LISTA));
      setResultado({ nivel: 0, texto: `${linha} (${tempo.origem})` });
      setTitulo('');
      setVersao(v => v + 1);
    }
    setMarcando(false);
  }

  // Clipe da live na Twitch (botão ligado nas configurações): a ação `Painel: Controles` pede o clipe e devolve o link.
  async function fazerClipe() {
    if (!podeClipe) return;
    setCriandoClipe(true);
    setClipe(null);
    setCopiado(false);
    setClipe(await criarClipe({ duracao: lerConfig().clipe.duracao }));
    setCriandoClipe(false);
  }
  function copiarLink() {
    copiarTexto(clipe.url);
    setCopiado(true);
  }

  function limparLista() {
    gravar(`momentos.${arquivo}`, []);
    setVersao(v => v + 1);
  }

  const tecla = e => { if (e.key === 'Enter') marcar(); };

  return (
    <section className="cartao" id="painel-momentos" data-versao={versao}>
      <button type="button" className="cabecalho" onClick={alternarRecolhido} aria-expanded={!recolhido}>
        <span className="seta">{recolhido ? '▸' : '▾'}</span>
        <span className="titulo-painel">Momentos</span>
        {recolhido && lista.length > 0 && <span className="resumo">{lista[0]}</span>}
      </button>
      {!recolhido && (
        <div className="corpo-live">
          {config.momentos.tituloDeClipe && (
            <input id="campo-titulo-clipe" type="text" value={titulo} placeholder={`Título do clipe (vazio: Clipe ${ler(`contador.${arquivo}`, 0) + 1})`}
                   spellCheck onChange={e => setTitulo(e.target.value)} onKeyDown={tecla} />
          )}
          <div className="linha-botoes-momento">
            <button type="button" id="botao-marcar" className="primario" disabled={!pode} onClick={marcar}>{marcando ? 'Marcando…' : 'Marcar momento'}</button>
            {config.clipe.ligado && comTwitch && (
              <button type="button" id="botao-clipe" className="botao-clipe" disabled={!podeClipe} onClick={fazerClipe}
                      title={ativas && !ativas.twitch ? 'A Twitch está desligada no alto' : 'Cria um clipe da live na Twitch'}>
                <IconePlataforma id="twitch" tamanho={15} /> {criandoClipe ? 'Criando…' : 'Clipe na Twitch'}
              </button>
            )}
          </div>
          {config.clipe.ligado && faltaAcaoDeClipe && <p className="aviso">Falta a ação “{NOME_DA_ACAO_DE_CONTROLES}” no Streamer.bot para o clipe (o nome precisa ser exatamente igual; docs/INSTRUCOES.md, “Criar as ações no Streamer.bot”).</p>}
          {clipe && (
            <p className={`resultado-teste nivel-${clipe.nivel}`} id="resultado-clipe">
              {MARCA[clipe.nivel]} {clipe.nivel === 0 ? clipe.url || clipe.texto : clipe.texto}
              {clipe.nivel === 0 && clipe.url && <> <button type="button" className="link" id="copiar-clipe" onClick={copiarLink}>{copiado ? 'Copiado!' : 'Copiar link'}</button></>}
            </p>
          )}
          <p className="dica" id="arquivo-momentos">Arquivo: {arquivo}.txt</p>
          {faltaAcao && <p className="aviso">Falta a ação “{NOME_DA_ACAO_DE_MOMENTOS}” no Streamer.bot (o nome precisa ser exatamente igual; docs/INSTRUCOES.md, “Criar as ações no Streamer.bot”).</p>}
          {resultado && <p className={`resultado-teste nivel-${resultado.nivel}`} id="resultado-momento">{MARCA[resultado.nivel]} {resultado.texto}</p>}
          {lista.length > 0 && (
            <>
              <ul className="lista-momentos" id="lista-momentos">
                {lista.map((l, i) => <li key={`${l}-${i}`}>{l}</li>)}
              </ul>
              <button type="button" className="link" onClick={limparLista}>Limpar a lista (o arquivo não muda)</button>
            </>
          )}
        </div>
      )}
    </section>
  );
}
