import { Link, useLocation } from "react-router-dom";

type LegalContent = {
  title: string;
  updatedAt: string;
  intro: string;
  sections: Array<{
    heading: string;
    body: string[];
  }>;
};

const documents: Record<string, LegalContent> = {
  "/politica-de-privacidade": {
    title: "Política de Privacidade",
    updatedAt: "17 de junho de 2026",
    intro:
      "Esta Política de Privacidade explica como o Espaço Lamoniê coleta, utiliza e protege dados pessoais em seus canais digitais, incluindo site, WhatsApp, formulários, agendamentos de visitas e atendimento automatizado.",
    sections: [
      {
        heading: "Dados coletados",
        body: [
          "Podemos coletar nome, telefone, e-mail, data de interesse do evento, tipo de evento, quantidade estimada de convidados, mensagens enviadas pelos canais de atendimento e informações necessárias para agendamento de visitas, orçamentos e contratos.",
          "Também podemos registrar a origem do contato, como Instagram, WhatsApp, anúncios ou campanhas, para organizar o atendimento e medir resultados de divulgação.",
        ],
      },
      {
        heading: "Uso das informações",
        body: [
          "Utilizamos os dados para responder solicitações, enviar informações sobre o espaço, consultar disponibilidade, agendar visitas, gerar links de confirmação, preparar propostas, contratos e prestar suporte ao cliente.",
          "As informações também podem ser usadas para melhorar nosso atendimento, organizar histórico de conversas e cumprir obrigações legais ou contratuais.",
        ],
      },
      {
        heading: "Compartilhamento",
        body: [
          "Os dados podem ser processados por ferramentas contratadas para atendimento, automação, calendário, CRM, hospedagem e envio de mensagens, sempre com finalidade relacionada aos serviços do Espaço Lamoniê.",
          "Não vendemos dados pessoais. Compartilhamentos adicionais podem ocorrer quando exigidos por lei, ordem de autoridade competente ou para proteção de direitos.",
        ],
      },
      {
        heading: "Segurança e retenção",
        body: [
          "Adotamos medidas técnicas e administrativas razoáveis para proteger os dados contra acessos indevidos, perda, alteração ou uso não autorizado.",
          "Os dados são mantidos pelo tempo necessário para atendimento, relacionamento comercial, obrigações legais e defesa de direitos.",
        ],
      },
      {
        heading: "Direitos do titular",
        body: [
          "Você pode solicitar confirmação de tratamento, acesso, correção, atualização, exclusão, portabilidade ou informações sobre o uso dos seus dados, conforme a Lei Geral de Proteção de Dados.",
          "Para exercer seus direitos, entre em contato pelo WhatsApp do Espaço Lamoniê: +55 31 99711-1502.",
        ],
      },
    ],
  },
  "/termos-de-uso": {
    title: "Termos de Uso",
    updatedAt: "17 de junho de 2026",
    intro:
      "Estes Termos de Uso regulam o acesso aos canais digitais do Espaço Lamoniê, incluindo site, páginas públicas, confirmação de visitas, formulários, WhatsApp e atendimento automatizado.",
    sections: [
      {
        heading: "Uso dos canais",
        body: [
          "Ao utilizar nossos canais, você concorda em fornecer informações verdadeiras e atualizadas para que possamos realizar o atendimento, consultar disponibilidade, enviar propostas e registrar visitas.",
          "O atendimento virtual pode auxiliar com informações, disponibilidade e agendamentos. Quando necessário, nossa equipe poderá assumir o atendimento humano.",
        ],
      },
      {
        heading: "Agendamentos e informações",
        body: [
          "Datas, horários, valores, disponibilidade e condições comerciais podem mudar até a confirmação oficial pela equipe do Espaço Lamoniê.",
          "Links de confirmação ou reagendamento devem ser utilizados somente pelo cliente interessado ou pessoas autorizadas por ele.",
        ],
      },
      {
        heading: "Responsabilidades",
        body: [
          "O usuário deve evitar uso indevido dos canais, envio de informações falsas, tentativa de acesso não autorizado ou qualquer conduta que prejudique o funcionamento dos serviços.",
          "O Espaço Lamoniê pode suspender atendimentos, registros ou acessos quando identificar uso indevido, fraude, abuso ou risco à segurança.",
        ],
      },
      {
        heading: "Propriedade intelectual",
        body: [
          "Textos, imagens, marcas, materiais e conteúdos disponibilizados nos canais do Espaço Lamoniê pertencem ao próprio Espaço Lamoniê ou a seus respectivos titulares.",
          "A reprodução ou uso comercial sem autorização prévia não é permitido.",
        ],
      },
      {
        heading: "Contato",
        body: [
          "Para dúvidas sobre estes termos ou sobre atendimento, fale com o Espaço Lamoniê pelo WhatsApp: +55 31 99711-1502.",
        ],
      },
    ],
  },
  "/exclusao-de-dados": {
    title: "Exclusão de Dados",
    updatedAt: "17 de junho de 2026",
    intro:
      "Esta página explica como solicitar a exclusão, correção ou consulta de dados pessoais tratados pelo Espaço Lamoniê em seus canais digitais.",
    sections: [
      {
        heading: "Como solicitar",
        body: [
          "Envie uma mensagem para o WhatsApp do Espaço Lamoniê pelo número +55 31 99711-1502 informando que deseja solicitar exclusão, correção ou acesso aos seus dados pessoais.",
          "Para sua segurança, poderemos pedir informações adicionais para confirmar sua identidade antes de executar a solicitação.",
        ],
      },
      {
        heading: "Prazo de atendimento",
        body: [
          "As solicitações serão avaliadas e respondidas em prazo razoável, conforme a Lei Geral de Proteção de Dados e a complexidade do pedido.",
          "Quando houver obrigação legal, contratual ou necessidade de defesa de direitos, alguns dados poderão ser mantidos pelo período necessário.",
        ],
      },
      {
        heading: "O que pode ser excluído",
        body: [
          "Podem ser excluídos ou anonimizados dados de atendimento, histórico comercial, preferências, dados de contato e registros relacionados, quando não houver necessidade legítima de retenção.",
          "Também é possível solicitar correção de dados incompletos, inexatos ou desatualizados.",
        ],
      },
      {
        heading: "Canal oficial",
        body: [
          "O canal oficial para pedidos de privacidade e exclusão de dados é o WhatsApp do Espaço Lamoniê: +55 31 99711-1502.",
        ],
      },
    ],
  },
};

