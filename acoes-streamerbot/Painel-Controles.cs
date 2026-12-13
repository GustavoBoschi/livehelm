using System;
using System.Text;

public class CPHInline
{
    // Global (nao persistente) onde o resultado fica para o LiveHelm buscar pelo WebSocket.
    const string VariavelDeResposta = "painelControles";
    const int VERSAO = 6; // 2: tambem cumpre e reembolsa resgates, responde mensagens e le o perfil de quem escreve; 3: o clipe nao usa mais o tipo ClipData (a v2 NAO compilava: error CS0012, e nenhuma funcao do painel respondia) e ganhou o modo escudo; 4: abre links no navegador do PC; 5: silencia as vozes dos resgates no overlay; 6: lista as recompensas e diz quais foram criadas pelo Streamer.bot, e guarda quais sao de voz
    // Global PERSISTENTE com o estado do Silenciar vozes (true = mudas): o overlay e o LiveHelm a leem ao conectar, entao o estado sobrevive a recarregar a pagina.
    const string VariavelDasVozes = "livehelmVozesMudas";
    // Global PERSISTENTE com os nomes das recompensas de voz (lista JSON), que o overlay le ao conectar.
    const string VariavelDasRecompensasDeVoz = "livehelmVozesRecompensas";
    // false: as respostas saem com a sua conta; true: com a conta do bot
    const bool USAR_BOT = false;

    string Texto(string nome)
    {
        object valor;
        return args.TryGetValue(nome, out valor) && valor != null ? valor.ToString() : "";
    }

    // Numero inteiro de um argumento, preso entre minimo e maximo; sem numero valido, o padrao.
    int Numero(string nome, int padrao, int minimo, int maximo)
    {
        int n;
        if (!int.TryParse(Texto(nome).Trim(), out n)) n = padrao;
        return Math.Max(minimo, Math.Min(maximo, n));
    }

    // Texto entre aspas para JSON (barra, aspas e caracteres de controle escapados).
    string Aspas(string texto)
    {
        StringBuilder s = new StringBuilder("\"");
        foreach (char c in texto ?? "")
        {
            if (c == '\\' || c == '"') s.Append('\\').Append(c);
            else if (c < ' ') s.Append("\\u").Append(((int)c).ToString("x4"));
            else s.Append(c);
        }
        return s.Append('"').ToString();
    }

    string Bool(bool valor)
    {
        return valor ? "true" : "false";
    }

    // Guarda { pedido, ok, erro, url, versao, perfil, recompensas } em VariavelDeResposta. O LiveHelm so aceita a resposta que traz o pedido dele; url e o link do clipe
    // criado, perfil (um objeto JSON ja pronto, ou null) e o perfil de quem escreve e recompensas (uma lista JSON ja pronta, ou null) e a lista de recompensas.
    void Responder(string pedido, bool ok, string erro, string url, string perfil = null, string recompensas = null)
    {
        string json = "{\"pedido\":" + Aspas(pedido) + ",\"ok\":" + Bool(ok) + ",\"erro\":" + Aspas(erro) + ",\"url\":" + Aspas(url)
            + ",\"versao\":" + VERSAO + ",\"perfil\":" + (perfil ?? "null") + ",\"recompensas\":" + (recompensas ?? "null") + "}";
        CPH.SetGlobalVar(VariavelDeResposta, json, false);
    }

    // Um id (de mensagem, usuario, recompensa ou resgate) so tem letras, numeros, hifen, sublinhado e dois-pontos: o pedido vem pelo WebSocket, entao nao se confia no que chega.
    bool IdValido(string id)
    {
        if (string.IsNullOrEmpty(id) || id.Length > 120) return false;
        foreach (char c in id)
            if (!(char.IsLetterOrDigit(c) || c == '-' || c == '_' || c == ':')) return false;
        return true;
    }

