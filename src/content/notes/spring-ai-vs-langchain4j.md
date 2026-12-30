---
title: "Spring AI vs LangChain4j: A Programming Model Choice"
description: "Java can build agents with either one. What helps is knowing where the framework ends, where the agent model begins, and where MCP belongs."
date: 2026-12-30
category: "AI engineering"
draft: false
localOnly: false
socialImage: "/articles/spring-ai-vs-langchain4j/social-card-en.png"
socialImageAlt: "Article card: Spring AI vs LangChain4j: A Programming Model Choice."
---

[Leia em português](/pt/blog/spring-ai-vs-langchain4j/).

It is your first daily meeting at a new company. You come from traditional software development, and you have never built anything with AI agents. On the whiteboard, someone has written Spring AI vs LangChain4j, with MCP in a box to the side and a question mark next to it. The team wants to know what to use.

<a class="article-diagram" href="/articles/spring-ai-vs-langchain4j/whiteboard.svg"><img src="/articles/spring-ai-vs-langchain4j/whiteboard.svg" alt="Whiteboard with marker handwriting: Spring AI vs LangChain4j on the left, and MCP on the right in a box with a question mark." width="900" height="440" /></a>

The board is right to keep MCP apart, because there are two different questions on it:

- **Spring AI or LangChain4j?** Both are frameworks, the library that calls the AI model from your Java code. The main difference is the agent model, which is how you write the agent.
- **Do we need MCP?** MCP is a protocol for talking to AI tools in other systems. You could use it with either framework, or not at all.

So the first question is mostly a programming-model choice, and the second is about the boundary of your application. I decide in this order: **framework first, agent model second, MCP only at an external boundary.**

## My bias, before you read further

I use Quarkus and LangChain4j more in my personal projects, so LangChain4j feels easier to me for agent-style programming. If I had spent the same hours with Spring AI, I might be telling you the opposite.

Treat my preference as one opinion while you look for yours.

## What the two have in common

An agent is an AI model that calls tools in a loop until the task is done. A tool is a Java method you describe to the model: the model asks for it, and your application runs it.

