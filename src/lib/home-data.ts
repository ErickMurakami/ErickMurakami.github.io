// Shared, verified homepage content for the design variants (/1/, /2/, /3/).
// Every value comes from existing collections or data files; nothing is invented.
import { getCollection } from "astro:content";
import { getPublishedPosts } from "./blog";
import { experience } from "../data/experience";
import { problemStatement } from "./case-study";
import { readingTime } from "./reading-time.mjs";

export type Locale = "en" | "pt";

export async function homeData(locale: Locale) {
  const pt = locale === "pt";
  const home = pt ? "/pt/" : "/";
  const projects = (await getCollection(pt ? "projectsPt" : "projects"))
    .sort((a, b) => a.data.order - b.data.order)
    .map((project) => ({
      id: project.id,
      ...project.data,
      href: `${home}projects/${project.id}/`,
      source: `https://github.com/ErickMurakami/${project.data.repo}`,
      problem: problemStatement(project.body),
      minutes: readingTime(project.body).minutes,
    }));
  const posts = (await getPublishedPosts(locale)).map((post) => ({
    id: post.id,
    ...post.data,
    href: `${home}blog/${post.id}/`,
    minutes: readingTime(post.body).minutes,
  }));
  const focus = pt
    ? [
        { title: "Backend empresarial", label: "Experiência profissional", text: "Java e Spring Boot em aplicações com APIs REST, multitenancy, bancos relacionais e integrações com serviços externos." },
        { title: "Arquitetura backend", label: "Decisões de engenharia", text: "Clean Architecture, Domain-Driven Design e os compromissos de cada abordagem. Estruturas que acompanhem a evolução do software sem complexidade desnecessária." },
        { title: "Engenharia de IA", label: "Projetos pessoais e acadêmicos", text: "Exploração de integração com LLMs, agentes e MCP com Spring AI, LangChain4j, Quarkus e Python." },
        { title: "Além da JVM", label: "Escolha de ferramentas", text: "Exploração de Python e tecnologias fora do Java quando elas se ajustam melhor ao problema. A escolha parte dos requisitos e das limitações de cada solução." },
      ]
    : [
        { title: "Enterprise Backend", label: "Professional experience", text: "Java and Spring Boot applications with REST APIs, multi-tenant systems, relational databases and external service integrations." },
        { title: "Backend Architecture", label: "Engineering decisions", text: "Clean Architecture, Domain-Driven Design and the trade-offs behind each approach. Structures that let software evolve without unnecessary complexity." },
        { title: "AI Engineering", label: "Personal and academic projects", text: "Exploring LLM integration, agents and MCP with Spring AI, LangChain4j, Quarkus and Python." },
        { title: "Beyond the JVM", label: "Tool selection", text: "Exploring Python and technologies outside Java when they fit the problem better. Requirements and the limitations of each solution guide that choice." },
      ];
  return {
    pt,
    home,
    name: "Erick Murakami",
    role: pt ? "Engenheiro de Software Back-end" : "Backend Software Engineer",
    intro: pt
      ? "Desenvolvo sistemas backend em Java com foco em confiabilidade, arquitetura, desempenho e manutenção."
      : "Building reliable Java backend systems with a focus on architecture, performance, and maintainability.",
    summary: pt
      ? "Desenvolvo sistemas backend em Java e Spring Boot, com foco em APIs REST, multitenancy e integrações. Em projetos pessoais e acadêmicos, exploro Quarkus e IA. Meu interesse está em conectar requisitos de negócio a decisões de arquitetura que mantenham o software confiável e fácil de evoluir."
      : "I build Java and Spring Boot backend systems, working on REST APIs, multitenancy and integrations. Personal and academic projects let me explore Quarkus and AI. I focus on connecting business requirements with architecture decisions that keep software reliable and easy to evolve.",
    projectsLede: pt
      ? "O que fiz em cada projeto, como funciona e o que ainda pode melhorar."
      : "What each project does, how it works, and what I’d change.",
    languages: pt ? "Inglês C2 · Português nativo" : "English C2 · Native Portuguese",
    current: experience[0],
    experience,
    stack: ["Java", "Quarkus", "Spring Boot", "PostgreSQL", "Docker", "LangChain4j"],
    focus,
    projects,
    posts,
    links: {
      github: "https://github.com/ErickMurakami",
      linkedin: "https://www.linkedin.com/in/erick-murakami",
      cv: pt ? "/resume/erick-murakami-curriculo-pt.pdf" : "/resume/erick-murakami-resume-en.pdf",
      cvEn: "/resume/erick-murakami-resume-en.pdf",
      cvPt: "/resume/erick-murakami-curriculo-pt.pdf",
    },
  };
}