    // Os controles do LiveHelm que nao cabem nas outras acoes. Args:
    //   acao = modo_chat | clipe | resgate | responder | perfil_twitch | abrir_link | vozes | recompensas | vozes_recompensas | ping
    //   pedido (devolvido na resposta)
    //   modo_chat: modo (emotes, lento, seguidores ou inscritos), ligar (true ou false), segundos (modo lento, 3 a 120), minutos (so seguidores, 0 a 129600)
    //   clipe: titulo (vazio = o titulo da live), duracao (5 a 60 segundos)
    //   resgate: decisao (cumprir ou reembolsar), rewardId, redemptionId (so Twitch)
    //   responder: plataforma (twitch, kick ou youtube), mensagemId, mensagem, usuario (o YouTube nao tem resposta: a mensagem sai com @usuario)
    //   perfil_twitch: usuarioId
    //   abrir_link: url (so http e https; abre no navegador padrao do computador)
    //   vozes: mudo (true ou false; o overlay descarrega ou recarrega o alerta do bot de voz)
    //   recompensas: sem argumentos (devolve as recompensas da Twitch com id, titulo, nossa e texto)
    //   vozes_recompensas: recompensas (os nomes das recompensas de voz, um por linha)
    // Modo do chat, clipe, resgate e perfil existem so na Twitch: o Streamer.bot nao tem isso para a Kick nem para o YouTube.
    public bool Execute()
    {
        string pedido = Texto("pedido");
        string acao = Texto("acao").Trim().ToLowerInvariant();
        try
        {
            if (acao == "modo_chat") return ModoDoChat(pedido);
            if (acao == "clipe") return Clipe(pedido);
            if (acao == "resgate") return Resgate(pedido);
            if (acao == "responder") return ResponderMensagem(pedido);
            if (acao == "perfil_twitch") return PerfilDaTwitch(pedido);
            if (acao == "abrir_link") return AbrirLink(pedido);
            if (acao == "vozes") return Vozes(pedido);
            if (acao == "recompensas") return Recompensas(pedido);
            if (acao == "vozes_recompensas") return RecompensasDeVoz(pedido);
            if (acao == "ping")
            {
                Responder(pedido, true, "", "");
                return true;
            }
            CPH.LogWarn("Painel: Controles recebeu uma acao desconhecida (\"" + acao + "\").");
            Responder(pedido, false, "acao desconhecida: " + acao, "");
            return false;
        }
        catch (Exception e)
        {
            CPH.LogError("Painel: Controles falhou (" + e.Message + ")");
            Responder(pedido, false, e.Message, "");
            return false;
        }
    }

    bool ModoDoChat(string pedido)
    {
        string modo = Texto("modo").Trim().ToLowerInvariant();
        bool ligar = Texto("ligar").Trim().ToLowerInvariant() == "true";
        switch (modo)
        {
            case "emotes":
                CPH.TwitchEmoteOnly(ligar);
                break;
            case "lento":
                CPH.TwitchSlowMode(ligar, Numero("segundos", 30, 3, 120));
                break;
            case "seguidores":
                CPH.TwitchFollowMode(ligar, Numero("minutos", 0, 0, 129600));
                break;
            case "inscritos":
                CPH.TwitchSubscriberOnly(ligar);
                break;
            case "escudo":
                if (!(ligar ? CPH.TwitchShieldModeOn() : CPH.TwitchShieldModeOff()))
                {
                    CPH.LogWarn("Painel: a Twitch nao mudou o modo escudo (a conta precisa ser moderadora do canal).");
                    Responder(pedido, false, "a Twitch nao mudou o modo escudo", "");
                    return false;
                }
                break;
            default:
                CPH.LogWarn("Painel: Controles recebeu um modo de chat desconhecido (\"" + modo + "\").");
                Responder(pedido, false, "modo de chat desconhecido: " + modo, "");
                return false;
        }
        Responder(pedido, true, "", "");
        return true;
    }

    string UrlDoClipe(string titulo, int duracao)
    {
        Type[] tipos = new Type[] { typeof(string), typeof(int) };
        object[] valores = new object[] { titulo == "" ? null : titulo, duracao };
        System.Reflection.MethodInfo metodo = CPH.GetType().GetMethod("CreateClip", tipos);
        if (metodo == null)
            foreach (Type i in CPH.GetType().GetInterfaces())
            {
                metodo = i.GetMethod("CreateClip", tipos);
                if (metodo != null) break;
            }
        if (metodo == null) { CPH.LogWarn("Painel: este Streamer.bot nao tem o CreateClip."); return ""; }
        object clipe = metodo.Invoke(CPH, valores);
        if (clipe == null) return "";
        System.Reflection.PropertyInfo url = clipe.GetType().GetProperty("Url");
        return url == null ? "" : Convert.ToString(url.GetValue(clipe, null)) ?? "";
    }

