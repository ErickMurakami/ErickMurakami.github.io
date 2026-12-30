---
title: "Spring AI vs LangChain4j: uma escolha de modelo de programação"
description: "Dá para criar agentes em Java com qualquer um dos dois. O que ajuda é saber onde termina o framework, onde começa o modelo de agente e onde entra o MCP."
date: 2026-12-30
category: "Engenharia de IA"
draft: false
localOnly: false
socialImage: "/articles/spring-ai-vs-langchain4j/social-card-pt.png"
socialImageAlt: "Card do artigo: Spring AI vs LangChain4j: uma escolha de modelo de programação."
---

[Read in English](/blog/spring-ai-vs-langchain4j/).

É a sua primeira daily em uma empresa nova. Você vem do desenvolvimento de software tradicional e nunca criou nada com agentes de IA. No quadro branco, alguém escreveu Spring AI vs LangChain4j, com o MCP em uma caixa ao lado e um ponto de interrogação. O time quer saber o que usar.

<a class="article-diagram" href="/articles/spring-ai-vs-langchain4j/whiteboard.svg"><img src="/articles/spring-ai-vs-langchain4j/whiteboard.svg" alt="Quadro branco com letra de marcador: Spring AI vs LangChain4j à esquerda, e MCP à direita, em uma caixa com um ponto de interrogação." width="900" height="440" /></a>

O quadro acerta ao deixar o MCP à parte, porque há duas perguntas diferentes ali:

- **Spring AI ou LangChain4j?** Os dois são frameworks, a biblioteca que chama o modelo de IA a partir do seu código Java. A principal diferença é o modelo de agente, ou seja, como você escreve o agente.
- **Precisamos de MCP?** O MCP é um protocolo para conversar com ferramentas de IA em outros sistemas. Dá para usá-lo com qualquer um dos frameworks, ou nem usar.

Então a primeira pergunta é, em grande parte, uma escolha de modelo de programação, e a segunda é sobre a fronteira da sua aplicação. Eu decido nesta ordem: **primeiro o framework, depois o modelo de agente, e MCP só em fronteira externa.**

## Meu viés, antes de você continuar

Uso mais Quarkus e LangChain4j nos meus projetos pessoais, então o LangChain4j me parece mais fácil para programar agentes. Se eu tivesse passado as mesmas horas com o Spring AI, talvez estivesse dizendo o contrário.

Trate a minha preferência como uma opinião enquanto você encontra a sua.

## O que os dois têm em comum

Um agente é um modelo de IA que chama ferramentas em um loop até terminar a tarefa. Uma ferramenta (tool) é um método Java que você descreve para o modelo: o modelo pede, e a sua aplicação executa.

