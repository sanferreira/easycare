export type PatchNoteKind = "feature" | "fix" | "maintenance";

export type PatchNoteItem = {
  kind: PatchNoteKind;
  text: string;
};

export type PatchNoteRelease = {
  id: string;
  date: string;
  title: string;
  summary: string;
  items: PatchNoteItem[];
};

export const PATCH_NOTE_KIND_LABEL: Record<PatchNoteKind, string> = {
  feature: "Função nova",
  fix: "Correção",
  maintenance: "Manutenção",
};

export const PATCH_NOTES: PatchNoteRelease[] = [
  {
    id: "2026-12-22-sistema",
    date: "2026-12-22",
    title: "Sistema atualizado",
    summary:
      "O EasyCare ganhou telas novas, menu organizado e um lugar para consultar o que mudou.",
    items: [
      {
        kind: "feature",
        text: "O menu agora separa Operacional, Clínico, Financeiro, Comercial e Administração.",
      },
      {
        kind: "feature",
        text: "Dashboard, Farmácia, Financeiro, Escalas, Ponto e Prontuário foram renovados para achar a rotina mais rápido.",
      },
      {
        kind: "feature",
        text: "Ambiente passou a organizar permissões, cargos e jornadas em abas.",
      },
      {
        kind: "feature",
        text: "Planos de serviço, Agenda e Seleção entram no menu quando o perfil tem permissão.",
      },
      {
        kind: "feature",
        text: "No paciente, abra o cadastro e use a aba Documentos para anexar exames, contratos e arquivos.",
      },
      {
        kind: "feature",
        text: "No colaborador, salve a ficha, abra o cadastro e use Documentos / contrato para anexar o contrato e os demais arquivos.",
      },
      {
        kind: "feature",
        text: "O modo escuro fica no botão de tema, dentro do sistema.",
      },
      {
        kind: "fix",
        text: "No modo escuro, as filas comerciais e os status, como pagamento pendente, ficaram legíveis.",
      },
    ],
  },
  {
    id: "2026-12-21-modo-escuro",
    date: "2026-12-21",
    title: "Modo escuro",
    summary: "O sistema autenticado passou a ter tema escuro, com a escolha salva para o próximo acesso.",
    items: [
      {
        kind: "feature",
        text: "Dá para alternar entre tema claro e escuro sem mudar o layout das telas.",
      },
      {
        kind: "fix",
        text: "Os avisos de ação e os selos de status foram ajustados para continuar legíveis no fundo escuro.",
      },
    ],
  },
];

export function latestPatchNote(): PatchNoteRelease {
  return PATCH_NOTES[0]!;
}

export function patchNoteSeenKey(releaseId: string): string {
  return `easycare.patchnotes.seen.${releaseId}`;
}

export function formatPatchNoteDate(date: string): string {
  const parsed = new Date(`${date}T12:00:00`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString("pt-BR");
}

export function isPatchNoteQuestion(text: string): boolean {
  const normalized = text
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
  return /(o que mudou|o que ha de novo|quais as novidades|novidades do sistema|patch notes?|atualizacoes do sistema|o que atualizou)/.test(
    normalized,
  );
}

export function caduPatchNoteReply(loggedIn: boolean): string {
  const latest = latestPatchNote();
  const lines = latest.items.map(
    (item) => `• ${PATCH_NOTE_KIND_LABEL[item.kind]}: ${item.text}`,
  );
  const where = loggedIn
    ? "O histórico completo fica em Novidades, no menu."
    : "Depois de entrar no sistema, o histórico completo fica em Novidades.";
  return [
    `Oi! Sou o Cadu. A atualização de ${formatPatchNoteDate(latest.date)} trouxe isto:`,
    latest.summary,
    ...lines,
    where,
  ].join("\n");
}