    bool Clipe(string pedido)
    {
        string titulo = Texto("titulo").Trim();
        if (titulo.Length > 100) titulo = titulo.Substring(0, 100);
        // O tipo do clipe (ClipData) mora na Twitch.Common.dll, que esta acao nao referencia (a lista de References nasce so com o mscorlib): usar o tipo direto
        // faz o codigo INTEIRO deixar de compilar (error CS0012) e nenhuma funcao do painel funciona. Por isso o CreateClip e chamado e lido por reflexao.
        string url = UrlDoClipe(titulo, Numero("duracao", 30, 5, 60));
        if (url == "")
        {
            CPH.LogWarn("Painel: a Twitch nao criou o clipe (a live precisa estar no ar na Twitch).");
            Responder(pedido, false, "a Twitch nao criou o clipe (a live precisa estar no ar)", "");
            return false;
        }
        Responder(pedido, true, "", url);
        return true;
    }

    // Cumpre ou reembolsa um resgate de pontos da Twitch que esta na fila de resgates. Resgate que se completa sozinho (skip queue) ou ja resolvido nao aceita.
    bool Resgate(string pedido)
    {
        string decisao = Texto("decisao").Trim().ToLowerInvariant();
        string recompensa = Texto("rewardId").Trim();
        string resgate = Texto("redemptionId").Trim();
        if ((decisao != "cumprir" && decisao != "reembolsar") || !IdValido(recompensa) || !IdValido(resgate))
        {
            CPH.LogWarn("Painel: Controles recebeu um pedido de resgate invalido.");
            Responder(pedido, false, "pedido de resgate invalido", "");
            return false;
        }
        bool feito = decisao == "cumprir" ? CPH.TwitchRedemptionFulfill(recompensa, resgate) : CPH.TwitchRedemptionCancel(recompensa, resgate);
        if (!feito) CPH.LogWarn("Painel: a Twitch nao aceitou " + (decisao == "cumprir" ? "cumprir" : "reembolsar") + " o resgate (ja resolvido, ou a recompensa se resolve sozinha).");
        Responder(pedido, feito, feito ? "" : "a Twitch nao aceitou (o resgate ja foi resolvido ou a recompensa se resolve sozinha)", "");
        return feito;
    }

    // Responde a uma mensagem do chat. A Twitch e a Kick tem resposta de verdade (ligada a mensagem); o YouTube nao tem, entao a mensagem sai com @usuario.
    bool ResponderMensagem(string pedido)
    {
        string plataforma = Texto("plataforma").Trim().ToLowerInvariant();
        string mensagem = Texto("mensagem").Trim();
        string mensagemId = Texto("mensagemId").Trim();
        string usuario = Texto("usuario").Trim();
        if (mensagem.Length > 480) mensagem = mensagem.Substring(0, 480);
        if (mensagem == "")
        {
            Responder(pedido, false, "mensagem vazia", "");
            return false;
        }
        if (plataforma == "twitch" || plataforma == "kick")
        {
            if (!IdValido(mensagemId))
            {
                Responder(pedido, false, "faltou o id da mensagem a responder", "");
                return false;
            }
            if (plataforma == "twitch") CPH.TwitchReplyToMessage(mensagem, mensagemId, USAR_BOT, true);
            else CPH.KickReplyToMessage(mensagem, mensagemId, USAR_BOT, true);
        }
        else if (plataforma == "youtube")
        {
            var live = CPH.YouTubeGetLatestMonitoredBroadcast();
            if (live == null)
            {
                CPH.LogWarn("Painel: nao respondi no YouTube porque o Streamer.bot nao esta monitorando nenhuma transmissao.");
                Responder(pedido, false, "o Streamer.bot nao esta monitorando nenhuma transmissao do YouTube", "");
                return false;
            }
            CPH.SendYouTubeMessageToLatestMonitored((usuario != "" ? "@" + usuario + " " : "") + mensagem, USAR_BOT);
        }
        else
        {
            Responder(pedido, false, "plataforma desconhecida: " + plataforma, "");
            return false;
        }
        Responder(pedido, true, "", "");
        return true;
    }