Os dois frameworks cobrem isso, e os dois conseguem manter contexto, como as mensagens anteriores. O Spring AI descreve o [`ChatClient`](https://docs.spring.io/spring-ai/reference/chatclient/index.html), com seu loop de ferramentas e seus advisors, como [um agente por si só](https://docs.spring.io/spring-ai/reference/agents/chat-client.html). O LangChain4j oferece [AI Services](https://docs.langchain4j.dev/tutorials/ai-services) com [ferramentas](https://docs.langchain4j.dev/tutorials/tools) e memória, além de um [módulo agêntico](https://docs.langchain4j.dev/tutorials/agents) separado para combinar vários agentes.

Por isso, "qual deles suporta agentes?" não ajuda a escolher. "Como o nosso time vai escrever e manter este código?" é uma pergunta melhor.

## A mesma funcionalidade, escrita duas vezes

Pense em um analisador de currículos. O texto do currículo já está dentro da aplicação. O agente lê o texto, consulta o que a vaga exige e devolve um objeto Java em vez de texto livre, o que se chama saída estruturada:

```java
public record ResumeAnalysis(
    String summary,
    List<String> matchedSkills,
    List<String> missingSkills) {}
```

Os trechos abaixo são **ilustrações simplificadas do modelo de programação, não aplicações completas**. Imports, persistência e tratamento de erros ficaram de fora. Os dois assumem a OpenAI como provedor.

### LangChain4j, no estilo Quarkus

A ferramenta é um método em um bean CDI:

```java
@ApplicationScoped
public class JobTools {
    @Inject JobRepository jobs;

    @Tool("Retorna as habilidades exigidas por uma vaga")
    public List<String> requiredSkills(@P("Id da vaga") String jobId) {
        return jobs.requiredSkills(jobId);
    }
}
```

O AI service é uma interface:

```java
@RegisterAiService
public interface ResumeAnalyser {

    @SystemMessage("""
        Você avalia currículos em relação a uma vaga.
        Use apenas fatos declarados no currículo.
        """)
    @UserMessage("""
        Analise este currículo para a vaga {jobId}:
        {cvText}
        """)
    @ToolBox(JobTools.class)
    ResumeAnalysis analyse(String jobId, String cvText);
}
```

```properties
quarkus.langchain4j.openai.api-key=${OPENAI_API_KEY}
```

Você declara a conversa como um contrato, injeta `ResumeAnalyser` como qualquer outro bean, e a [extensão do Quarkus](https://docs.quarkiverse.io/quarkus-langchain4j/dev/ai-services.html) gera a implementação. O tipo de retorno indica a estrutura que deve ser pedida ao modelo.

### No estilo Spring AI

A ferramenta é um método em um componente Spring:

```java
@Component
class JobTools {
    private final JobRepository jobs;

    JobTools(JobRepository jobs) {
        this.jobs = jobs;
    }

    @Tool(description = "Retorna as habilidades exigidas por uma vaga")
    List<String> requiredSkills(
            @ToolParam(description = "Id da vaga") String jobId) {
        return jobs.requiredSkills(jobId);
    }
}
```

O analisador é um componente que guarda um `ChatClient`:

```java
@Component
class ResumeAnalyser {
    private final ChatClient chatClient;

    ResumeAnalyser(ChatClient.Builder builder, JobTools jobTools) {
        this.chatClient = builder
            .defaultSystem("""
                Você avalia currículos em relação a uma vaga.
                Use apenas fatos declarados no currículo.
                """)
            .defaultTools(jobTools)
            .build();
    }

    ResumeAnalysis analyse(String jobId, String cvText) {
        return chatClient.prompt()
            .user(u -> u
                .text("Analise este currículo para a vaga {jobId}:\n{cvText}")
                .param("jobId", jobId)
                .param("cvText", cvText))
            .call()
            .entity(ResumeAnalysis.class);
    }
}
```

```properties
spring.ai.openai.api-key=${OPENAI_API_KEY}
```

O Spring Boot fornece o `ChatClient.Builder`, você define os padrões, e cada chamada é uma cadeia fluente. Quem já usou `RestClient` ou `WebClient` lê este código sem esforço.

### O que mudou e o que não mudou

O prompt, a ferramenta e o resultado são os mesmos. O que mudou foi o lugar da chamada de IA. Na primeira versão, ela é uma **interface que você declara**. Na segunda, é um **cliente que você chama**.

É isso que chamo de modelo de programação.

## Onde cada um se destaca

### LangChain4j

Na minha experiência, AI services e ferramentas parecem naturais. Uma interface com mensagem de sistema, mensagem de usuário e uma lista de ferramentas é próxima de como eu já penso em um serviço. Para mim, é um código idiomático em Java, mais perto de Java puro e CDI.

Fora da integração com um framework, a configuração é mais manual, mas simples. Você monta o modelo, a memória e as ferramentas e passa tudo para `AiServices.builder(...)`. Nada é conectado sem que você tenha conectado, e eu gosto desse controle.

No Quarkus, a extensão assume a maior parte dessas ligações. Se o projeto já é Quarkus, escolher LangChain4j é óbvio para mim.

Ele não se limita ao Quarkus. Existe uma [integração com Spring Boot](https://docs.langchain4j.dev/tutorials/spring-boot-integration), com uma anotação `@AiService` própria, então "usamos Spring" não descarta o LangChain4j.

### Spring AI

A maior força é a familiaridade. Um time Spring já conhece `@Component`, injeção por construtor, starters e properties, então só a parte de IA do pull request é nova.

Os [advisors](https://docs.spring.io/spring-ai/reference/advisors/index.html) são um bom exemplo. Um advisor é um código que roda ao redor da chamada ao modelo, parecido com um filtro de servlet, para adicionar memória, recuperação de documentos, guardrails ou logs.

O LangChain4j cobre necessidades parecidas, com [memória de chat](https://docs.langchain4j.dev/tutorials/chat-memory), [retrieval augmentors](https://docs.langchain4j.dev/tutorials/rag), [guardrails](https://docs.langchain4j.dev/tutorials/guardrails) e [listeners](https://docs.langchain4j.dev/tutorials/observability). A diferença está na forma de organizar. Nele, são componentes separados que você conecta ao AI service ou ao modelo. O Spring AI os reúne em uma única cadeia ordenada de advisors ao redor da chamada do `ChatClient`.

A autoconfiguração também poupa trabalho, e o resto do ecossistema Spring está ali quando você precisar.

### Qual escolher, então?

- **Você usa Spring todo dia e gosta das anotações:** Spring AI é a escolha natural.
- **Você prefere configurar quase tudo por conta própria, mesmo dentro do Spring:** LangChain4j pode combinar mais.
- **Você usa principalmente Quarkus:** LangChain4j é o caminho natural.

Não estou dizendo que Quarkus com LangChain4j é melhor, em geral, do que Spring Boot com Spring AI. Depende da sua experiência, da stack do dia a dia, do que o time consegue manter e de onde ficam as fronteiras do projeto.

## MCP é outra pergunta

O [Model Context Protocol](https://modelcontextprotocol.io/docs/learn/architecture) padroniza como aplicações de IA acessam ferramentas e contexto que vivem em outros programas. Um servidor MCP oferece ferramentas, e um cliente MCP se conecta a um servidor e as usa. Como o HTTP, ele é um protocolo e não diz nada sobre como você constrói o seu agente.

O analisador de currículos acima já é um agente, e não há MCP nele. Suas ferramentas são métodos Java no mesmo processo.

O que importa é de que lado da fronteira da sua aplicação estão as ferramentas e quem as chama:

```text
1. Interno: sem MCP
   [ sua app: agente -> ferramentas Java -> banco ]

2. Cliente MCP: seu agente busca algo fora
   [ sua app: agente -> cliente MCP ] ---> [ servidor MCP: e-mail, Drive ]

3. Servidor MCP: outros agentes chamam você
   [ Claude, IDE, outro agente ] ---> [ servidor MCP: sua app -> analisador ]
```

### Versão 1: interna

O texto do currículo já está na sua aplicação. O agente o analisa e chama ferramentas locais. Colocar MCP aqui significa fazer a aplicação conversar consigo mesma por um protocolo.

Isso tem um preço:

- configuração de cliente e servidor
- autenticação
- schemas de ferramentas pensados para clientes que você não controla
- um transporte e versões de protocolo que precisam combinar dos dois lados
- observabilidade entre dois processos
- uma nova fronteira de segurança para defender

Para uma fronteira interna, considero isso um custo desnecessário. Uma chamada de método é mais simples.

É como colocar Redis em um CRUD pequeno. Nada está lento, ninguém pediu cache, e agora você tem mais uma coisa para operar e invalidar. Redis e MCP fazem trabalhos completamente diferentes. O que eles têm em comum aqui é chegar cedo demais.

### Versão 2: sua aplicação como cliente MCP

Agora as candidaturas chegam por e-mail ou ficam em uma pasta do Drive. Alguém baixa cada currículo à mão antes que o analisador possa vê-lo.

Aqui um cliente MCP faz sentido. O agente usa ferramentas oferecidas por um servidor MCP de e-mail ou Drive para encontrar e ler as candidaturas, e ninguém precisa baixar nada.

Voltando ao CRUD. Ele cresceu, as requisições estão ficando lentas e os mesmos dados são lidos do banco o tempo todo. Agora um cache resolve um problema que você consegue medir, então você introduz o Redis. Não coloca Kafka no mesmo dia, porque nada está pedindo por ele ainda.

O analisador está no mesmo ponto. Ele precisa de dados que vivem em outro sistema, então o cliente MCP tem um trabalho a fazer. Ninguém de fora está chamando o seu analisador ainda, então o servidor pode esperar.

É aqui que os modelos de programação voltam a aparecer. No **Spring AI**, você adiciona um [starter de cliente](https://docs.spring.io/spring-ai/reference/mcp/client/index.html) e declara a conexão nas properties:

```properties
spring.ai.mcp.client.streamable-http.connections.drive.url=https://drive-mcp.example.com
```

A autoconfiguração então fornece um provedor de tool callbacks, que você [passa para o `ChatClient`](https://docs.spring.io/spring-ai/reference/tools/mcp.html) junto das ferramentas locais:

```java
ApplicationReviewer(ChatClient.Builder builder, JobTools jobTools,
                    SyncMcpToolCallbackProvider mcpTools) {
    this.chatClient = builder
        .defaultTools(jobTools, mcpTools)
        .build();
}
```

No **LangChain4j puro**, você monta [cada peça](https://docs.langchain4j.dev/tutorials/mcp) explicitamente:

```java
McpTransport transport = StreamableHttpMcpTransport.builder()
    .url("https://drive-mcp.example.com/mcp")
    .build();

McpClient client = DefaultMcpClient.builder()
    .key("drive")
    .transport(transport)
    .build();

McpToolProvider driveTools = McpToolProvider.builder()
    .mcpClients(client)
    .filterToolNames("search_files", "read_file")
    .build();
```

Depois, você entrega `driveTools` ao builder do AI service com `.toolProvider(driveTools)`. O endereço do servidor e os nomes das ferramentas são fictícios.

É mais código, e cada decisão fica visível, inclusive quais ferramentas remotas o agente pode usar. O Spring AI também permite filtrar, por meio de um bean `McpToolFilter`.

O **Quarkus** fica mais perto da experiência do Spring: você configura o cliente nas properties e [habilita o uso por método](https://docs.quarkiverse.io/quarkus-langchain4j/dev/mcp.html) com `@McpToolBox("drive")`.

Um aviso para os três: currículo é texto não confiável e pode esconder instruções para o modelo. Isso se chama prompt injection e pesa mais quando o agente alcança uma caixa de e-mail ou uma pasta do Drive. Exponha apenas as ferramentas de que ele precisa.

### Versão 3: sua aplicação como servidor MCP

Agora inverta a seta. Alguém do recrutamento trabalha no Claude, ou o agente de um colega precisa da sua análise. Eles querem chamar o seu analisador de currículos como ferramenta.

O CRUD também avançou. O cache ajudou com as requisições lentas, mas agora o problema é outro: quando um registro muda, outros serviços precisam ficar sabendo. O Redis entrou para acelerar as leituras, então você traz o Kafka para publicar essas mudanças.

O seu analisador agora também tem outros sistemas que dependem dele, e é para isso que serve o servidor MCP. A forma de conversar é diferente: o Kafka envia eventos, enquanto um cliente MCP chama a sua ferramenta e espera a resposta. O que importa aqui é que cada peça entrou quando havia necessidade.

Você o expõe por um servidor MCP. Com o [Quarkus MCP Server](https://docs.quarkiverse.io/quarkus-mcp-server/dev/index.html), isso é declarativo:

```java
public class ResumeMcpTools {
    @Inject ResumeAnalyser analyser;

    @Tool(description = "Analisa um currículo em relação a uma vaga")
    ResumeAnalysis analyseResume(
            @ToolArg(description = "Id da vaga") String jobId,
            @ToolArg(description = "Currículo em texto puro") String cvText) {
        return analyser.analyse(jobId, cvText);
    }
}
```

O Spring AI tem um equivalente, com [`@McpTool` e `@McpToolParam`](https://docs.spring.io/spring-ai/reference/mcp/annotations/server.html) em um componente Spring.

Atenção aos imports. Este `@Tool` vem de `io.quarkiverse.mcp.server`. O do trecho com LangChain4j vem de `dev.langchain4j.agent.tool`, e o Spring AI tem o seu. O nome é o mesmo, mas o primeiro publica um método para outros sistemas, enquanto os outros dois o oferecem ao seu próprio agente.

Planeje também a segurança. Este endpoint lida com dados pessoais, então precisa de autenticação desde o começo. A documentação do Spring AI [avisa](https://docs.spring.io/spring-ai/reference/mcp/server/index.html) que seus transportes HTTP de servidor não têm autenticação por padrão.

### Dois testes rápidos de fronteira

- **Uma busca de vagas que envia resultados para WhatsApp ou Discord.** O canal é externo, então MCP é uma opção. Se você só envia um tipo de mensagem, uma chamada de API comum pode bastar.
- **Um analisador de finanças pessoais sobre o seu próprio banco de dados.** Tudo é interno. Sem MCP, até que outro agente precise fazer perguntas a ele.

O MCP vale o custo quando ferramentas ou contexto vivem fora da sua aplicação, ou quando outro sistema precisa chamar o seu.

## Checklist de decisão

Responda na ordem. Pare quando tiver o suficiente para o diagrama.

| Etapa | Pergunta | Se sim |
| --- | --- | --- |
| 1. Framework | O projeto já é Quarkus? | LangChain4j, pela extensão do Quarkus |
| | É Spring, com um time à vontade nas convenções do Spring? | Spring AI |
| | É Spring, mas você quer fazer a maior parte das ligações? | Considere LangChain4j |
| 2. Modelo de agente | Prefere declarar a chamada de IA como interface? | Aponta para AI services do LangChain4j |
| | Prefere um cliente fluente com advisors ao redor? | Aponta para o `ChatClient` do Spring AI |
| | Um agente com poucas ferramentas basta? | Comece por aí, antes de combinar vários |
| 3. MCP | Todas as ferramentas e quem as chama estão dentro da aplicação? | Sem MCP |
| | Há ferramentas ou contexto em outro sistema? | Considere um cliente MCP |
| | Um agente externo precisa chamar o seu sistema? | Considere um servidor MCP, com autenticação |

Se as etapas 1 e 2 discordarem, eu seguiria a etapa 1. É mais fácil aprender um novo estilo de API do que uma stack inteira.

Se você precisar de uma frase para a daily:

> Vamos usar o framework que o time já conhece, começar com um agente e ferramentas locais, e adicionar MCP só onde cruzarmos a fronteira de um sistema.

## De volta ao quadro branco

Agora dá para responder ao ponto de interrogação do MCP. Desenhe uma caixa para a sua aplicação, com o agente e as ferramentas locais dentro. Depois, pergunte o que está fora dessa caixa e quem precisa chamar quem. Se uma seta atravessa a linha, talvez o MCP entre ali. Se nenhuma atravessa, deixe-o de fora por enquanto.

Spring AI vs LangChain4j vira então uma discussão menor, e a sua stack atual provavelmente resolve. Quando esse assunto confunde, a causa costuma ser as fronteiras, não o nome da biblioteca.