Both frameworks cover that, and both can keep context, such as earlier messages. Spring AI describes [`ChatClient`](https://docs.spring.io/spring-ai/reference/chatclient/index.html), with its tool loop and advisors, as [an agent in its own right](https://docs.spring.io/spring-ai/reference/agents/chat-client.html). LangChain4j gives you [AI Services](https://docs.langchain4j.dev/tutorials/ai-services) with [tools](https://docs.langchain4j.dev/tutorials/tools) and memory, plus a separate [agentic module](https://docs.langchain4j.dev/tutorials/agents) for composing several agents.

So "which one supports agents?" will not help you choose. "How will our team write and maintain this code?" is a better question.

## The same feature, written twice

Take a resume analyser. The CV text is already inside the application. The agent reads it, looks up what the job requires, and returns a Java object instead of free text, which is called structured output:

```java
public record ResumeAnalysis(
    String summary,
    List<String> matchedSkills,
    List<String> missingSkills) {}
```

The snippets below are **simplified illustrations of the programming model, not complete applications**. Imports, persistence and error handling are left out. Both assume OpenAI as the provider.

### LangChain4j, Quarkus style

The tool is a method on a CDI bean:

```java
@ApplicationScoped
public class JobTools {
    @Inject JobRepository jobs;

    @Tool("Returns the required skills for a job opening")
    public List<String> requiredSkills(@P("Job opening id") String jobId) {
        return jobs.requiredSkills(jobId);
    }
}
```

The AI service is an interface:

```java
@RegisterAiService
public interface ResumeAnalyser {

    @SystemMessage("""
        You review CVs against a job opening.
        Use only facts stated in the CV.
        """)
    @UserMessage("""
        Analyse this CV for job {jobId}:
        {cvText}
        """)
    @ToolBox(JobTools.class)
    ResumeAnalysis analyse(String jobId, String cvText);
}
```

```properties
quarkus.langchain4j.openai.api-key=${OPENAI_API_KEY}
```

You declare the conversation as a contract, inject `ResumeAnalyser` like any other bean, and the [Quarkus extension](https://docs.quarkiverse.io/quarkus-langchain4j/dev/ai-services.html) generates the implementation. The return type tells it what structure to ask the model for.

### Spring AI style

The tool is a method on a Spring component:

```java
@Component
class JobTools {
    private final JobRepository jobs;

    JobTools(JobRepository jobs) {
        this.jobs = jobs;
    }

    @Tool(description = "Returns the required skills for a job opening")
    List<String> requiredSkills(
            @ToolParam(description = "Job opening id") String jobId) {
        return jobs.requiredSkills(jobId);
    }
}
```

The analyser is a component that holds a `ChatClient`:

```java
@Component
class ResumeAnalyser {
    private final ChatClient chatClient;

    ResumeAnalyser(ChatClient.Builder builder, JobTools jobTools) {
        this.chatClient = builder
            .defaultSystem("""
                You review CVs against a job opening.
                Use only facts stated in the CV.
                """)
            .defaultTools(jobTools)
            .build();
    }

    ResumeAnalysis analyse(String jobId, String cvText) {
        return chatClient.prompt()
            .user(u -> u
                .text("Analyse this CV for job {jobId}:\n{cvText}")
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

Spring Boot supplies the `ChatClient.Builder`, you set the defaults, and each call is a fluent chain. If you have used `RestClient` or `WebClient`, you already know how this reads.

### What changed, and what did not

The prompt, the tool and the result are the same. What changed is where the AI call lives. In the first version it is an **interface you declare**. In the second it is a **client you call**.

That is what I mean by programming model.

## Where each one earns its place

### LangChain4j

In my experience, AI services and tools feel natural. An interface with a system message, a user message and a list of tools is close to how I already think about a service. It feels Java-idiomatic to me, closer to plain Java and CDI.

Outside a framework integration, configuration is more manual, but simple. You build the model, the memory and the tools, and pass them to `AiServices.builder(...)`. Nothing is wired that you did not wire, and I like that control.

In Quarkus, the extension takes over most of that wiring. If the project is already Quarkus, choosing LangChain4j is a no-brainer for me.

It is not limited to Quarkus. There is a [Spring Boot integration](https://docs.langchain4j.dev/tutorials/spring-boot-integration) with its own `@AiService` annotation, so "we use Spring" does not rule LangChain4j out.

### Spring AI

The biggest strength is familiarity. A Spring team already knows `@Component`, constructor injection, starters and properties, so only the AI part of a pull request is new.

[Advisors](https://docs.spring.io/spring-ai/reference/advisors/index.html) are a good example. An advisor is code that runs around the model call, much like a servlet filter, to add memory, retrieval, guardrails or logging.

LangChain4j covers similar needs, through [chat memory](https://docs.langchain4j.dev/tutorials/chat-memory), [retrieval augmentors](https://docs.langchain4j.dev/tutorials/rag), [guardrails](https://docs.langchain4j.dev/tutorials/guardrails) and [listeners](https://docs.langchain4j.dev/tutorials/observability). The difference is packaging. There, they are separate components you attach to the AI service or the model. Spring AI puts them in one ordered advisor chain around the `ChatClient` call.

Autoconfiguration also saves setup work, and the rest of the Spring ecosystem is there when you need it.

### Which one, then?

- **You use Spring daily and like its annotations:** Spring AI is the natural choice.
- **You prefer to configure most things yourself, even inside Spring:** LangChain4j may fit better.
- **You mostly use Quarkus:** LangChain4j is the natural path.

I am not claiming that Quarkus with LangChain4j is generally better than Spring Boot with Spring AI. It depends on your experience, your daily stack, what your team can maintain, and where the project's boundaries are.

## MCP is a different question

The [Model Context Protocol](https://modelcontextprotocol.io/docs/learn/architecture) standardises how AI applications reach tools and context that live in other programs. An MCP server offers tools, and an MCP client connects to a server and uses them. Like HTTP, it is a protocol and says nothing about how you build your agent.

The resume analyser above is already an agent, and there is no MCP in it. Its tools are Java methods in the same process.

What matters is which side of your application's boundary the tools and the callers are on:

```text
1. Internal: no MCP
   [ your app: agent -> Java tools -> database ]

2. MCP client: your agent reaches out
   [ your app: agent -> MCP client ] ---> [ MCP server: email, Drive ]

3. MCP server: other agents reach in
   [ Claude, IDE, other agent ] ---> [ MCP server: your app -> analyser ]
```

### Version 1: internal

The CV text is already in your application. The agent analyses it and calls local tools. Adding MCP here means your application talks to itself through a protocol.

That has a price:

- client and server configuration
- authentication
- tool schemas designed for callers you do not control
- a transport, and protocol versions that must match on both sides
- observability across two processes
- a new security boundary to defend

For an internal boundary, I consider that unnecessary overhead. A method call is simpler.

It is like adding Redis to a small CRUD app. Nothing is slow, nobody asked for a cache, and now you have one more thing to run and invalidate. Redis and MCP do completely different jobs. What they have in common here is showing up too early.

### Version 2: your app as an MCP client

Now the applications arrive by email, or sit in a Drive folder. Someone downloads every CV by hand before the analyser can see it.

Here an MCP client makes sense. The agent uses tools offered by an email or Drive MCP server to find and read the applications, and nobody downloads anything.

Back to the CRUD app. It has grown, requests are slowing down, and the same data is read from the database again and again. Now a cache solves a problem you can measure, so you introduce Redis. You don't add Kafka on the same day, because nothing is asking for it yet.

The analyser is at the same point. It needs data that lives in another system, so the MCP client has a job to do. Nobody outside is calling your analyser yet, so the server can wait.

This is where the programming models show again. In **Spring AI**, you add a [client starter](https://docs.spring.io/spring-ai/reference/mcp/client/index.html) and declare the connection in properties:

```properties
spring.ai.mcp.client.streamable-http.connections.drive.url=https://drive-mcp.example.com
```

Autoconfiguration then provides a tool callback provider, which you [pass to the `ChatClient`](https://docs.spring.io/spring-ai/reference/tools/mcp.html) next to your local tools:

```java
ApplicationReviewer(ChatClient.Builder builder, JobTools jobTools,
                    SyncMcpToolCallbackProvider mcpTools) {
    this.chatClient = builder
        .defaultTools(jobTools, mcpTools)
        .build();
}
```

In **plain LangChain4j**, you build [each piece](https://docs.langchain4j.dev/tutorials/mcp) explicitly:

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

You then hand `driveTools` to the AI service builder with `.toolProvider(driveTools)`. The server address and tool names are placeholders.

It is more code, and every decision is visible, including which remote tools the agent may use. Spring AI can filter too, through an `McpToolFilter` bean.

**Quarkus** sits closer to the Spring experience: you configure the client in properties and [opt in per method](https://docs.quarkiverse.io/quarkus-langchain4j/dev/mcp.html) with `@McpToolBox("drive")`.

One warning for all three: a CV is untrusted text, and it may hide instructions for the model. This is called prompt injection, and it matters more once your agent can reach a mailbox or a Drive folder. Expose only the tools it needs.

### Version 3: your app as an MCP server

Now reverse the arrow. A recruiter works in Claude, or a colleague's agent needs your analysis. They want to call your resume analyser as a tool.

The CRUD app has moved on too. The cache helped with the slow requests, but now there is a different problem: when a record changes, other services need to know about it. Redis was added to make reads faster, so you bring in Kafka to publish those changes.

Your analyser now has other systems depending on it as well, and that is what the MCP server is for. The way they talk is different: Kafka sends out events, while an MCP client calls your tool and waits for the answer. What matters here is that each piece came in when there was a need for it.

You expose it through an MCP server. With [Quarkus MCP Server](https://docs.quarkiverse.io/quarkus-mcp-server/dev/index.html), that is declarative:

```java
public class ResumeMcpTools {
    @Inject ResumeAnalyser analyser;

    @Tool(description = "Analyse a CV against a job opening")
    ResumeAnalysis analyseResume(
            @ToolArg(description = "Job opening id") String jobId,
            @ToolArg(description = "CV as plain text") String cvText) {
        return analyser.analyse(jobId, cvText);
    }
}
```

Spring AI has an equivalent, with [`@McpTool` and `@McpToolParam`](https://docs.spring.io/spring-ai/reference/mcp/annotations/server.html) on a Spring component.

Watch the imports. This `@Tool` comes from `io.quarkiverse.mcp.server`. The one in the LangChain4j snippet comes from `dev.langchain4j.agent.tool`, and Spring AI has its own. They share a name, but the first publishes a method to other systems, while the other two offer it to your own agent.

Plan the security too. This endpoint handles personal data, so it needs authentication from the start. The Spring AI documentation [warns](https://docs.spring.io/spring-ai/reference/mcp/server/index.html) that its HTTP server transports are unauthenticated by default.

### Two quick boundary checks

- **A job search that posts results to WhatsApp or Discord.** The channel is external, so MCP is an option. If you only ever send one kind of message, a plain API call may be enough.
- **A personal finance analyser over your own database.** Everything is internal. No MCP, until another agent needs to ask it questions.

MCP is worth the overhead when tools or context live outside your application, or when another system must call yours.

## Decision checklist

Answer these in order. Stop when you have enough for the diagram.

| Step | Question | If yes |
| --- | --- | --- |
| 1. Framework | Is the project already Quarkus? | LangChain4j, through the Quarkus extension |
| | Is it Spring, with a team comfortable in Spring conventions? | Spring AI |
| | Is it Spring, but you want to wire most of it yourself? | Consider LangChain4j |
| 2. Agent model | Do you prefer to declare the AI call as an interface? | Points to LangChain4j AI services |
| | Do you prefer a fluent client with advisors around it? | Points to Spring AI `ChatClient` |
| | Is one agent with a few tools enough? | Start there, before composing several |
| 3. MCP | Are all the tools and callers inside your application? | No MCP |
| | Do tools or context live in another system? | Consider an MCP client |
| | Must an external agent call your system? | Consider an MCP server, with authentication |

If steps 1 and 2 disagree, I would follow step 1. A new API style is easier to learn than a whole stack.

If you need one sentence for the daily:

> We will use the framework our team already knows, start with one agent and local tools, and add MCP only where we cross a system boundary.

## Back to the whiteboard

The question mark next to MCP can now be answered. Draw one box for your application, with the agent and its local tools inside. Then ask what is outside that box, and who needs to call whom. If an arrow crosses the line, MCP might belong there. If none does, leave it out for now.

Spring AI vs LangChain4j is then a smaller discussion, and your current stack will probably settle it. When this topic gets confusing, the cause is usually the boundaries, not the name of the library.
