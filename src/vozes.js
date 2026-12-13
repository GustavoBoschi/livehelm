// Vozes de TTS (Creati's Bot ou outro bot que lê os resgates em voz alta): decide quais resgates são de voz, para o dock mostrar o botão Pular e manter a linha no
// chat geral. Sem React nem rede. O bot de voz toca sozinho na hora do resgate; o dock só o corta (comando no chat) e o silencia: dentro do overlay (a ação Painel:
// Controles v5 grava a global persistente VARIAVEL_DAS_VOZES e avisa o overlay, que tira o alerta do bot da página) ou numa fonte própria do OBS (mudo da fonte).

const semAcento = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim();

// Os nomes das recompensas de voz das configurações, já sem acento, maiúscula e espaços a mais: a lista marcada (array de títulos, que podem ter vírgula) ou o
// texto digitado, separado por vírgula.
export const nomesDasRecompensas = valor => (Array.isArray(valor) ? valor : String(valor || '').split(',')).map(semAcento).filter(Boolean);

// É um resgate de voz? Só na Twitch (é onde o bot de voz atende), só resgate com texto (o que a voz lê) e só das recompensas marcadas como de voz (lista vazia:
// nenhuma). `vozes` é a seção `vozes` das configurações.
export function ehResgateDeVoz({ plataforma, evento, titulo, texto }, vozes) {
  if (!vozes || !vozes.ligado || plataforma !== 'twitch' || evento !== 'reward' || !String(texto || '').trim()) return false;
  const nomes = nomesDasRecompensas(vozes.recompensas);
  return nomes.includes(semAcento(titulo));
}

export const VARIAVEL_DAS_VOZES = 'livehelmVozesMudas';
const TIPO_DO_AVISO = 'LivehelmVozes';
const booleano = v => (v === true || v === 'true' || v === 'True' ? true : v === false || v === 'false' || v === 'False' ? false : null);

// O aviso que a ação Painel: Controles manda ao silenciar ({ event: { type: 'LivehelmVozes' }, data: { mudo } }), que chega como General.Custom: true/false, ou
// null se a mensagem não for ele. Aceita o JSON como objeto, como texto ou com um envelope a mais, como o do LivePix.
export function mudoDoAviso(msg) {
  if (!msg || !msg.event) return null;
  const { source, type } = msg.event;
  if (source === 'Custom' && type === TIPO_DO_AVISO) return msg.data && typeof msg.data === 'object' ? booleano(msg.data.mudo) : null;
  if (source !== 'General' || type !== 'Custom') return null;
  let carga = msg.data;
  for (let i = 0; i < 3 && carga !== undefined && carga !== null; i++) {
    if (typeof carga === 'string') {
      try { carga = JSON.parse(carga); } catch (_) { return null; }
    }
    if (!carga || typeof carga !== 'object') return null;
    if (carga.event && carga.event.type === TIPO_DO_AVISO) return carga.data && typeof carga.data === 'object' ? booleano(carga.data.mudo) : null;
    carga = carga.data;
  }
  return null;
}

// A resposta do GetGlobal persistente ({ variables: { nome: { value } } }): true/false, ou null sem a variável (nunca silenciou).
export function mudoDaGlobal(resposta) {
  if (!resposta || resposta.status === 'error') return null;
  const variavel = (resposta.variables && resposta.variables[VARIAVEL_DAS_VOZES]) || resposta.variable;
  return variavel && typeof variavel === 'object' ? booleano(variavel.value) : null;
}
