// Quais recompensas são de voz: a lista de recompensas do canal (ação Painel: Controles v6), só as que pedem texto (o que a voz lê), para marcar. Sem a lista (sem
// conexão ou código antigo), um campo para digitar os nomes separados por vírgula. `valor` é config.vozes.recompensas (array de títulos, ou o texto antigo).
import { useEffect, useState } from 'react';
import { lerRecompensas } from './acoes.js';
import { nomesDasRecompensas } from './vozes.js';

const chave = titulo => nomesDasRecompensas([titulo])[0] || '';
const titulosDe = valor => (Array.isArray(valor) ? valor : String(valor || '').split(',')).map(t => String(t).trim()).filter(Boolean);

export default function RecompensasDeVoz({ valor, aoMudar }) {
  const [lista, setLista] = useState(null);
  const [lendo, setLendo] = useState(true);
  const ler = async () => {
    setLendo(true);
    setLista(await lerRecompensas());
    setLendo(false);
  };
  useEffect(() => { ler(); }, []);

  const titulos = titulosDe(valor);
  const marcadas = new Set(titulos.map(chave));
  if (lista && lista.length > 0) {
    const comTexto = lista.filter(r => r.texto === true);
    const mostrar = comTexto.length > 0 ? comTexto : lista;
    const alternar = (titulo, ligar) => {
      const resto = titulos.filter(t => chave(t) !== chave(titulo));
      aoMudar(ligar ? [...resto, titulo] : resto);
    };
    return (
      <div id="config-vozes-lista">
        {mostrar.map(r => (
          <label className="opcao-linha" key={r.id}>
            <input type="checkbox" checked={marcadas.has(chave(r.titulo))} onChange={e => alternar(r.titulo, e.target.checked)} />
            {r.titulo}
          </label>
        ))}
      </div>
    );
  }
  return <>
    <input id="config-vozes-recompensas" type="text" value={Array.isArray(valor) ? valor.join(', ') : valor} placeholder="Voz do Robô, Voz da Vovó" spellCheck={false}
           onChange={e => aoMudar(e.target.value)} />
    <p className="dica">{lendo ? 'Lendo as recompensas…' : 'Separadas por vírgula.'}{!lendo && <> <button type="button" className="link" id="config-vozes-ler" onClick={ler}>Ler as recompensas</button></>}</p>
  </>;
}