    // Endereco que pode ser aberto no navegador, ou "" se nao pode. O pedido vem pelo WebSocket (qualquer programa conectado pode mandar), entao so passa um
    // endereco absoluto http ou https, sem espaco nem caractere de controle, sem usuario e senha, com ponto no nome do site e de ate 500 caracteres: nada de
    // javascript:, file:, caminho de rede ou programa. Conferido a mao porque o tipo Uri mora na System.dll, que a acao nao referencia.
    public static string UrlSegura(string url)
    {
        if (string.IsNullOrEmpty(url) || url.Length > 500) return "";
        foreach (char c in url)
            if (char.IsWhiteSpace(c) || char.IsControl(c) || c == '\\' || c == '"' || c > '~') return "";
        string minusculo = url.ToLowerInvariant();
        int inicio = minusculo.StartsWith("https://", StringComparison.Ordinal) ? 8 : minusculo.StartsWith("http://", StringComparison.Ordinal) ? 7 : -1;
        if (inicio < 0) return "";
        int fim = url.IndexOfAny(new char[] { '/', '?', '#' }, inicio);
        string site = fim < 0 ? url.Substring(inicio) : url.Substring(inicio, fim - inicio);
        int porta = site.IndexOf(':');
        string nome = porta < 0 ? site : site.Substring(0, porta);
        if (nome.Length == 0 || nome.IndexOf('.') < 0 || nome[0] == '.' || nome[nome.Length - 1] == '.') return "";
        foreach (char c in nome)
            if (!(char.IsLetterOrDigit(c) || c == '.' || c == '-')) return "";
        if (porta >= 0)
        {
            string numero = site.Substring(porta + 1);
            if (numero.Length == 0 || numero.Length > 5) return "";
            foreach (char c in numero)
                if (!char.IsDigit(c)) return "";
        }
        return url;
    }

    // Process.Start(string): com um endereco, o Windows o abre no navegador padrao. O tipo Process mora na System.dll, que a acao nao referencia (a lista de
    // References nasce so com o mscorlib): usar o tipo direto faz o codigo inteiro deixar de compilar, por isso ele e achado por reflexao.
    public static System.Reflection.MethodInfo IniciarProcesso()
    {
        Type tipo = Type.GetType("System.Diagnostics.Process, System, Version=4.0.0.0, Culture=neutral, PublicKeyToken=b77a5c561934e089");
        return tipo == null ? null : tipo.GetMethod("Start", new Type[] { typeof(string) });
    }

    // As recompensas da Twitch do canal. nossa = criada pelo Streamer.bot (IsOurs): a Twitch so deixa cumprir ou reembolsar os resgates dessas, entao o LiveHelm
    // esconde os botoes das outras. Uma recompensa criada depois desta leitura nao esta na lista: o LiveHelm le de novo quando chega um resgate de uma que ele nao conhece.
    bool Recompensas(string pedido)
    {
        var lista = CPH.TwitchGetRewards();
        StringBuilder s = new StringBuilder("[");
        if (lista != null)
        {
            foreach (var r in lista)
            {
                if (r == null || string.IsNullOrEmpty(r.Id)) continue;
                if (s.Length > 1) s.Append(',');
                s.Append("{\"id\":").Append(Aspas(r.Id)).Append(",\"titulo\":").Append(Aspas(r.Title)).Append(",\"nossa\":").Append(Bool(r.IsOurs)).Append(",\"texto\":").Append(Bool(r.InputRequired)).Append('}');
            }
        }
        Responder(pedido, true, "", "", null, s.Append(']').ToString());
        return true;
    }

    // Quais recompensas sao de voz (escolhidas no LiveHelm): grava a lista e avisa o overlay na hora, que so trata como voz os resgates delas. Ate 50 nomes de ate 45
    // letras (o maximo da Twitch), sem caracteres de controle; o resto e ignorado.
    bool RecompensasDeVoz(string pedido)
    {
        StringBuilder s = new StringBuilder("[");
        int total = 0;
        foreach (string parte in Texto("recompensas").Split('\n'))
        {
            string nome = parte.Trim();
            if (nome.Length == 0 || nome.Length > 45 || total >= 50) continue;
            bool valido = true;
            foreach (char c in nome)
                if (char.IsControl(c)) valido = false;
            if (!valido) continue;
            if (total > 0) s.Append(',');
            s.Append(Aspas(nome));
            total++;
        }
        string lista = s.Append(']').ToString();
        CPH.SetGlobalVar(VariavelDasRecompensasDeVoz, lista, true);
        CPH.WebsocketBroadcastJson("{\"event\":{\"source\":\"Custom\",\"type\":\"LivehelmVozesRecompensas\"},\"data\":{\"recompensas\":" + lista + "}}");
        Responder(pedido, true, "", "");
        return true;
    }