export default function LegalPage() {
  const { pathname } = useLocation();
  const content = documents[pathname] ?? documents["/politica-de-privacidade"];

  return (
    <main className="min-h-screen bg-[#FAF8F4] px-5 py-10 text-[#1F2937]">
      <article className="mx-auto max-w-3xl">
        <Link to="/galeria" className="text-sm font-medium text-[#1F4D3A] hover:underline">
          Espaço Lamoniê
        </Link>
        <header className="mt-8 border-b border-[#E5E0D7] pb-6">
          <h1 className="text-3xl font-semibold text-[#14251E] sm:text-4xl">{content.title}</h1>
          <p className="mt-3 text-sm text-[#6B7280]">Atualizado em {content.updatedAt}</p>
          <p className="mt-6 text-base leading-7 text-[#374151]">{content.intro}</p>
        </header>

        <div className="mt-8 space-y-8">
          {content.sections.map((section) => (
            <section key={section.heading}>
              <h2 className="text-xl font-semibold text-[#14251E]">{section.heading}</h2>
              <div className="mt-3 space-y-3 text-base leading-7 text-[#374151]">
                {section.body.map((paragraph) => (
                  <p key={paragraph}>{paragraph}</p>
                ))}
              </div>
            </section>
          ))}
        </div>
      </article>
    </main>
  );
}
