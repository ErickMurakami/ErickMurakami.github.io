// Source: professional-experience sections of the owner-supplied PT/EN PDFs in public/resume.
// Genesys Payment, the freelance project both resumes list under Projects, is the app; Genesys Fibra is the company.
// It is built in Kotlin, not Java.
// Location and work arrangement are null where they are not specified; null values are never rendered.
interface Experience {
  company: string;
  location: { en: string; pt: string } | null;
  role: { en: string; pt: string };
  period: { en: string; pt: string };
  workArrangement: string | null;
  responsibilities: { en: string[]; pt: string[] };
  technologies: string[];
}
export const experience: Experience[] = [
  {
    company: "Genesys Software",
    location: {
      en: "São José do Rio Preto, SP, Brazil",
      pt: "São José do Rio Preto, SP, Brasil",
    },
    role: { en: "Java Backend Developer", pt: "Desenvolvedor Backend Java" },
    period: { en: "June 2025 — Present", pt: "Junho de 2025 — Atual" },
    workArrangement: null,
    responsibilities: {
      en: [
        "Develop and maintain backend integrations for an enterprise platform, working on REST API contracts with frontend engineers.",
        "Optimised JSON serialisation for payloads containing Base64-encoded images, reducing their size by about 90% (2 GB to 200 MB) without data loss.",
        "Implement multi-tenant authorisation and granular access control across organisations.",
        "Led the migration from a single-schema to a schema-per-tenant database, improving tenant isolation and scalability.",
        "Use Spring Application Events to advance sales orders when production orders are completed.",
      ],
      pt: [
        "Desenvolvimento e manutenção de integrações backend para uma plataforma corporativa e definição de contratos de APIs REST com o frontend.",
        "Otimização da serialização de payloads JSON com imagens em Base64, reduzindo seu tamanho em cerca de 90% (de 2 GB para 200 MB) sem perda de dados.",
        "Implementação de autorização multi-tenant e controle de acesso granular entre organizações.",
        "Liderança na migração do banco de dados de um schema único para schema por tenant, melhorando o isolamento entre clientes e a escalabilidade.",
        "Uso de eventos do Spring para avançar pedidos de venda após a conclusão das ordens de produção.",
      ],
    },
    technologies: [
      "Java",
      "Spring Boot",
      "REST APIs",
      "Spring Application Events",
    ],
  },
  {
    company: "Genesys Fibra",
    location: null,
    role: {
      en: "Software Engineer",
      pt: "Engenheiro de Software",
    },
    period: { en: "January 2026 — Present", pt: "Janeiro de 2026 — Atual" },
    workArrangement: "Freelance",
    responsibilities: {
      en: [
        "Led the end-to-end migration of Genesys Payment, a production payment application, from .NET MAUI to Kotlin Multiplatform, redesigning its architecture.",
        "Integrated the Getnet SDK and built the card and Pix payment flows, covering transaction lifecycles, gateway communication, error states and recovery scenarios.",
        "Technical owner and primary maintainer of the application in production, from issue resolution to long-term evolution.",
      ],
      pt: [
        "Liderança na migração de ponta a ponta do Genesys Payment, um aplicativo de pagamentos em produção, de .NET MAUI para Kotlin Multiplatform, com reformulação da arquitetura.",
        "Integração do SDK da Getnet e implementação dos fluxos de pagamento com cartão e Pix: ciclo de vida das transações, comunicação com o gateway, estados de erro e cenários de recuperação.",
        "Responsável técnico e principal mantenedor do aplicativo em produção, da resolução de problemas à evolução de longo prazo.",
      ],
    },
    technologies: ["Kotlin Multiplatform", "Getnet SDK"],
  },
  {
    company: "Brasil Rural",
    location: {
      en: "São José do Rio Preto, SP, Brazil",
      pt: "São José do Rio Preto, SP, Brasil",
    },
    role: { en: "IT Intern", pt: "Estagiário de TI" },
    period: {
      en: "March 2024 — April 2025",
      pt: "Março de 2024 — Abril de 2025",
    },
    workArrangement: null,
    responsibilities: {
      en: [
        "Acted as the main IT point of contact, translating requirements from company directors into software, integrations and automation.",
        "Led the migration of 20+ legacy PHP API integrations to automated n8n workflows, completed in three weeks.",
        "Proposed and initiated the modernisation of a legacy desktop monolith into a Java and Angular web platform, covering requirements, architecture and the initial implementation.",
      ],
      pt: [
        "Atuação como principal ponto de contato de TI, traduzindo requisitos da diretoria em software, integrações e automações.",
        "Liderança na migração de mais de 20 integrações legadas de APIs em PHP para fluxos automatizados no n8n, concluída em três semanas.",
        "Propus e iniciei a modernização de um monolito desktop legado para uma plataforma web em Java e Angular, cobrindo requisitos, arquitetura e a implementação inicial.",
      ],
    },
    technologies: ["Java", "Angular", "PHP", "n8n"],
  },
];