    // Silenciar vozes: grava o estado e avisa na hora quem esta conectado ao WebSocket (o overlay tira ou devolve o alerta do bot de voz; o LiveHelm troca o botao).
    // O aviso tem o mesmo formato do da acao LivePix e chega como General.Custom. So aceita true ou false: nada do que vem pelo WebSocket vai para o JSON.
    bool Vozes(string pedido)
    {
        string valor = Texto("mudo").Trim().ToLowerInvariant();
        if (valor != "true" && valor != "false")
        {
            Responder(pedido, false, "mudo precisa ser true ou false", "");
            return false;
        }
        bool mudo = valor == "true";
        CPH.SetGlobalVar(VariavelDasVozes, mudo, true);
        CPH.WebsocketBroadcastJson("{\"event\":{\"source\":\"Custom\",\"type\":\"LivehelmVozes\"},\"data\":{\"mudo\":" + Bool(mudo) + "}}");
        Responder(pedido, true, "", "");
        return true;
    }

    // Abre um link das redes do LiveHelm no navegador do computador (o navegador do OBS abriria uma janela dele).
    bool AbrirLink(string pedido)
    {
        string url = UrlSegura(Texto("url").Trim());
        if (url == "")
        {
            CPH.LogWarn("Painel: Controles recusou abrir um endereco que nao e http ou https.");
            Responder(pedido, false, "endereco recusado (so http e https)", "");
            return false;
        }
        System.Reflection.MethodInfo iniciar = IniciarProcesso();
        if (iniciar == null)
        {
            Responder(pedido, false, "este computador nao deixou abrir o navegador", "");
            return false;
        }
        try
        {
            iniciar.Invoke(null, new object[] { url });
        }
        catch (System.Reflection.TargetInvocationException e)
        {
            // A reflexao embrulha o erro do Windows: o motivo de verdade (sem navegador padrao, por exemplo) esta dentro.
            string motivo = e.InnerException != null ? e.InnerException.Message : e.Message;
            CPH.LogWarn("Painel: Controles nao conseguiu abrir o navegador (" + motivo + ")");
            Responder(pedido, false, motivo, "");
            return false;
        }
        Responder(pedido, true, "", "");
        return true;
    }

    // O perfil de quem escreve na Twitch (idade da conta, se segue, se e sub, moderador ou VIP...), em JSON, para o cartao do dock.
    bool PerfilDaTwitch(string pedido)
    {
        string id = Texto("usuarioId").Trim();
        if (!IdValido(id))
        {
            Responder(pedido, false, "faltou o id do usuario", "");
            return false;
        }
        var u = CPH.TwitchGetExtendedUserInfoById(id);
        if (u == null)
        {
            Responder(pedido, false, "a Twitch nao devolveu o perfil", "");
            return false;
        }
        string criada = u.CreatedAt.Year > 1990 ? u.CreatedAt.ToUniversalTime().ToString("yyyy-MM-dd'T'HH:mm:ss'Z'") : "";
        string perfil = "{\"nome\":" + Aspas(u.UserName) + ",\"login\":" + Aspas(u.UserLogin) + ",\"descricao\":" + Aspas(u.Description) + ",\"foto\":" + Aspas(u.ProfileImageUrl)
            + ",\"criadaEm\":" + Aspas(criada) + ",\"seguindo\":" + Bool(u.IsFollowing) + ",\"inscrito\":" + Bool(u.IsSubscribed) + ",\"nivelSub\":" + Aspas(u.SubscriptionTier)
            + ",\"moderador\":" + Bool(u.IsModerator) + ",\"vip\":" + Bool(u.IsVip) + ",\"afiliado\":" + Bool(u.IsAffiliate) + ",\"parceiro\":" + Bool(u.IsPartner) + "}";
        Responder(pedido, true, "", "", perfil);
        return true;
    }
}
