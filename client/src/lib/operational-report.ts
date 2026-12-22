import ExcelJS from "exceljs";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { printHtmlDocument } from "@/lib/print";

/** Logo claro (branco/gradiente) para fundos escuros — sidebar, PDF, Excel */
const BRAND_LOGO_ON_DARK = "/brand/logo-easycare-header.png";
/** Logo colorido para fundos claros */
const BRAND_LOGO_ON_LIGHT = "/brand/logo-easycare-light-header.png";

async function fetchBrandLogoBytes(path: string): Promise<Uint8Array | null> {
  try {
    const response = await fetch(path);
    if (!response.ok) return null;
    return new Uint8Array(await response.arrayBuffer());
  } catch {
    return null;
  }
}

function bytesToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x8000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function bytesToDataUrl(bytes: Uint8Array, mime = "image/png"): string {
  return `data:${mime};base64,${bytesToBase64(bytes)}`;
}

export type OperationalReportData = {
  organizationName: string;
  generatedBy: string;
  generatedAt: Date;
  summary: {
    totalResidents: number;
    capacity: number;
    occupancyRate: number;
    activeStaff: number;
    activeMedications: number;
    overdueMedicationDoses: number;
    timeClockPending: number;
    activeShifts: number;
    shiftsThisMonth: number;
    openOccurrences: number;
    feesPaidCount: number;
    feesPaidAmount: number;
    feesPendingCount: number;
    feesPendingAmount: number;
    feesOverdueCount: number;
    feesOverdueAmount: number;
  };
  residents: Array<{
    name: string;
    roomNumber?: string | null;
    admissionDate?: string | null;
    allergies?: string | null;
    contactName?: string | null;
  }>;
  fees: Array<{
    residentName?: string | null;
    referenceMonth?: string | null;
    amount: number;
    status: string;
    paidAt?: string | Date | null;
  }>;
  medications: Array<{
    residentName?: string | null;
    name: string;
    dosage?: string | null;
    frequency?: string | null;
  }>;
  occurrences: Array<{
    residentName?: string | null;
    type?: string | null;
    description?: string | null;
    severity?: string | null;
    createdAt?: string | Date | null;
  }>;
  shifts: Array<{
    staffName?: string | null;
    residentName?: string | null;
    startTime?: string | Date | null;
    endTime?: string | Date | null;
    type?: string | null;
  }>;
  staff: Array<{
    name: string;
    roleLabel: string;
  }>;
};

function escapeHtml(value: unknown): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function formatBRL(value: number): string {
  return value.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

function formatReferenceMonth(value?: string | null): string {
  if (!value) return "—";
  const match = /^(\d{4})-(\d{2})$/.exec(value);
  if (!match) return value;
  return `${match[2]}/${match[1]}`;
}

function blank(value: unknown): string {
  const text = String(value ?? "").trim();
  return text || "—";
}

function feeStatusMeta(status: string): { label: string; bg: string; color: string } {
  if (status === "paid") return { label: "Pago", bg: "#DCFCE7", color: "#15803D" };
  if (status === "pending") return { label: "Pendente", bg: "#FEF3C7", color: "#B45309" };
  if (status === "overdue") return { label: "Vencido", bg: "#FEE2E2", color: "#B91C1C" };
  return { label: blank(status), bg: "#F1F5F9", color: "#475569" };
}

function severityMeta(severity?: string | null): { label: string; bg: string; color: string } {
  if (severity === "low") return { label: "Baixa", bg: "#DCFCE7", color: "#15803D" };
  if (severity === "medium") return { label: "Média", bg: "#FEF3C7", color: "#B45309" };
  if (severity === "high" || severity === "critical") {
    return { label: severity === "critical" ? "Crítica" : "Alta", bg: "#FEE2E2", color: "#B91C1C" };
  }
  return { label: blank(severity), bg: "#F1F5F9", color: "#475569" };
}

function pill(label: string, bg: string, color: string): string {
  return `<span class="pill" style="background:${bg};color:${color}">${escapeHtml(label)}</span>`;
}

function emptyRow(cols: number, text: string): string {
  return `<tr><td colspan="${cols}" class="empty">${escapeHtml(text)}</td></tr>`;
}

function kpiCard(label: string, value: string, detail: string, accent: string): string {
  return `
    <div class="kpi" style="--accent:${accent}">
      <p class="kpi-label">${escapeHtml(label)}</p>
      <p class="kpi-value">${escapeHtml(value)}</p>
      <p class="kpi-detail">${escapeHtml(detail)}</p>
    </div>
  `;
}

export function buildOperationalReportHtml(
  data: OperationalReportData,
  logoDataUrl?: string | null,
): string {
  const generatedAt = format(data.generatedAt, "dd/MM/yyyy 'às' HH:mm", { locale: ptBR });
  const dateLine = format(data.generatedAt, "EEEE, d 'de' MMMM 'de' yyyy", { locale: ptBR });
  const s = data.summary;
  const brandMarkup = logoDataUrl
    ? `<img class="brand-logo" src="${logoDataUrl}" alt="EasyCare" />`
    : `<div class="brand"><span class="brand-dot"></span> EasyCare · Relatório operacional</div>`;

  const residentsRows =
    data.residents.length === 0
      ? emptyRow(5, "Nenhum paciente ativo")
      : data.residents
          .map(
            (r) => `
        <tr>
          <td><strong>${escapeHtml(r.name)}</strong></td>
          <td>${escapeHtml(blank(r.roomNumber))}</td>
          <td>${escapeHtml(
            r.admissionDate ? format(new Date(`${r.admissionDate}T00:00:00`), "dd/MM/yyyy") : "—",
          )}</td>
          <td>${escapeHtml(blank(r.allergies))}</td>
          <td>${escapeHtml(blank(r.contactName))}</td>
        </tr>`,
          )
          .join("");

  const feesRows =
    data.fees.length === 0
      ? emptyRow(5, "Nenhuma mensalidade cadastrada")
      : data.fees
          .map((f) => {
            const status = feeStatusMeta(f.status);
            return `
        <tr>
          <td>${escapeHtml(blank(f.residentName))}</td>
          <td>${escapeHtml(formatReferenceMonth(f.referenceMonth))}</td>
          <td class="num">R$ ${escapeHtml(formatBRL(f.amount))}</td>
          <td>${pill(status.label, status.bg, status.color)}</td>
          <td>${escapeHtml(f.paidAt ? format(new Date(f.paidAt), "dd/MM/yyyy") : "—")}</td>
        </tr>`;
          })
          .join("");

  const medsRows =
    data.medications.length === 0
      ? emptyRow(5, "Nenhuma medicação ativa")
      : data.medications
          .map(
            (m) => `
        <tr>
          <td>${escapeHtml(blank(m.residentName))}</td>
          <td><strong>${escapeHtml(m.name)}</strong></td>
          <td>${escapeHtml(blank(m.dosage))}</td>
          <td>${escapeHtml(blank(m.frequency))}</td>
          <td>${pill("Ativo", "#DCFCE7", "#15803D")}</td>
        </tr>`,
          )
          .join("");

  const occRows =
    data.occurrences.length === 0
      ? emptyRow(5, "Nenhuma ocorrência aberta")
      : data.occurrences
          .map((o) => {
            const sev = severityMeta(o.severity);
            return `
        <tr>
          <td>${escapeHtml(blank(o.residentName))}</td>
          <td><strong>${escapeHtml(blank(o.type))}</strong></td>
          <td>${escapeHtml(blank(o.description))}</td>
          <td>${pill(sev.label, sev.bg, sev.color)}</td>
          <td>${escapeHtml(o.createdAt ? format(new Date(o.createdAt), "dd/MM/yyyy HH:mm") : "—")}</td>
        </tr>`;
          })
          .join("");

  const shiftRows =
    data.shifts.length === 0
      ? emptyRow(5, "Nenhum plantão ativo no momento")
      : data.shifts
          .map(
            (sh) => `
        <tr>
          <td><strong>${escapeHtml(blank(sh.staffName))}</strong></td>
          <td>${escapeHtml(blank(sh.residentName))}</td>
          <td>${escapeHtml(sh.startTime ? format(new Date(sh.startTime), "dd/MM/yyyy HH:mm") : "—")}</td>
          <td>${escapeHtml(sh.endTime ? format(new Date(sh.endTime), "dd/MM/yyyy HH:mm") : "—")}</td>
          <td>${escapeHtml(blank(sh.type))}</td>
        </tr>`,
          )
          .join("");

  const staffRows =
    data.staff.length === 0
      ? emptyRow(3, "Nenhum colaborador ativo")
      : data.staff
          .map(
            (member) => `
        <tr>
          <td><strong>${escapeHtml(member.name)}</strong></td>
          <td>${escapeHtml(member.roleLabel)}</td>
          <td>${pill("Ativo", "#E0F2FE", "#0369A1")}</td>
        </tr>`,
          )
          .join("");

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8" />
  <title>Relatório EasyCare — ${escapeHtml(data.organizationName)}</title>
  <style>
    @page { size: A4; margin: 14mm 12mm; }
    * { box-sizing: border-box; }
    body {
      margin: 0;
      color: #0F172A;
      font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif;
      font-size: 11px;
      line-height: 1.45;
      background: #fff;
    }
    .hero {
      position: relative;
      overflow: hidden;
      border-radius: 18px;
      padding: 22px 24px;
      color: #fff;
      background: linear-gradient(135deg, #0A0F2C 0%, #123A7A 55%, #1F6FEB 100%);
    }
    .hero::after {
      content: "";
      position: absolute;
      right: -40px;
      top: -50px;
      width: 180px;
      height: 180px;
      border-radius: 50%;
      background: rgba(34, 211, 238, 0.18);
    }
    .brand {
      display: inline-flex;
      align-items: center;
      gap: 8px;
      font-size: 10px;
      letter-spacing: 0.12em;
      text-transform: uppercase;
      opacity: 0.85;
    }
    .brand-dot {
      width: 8px;
      height: 8px;
      border-radius: 999px;
      background: #22D3EE;
      box-shadow: 0 0 0 4px rgba(34,211,238,0.2);
    }
    .brand-logo {
      display: block;
      height: 36px;
      width: auto;
      max-width: 180px;
      object-fit: contain;
    }
    .hero h1 {
      margin: 12px 0 6px;
      font-size: 24px;
      font-weight: 700;
      letter-spacing: -0.02em;
    }
    .hero p { margin: 0; opacity: 0.88; font-size: 12px; }
    .meta {
      margin-top: 14px;
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
    }
    .meta span {
      display: inline-flex;
      align-items: center;
      padding: 5px 10px;
      border-radius: 999px;
      background: rgba(255,255,255,0.12);
      border: 1px solid rgba(255,255,255,0.16);
      font-size: 10px;
    }
    .kpis {
      margin-top: 16px;
      display: grid;
      grid-template-columns: repeat(4, 1fr);
      gap: 10px;
    }
    .kpi {
      border: 1px solid #E2E8F0;
      border-radius: 14px;
      padding: 12px 12px 11px;
      background: linear-gradient(180deg, #FFFFFF 0%, #F8FAFC 100%);
      border-top: 3px solid var(--accent);
      break-inside: avoid;
    }
    .kpi-label {
      margin: 0;
      color: #64748B;
      font-size: 9px;
      font-weight: 700;
      letter-spacing: 0.08em;
      text-transform: uppercase;
    }
    .kpi-value {
      margin: 6px 0 2px;
      font-size: 20px;
      font-weight: 700;
      letter-spacing: -0.03em;
      color: #0F172A;
    }
    .kpi-detail { margin: 0; color: #64748B; font-size: 10px; }
    .section {
      margin-top: 18px;
      break-inside: avoid;
    }
    .section-head {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      margin-bottom: 8px;
      padding-bottom: 6px;
      border-bottom: 1px solid #E2E8F0;
    }
    .section-head h2 {
      margin: 0;
      font-size: 13px;
      font-weight: 700;
      color: #0F172A;
      letter-spacing: -0.01em;
    }
    .section-head .count {
      display: inline-flex;
      align-items: center;
      justify-content: center;
      min-width: 22px;
      height: 20px;
      padding: 0 7px;
      border-radius: 999px;
      background: #EFF6FF;
      color: #1F6FEB;
      font-size: 10px;
      font-weight: 700;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      table-layout: fixed;
    }
    thead th {
      text-align: left;
      font-size: 9px;
      letter-spacing: 0.08em;
      text-transform: uppercase;
      color: #64748B;
      background: #F8FAFC;
      border-bottom: 1px solid #E2E8F0;
      padding: 8px 8px;
    }
    tbody td {
      padding: 8px;
      border-bottom: 1px solid #F1F5F9;
      vertical-align: top;
      word-wrap: break-word;
      overflow-wrap: anywhere;
    }
    tbody tr:nth-child(even) td { background: #FCFDFE; }
    td.num { font-variant-numeric: tabular-nums; white-space: nowrap; }
    td.empty {
      text-align: center;
      color: #94A3B8;
      padding: 18px 8px;
      background: #F8FAFC !important;
    }
    .pill {
      display: inline-flex;
      align-items: center;
      padding: 2px 8px;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      white-space: nowrap;
    }
    .finance-summary {
      margin-top: 10px;
      display: grid;
      grid-template-columns: repeat(3, 1fr);
      gap: 8px;
    }
    .finance-card {
      border-radius: 12px;
      padding: 10px 12px;
      border: 1px solid #E2E8F0;
    }
    .finance-card strong {
      display: block;
      margin-top: 2px;
      font-size: 14px;
    }
    .finance-card.paid { background: #F0FDF4; border-color: #BBF7D0; color: #166534; }
    .finance-card.pending { background: #FFFBEB; border-color: #FDE68A; color: #92400E; }
    .finance-card.overdue { background: #FEF2F2; border-color: #FECACA; color: #991B1B; }
    .footer {
      margin-top: 22px;
      padding-top: 12px;
      border-top: 1px solid #E2E8F0;
      display: flex;
      justify-content: space-between;
      gap: 12px;
      color: #94A3B8;
      font-size: 10px;
    }
    .footer strong { color: #1F6FEB; }
    @media print {
      .hero { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
      .kpi, .pill, .finance-card, thead th, tbody tr:nth-child(even) td {
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
    }
  </style>
</head>
<body>
  <header class="hero">
    ${brandMarkup}
    <h1>${escapeHtml(data.organizationName || "Organização")}</h1>
    <p>${escapeHtml(dateLine)}</p>
    <div class="meta">
      <span>Gerado em ${escapeHtml(generatedAt)}</span>
      <span>Por ${escapeHtml(data.generatedBy || "usuário")}</span>
      <span>Ambiente seguro</span>
    </div>
  </header>

  <section class="kpis">
    ${kpiCard("Pacientes", String(s.totalResidents), `Ocupação ${s.occupancyRate}% · ${s.totalResidents}/${s.capacity}`, "#1F6FEB")}
    ${kpiCard("Equipe", String(s.activeStaff), "Colaboradores ativos", "#22D3EE")}
    ${kpiCard("Medicações", String(s.activeMedications), `${s.overdueMedicationDoses} dose(s) atrasada(s)`, "#22C55E")}
    ${kpiCard("Ponto", String(s.timeClockPending), "Pendências para revisar", s.timeClockPending > 0 ? "#EF4444" : "#64748B")}
    ${kpiCard("Plantões", String(s.activeShifts), `${s.shiftsThisMonth} no mês`, "#1F6FEB")}
    ${kpiCard("Ocorrências", String(s.openOccurrences), "Em aberto", s.openOccurrences > 0 ? "#F59E0B" : "#64748B")}
    ${kpiCard("A receber", `R$ ${formatBRL(s.feesPendingAmount + s.feesOverdueAmount)}`, `${s.feesPendingCount + s.feesOverdueCount} mensalidade(s)`, "#F59E0B")}
    ${kpiCard("Recebido", `R$ ${formatBRL(s.feesPaidAmount)}`, `${s.feesPaidCount} paga(s)`, "#22C55E")}
  </section>

  <section class="section">
    <div class="section-head">
      <h2>Pacientes ativos</h2>
      <span class="count">${data.residents.length}</span>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:28%">Nome</th>
          <th style="width:12%">Quarto</th>
          <th style="width:16%">Admissão</th>
          <th style="width:22%">Alergias</th>
          <th style="width:22%">Contato</th>
        </tr>
      </thead>
      <tbody>${residentsRows}</tbody>
    </table>
  </section>

  <section class="section">
    <div class="section-head">
      <h2>Mensalidades</h2>
      <span class="count">${data.fees.length}</span>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:28%">Paciente</th>
          <th style="width:14%">Competência</th>
          <th style="width:16%">Valor</th>
          <th style="width:16%">Status</th>
          <th style="width:16%">Pago em</th>
        </tr>
      </thead>
      <tbody>${feesRows}</tbody>
    </table>
    <div class="finance-summary">
      <div class="finance-card paid">
        <span>Total pago</span>
        <strong>R$ ${escapeHtml(formatBRL(s.feesPaidAmount))}</strong>
      </div>
      <div class="finance-card pending">
        <span>Total pendente</span>
        <strong>R$ ${escapeHtml(formatBRL(s.feesPendingAmount))}</strong>
      </div>
      <div class="finance-card overdue">
        <span>Total vencido</span>
        <strong>R$ ${escapeHtml(formatBRL(s.feesOverdueAmount))}</strong>
      </div>
    </div>
  </section>

  <section class="section">
    <div class="section-head">
      <h2>Medicações ativas</h2>
      <span class="count">${data.medications.length}</span>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:24%">Paciente</th>
          <th style="width:24%">Medicamento</th>
          <th style="width:16%">Dosagem</th>
          <th style="width:20%">Frequência</th>
          <th style="width:12%">Status</th>
        </tr>
      </thead>
      <tbody>${medsRows}</tbody>
    </table>
  </section>

  <section class="section">
    <div class="section-head">
      <h2>Ocorrências abertas</h2>
      <span class="count">${data.occurrences.length}</span>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:18%">Paciente</th>
          <th style="width:14%">Tipo</th>
          <th style="width:36%">Descrição</th>
          <th style="width:12%">Severidade</th>
          <th style="width:16%">Data</th>
        </tr>
      </thead>
      <tbody>${occRows}</tbody>
    </table>
  </section>

  <section class="section">
    <div class="section-head">
      <h2>Plantões em andamento</h2>
      <span class="count">${data.shifts.length}</span>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:22%">Colaborador</th>
          <th style="width:22%">Paciente</th>
          <th style="width:20%">Início</th>
          <th style="width:20%">Fim</th>
          <th style="width:16%">Tipo</th>
        </tr>
      </thead>
      <tbody>${shiftRows}</tbody>
    </table>
  </section>

  <section class="section">
    <div class="section-head">
      <h2>Equipe ativa</h2>
      <span class="count">${data.staff.length}</span>
    </div>
    <table>
      <thead>
        <tr>
          <th style="width:42%">Nome</th>
          <th style="width:38%">Cargo</th>
          <th style="width:20%">Status</th>
        </tr>
      </thead>
      <tbody>${staffRows}</tbody>
    </table>
  </section>

  <footer class="footer">
    <span>Documento gerado pelo <strong>EasyCare</strong></span>
    <span>Use “Salvar como PDF” na impressão para arquivar</span>
  </footer>
</body>
</html>`;
}

export async function printOperationalReport(data: OperationalReportData): Promise<boolean> {
  // PDF/hero usa fundo navy → logo branco
  const logoBytes =
    (await fetchBrandLogoBytes(BRAND_LOGO_ON_DARK)) ??
    (await fetchBrandLogoBytes(BRAND_LOGO_ON_LIGHT));
  const logoDataUrl = logoBytes ? bytesToDataUrl(logoBytes) : null;
  return printHtmlDocument(buildOperationalReportHtml(data, logoDataUrl));
}

const XLSX_COLORS = {
  navy: "FF0A0F2C",
  blue: "FF1F6FEB",
  cyan: "FF22D3EE",
  green: "FF22C55E",
  yellow: "FFF59E0B",
  red: "FFEF4444",
  white: "FFFFFFFF",
  slate: "FF64748B",
  softBlue: "FFEFF6FF",
  softGreen: "FFDCFCE7",
  softYellow: "FFFEF3C7",
  softRed: "FFFEE2E2",
  softCyan: "FFE0F2FE",
  rowAlt: "FFF8FAFC",
  border: "FFE2E8F0",
};

type SheetRow = Array<string | number | null | undefined>;

function fileSlug(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function styleHeaderRow(row: ExcelJS.Row, fill: string = XLSX_COLORS.navy) {
  row.height = 22;
  row.eachCell((cell) => {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: fill } };
    cell.font = { bold: true, color: { argb: XLSX_COLORS.white }, size: 10, name: "Calibri" };
    cell.alignment = { vertical: "middle", horizontal: "left", wrapText: true };
    cell.border = {
      bottom: { style: "thin", color: { argb: XLSX_COLORS.border } },
    };
  });
}

function styleDataRow(row: ExcelJS.Row, index: number) {
  row.height = 18;
  row.eachCell((cell) => {
    cell.font = { size: 10, name: "Calibri", color: { argb: "FF0F172A" } };
    cell.alignment = { vertical: "middle", wrapText: true };
    if (index % 2 === 1) {
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XLSX_COLORS.rowAlt } };
    }
    cell.border = {
      bottom: { style: "hair", color: { argb: XLSX_COLORS.border } },
    };
  });
}

function applyStatusFill(cell: ExcelJS.Cell, status: string) {
  const normalized = status.toLowerCase();
  if (normalized.includes("pago") || normalized === "paid" || normalized === "ativo") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XLSX_COLORS.softGreen } };
    cell.font = { ...(cell.font ?? {}), bold: true, color: { argb: "FF15803D" }, size: 10 };
  } else if (normalized.includes("pendente") || normalized === "pending") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XLSX_COLORS.softYellow } };
    cell.font = { ...(cell.font ?? {}), bold: true, color: { argb: "FFB45309" }, size: 10 };
  } else if (normalized.includes("vencido") || normalized === "overdue" || normalized.includes("alta") || normalized.includes("crítica") || normalized.includes("critica")) {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XLSX_COLORS.softRed } };
    cell.font = { ...(cell.font ?? {}), bold: true, color: { argb: "FFB91C1C" }, size: 10 };
  } else if (normalized.includes("média") || normalized.includes("media") || normalized === "medium") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XLSX_COLORS.softYellow } };
    cell.font = { ...(cell.font ?? {}), bold: true, color: { argb: "FFB45309" }, size: 10 };
  } else if (normalized.includes("baixa") || normalized === "low") {
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XLSX_COLORS.softGreen } };
    cell.font = { ...(cell.font ?? {}), bold: true, color: { argb: "FF15803D" }, size: 10 };
  }
}

function addSheetTable(
  workbook: ExcelJS.Workbook,
  name: string,
  headers: string[],
  rows: SheetRow[],
  options?: {
    widths?: number[];
    statusColumn?: number;
    currencyColumns?: number[];
    accent?: string;
  },
) {
  const sheet = workbook.addWorksheet(name, {
    views: [{ state: "frozen", ySplit: 1 }],
    properties: { defaultRowHeight: 18 },
  });

  const header = sheet.addRow(headers);
  styleHeaderRow(header, options?.accent ?? XLSX_COLORS.navy);

  rows.forEach((values, index) => {
    const row = sheet.addRow(values.map((value) => (value == null || value === "" ? "—" : value)));
    styleDataRow(row, index);
    if (options?.statusColumn != null) {
      const cell = row.getCell(options.statusColumn);
      applyStatusFill(cell, String(cell.value ?? ""));
    }
    options?.currencyColumns?.forEach((col) => {
      const cell = row.getCell(col);
      if (typeof cell.value === "number") {
        cell.numFmt = '"R$" #,##0.00';
      }
    });
  });

  (options?.widths ?? headers.map(() => 18)).forEach((width, index) => {
    sheet.getColumn(index + 1).width = width;
  });

  return sheet;
}

export async function downloadOperationalReportXlsx(data: OperationalReportData): Promise<string> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "EasyCare";
  workbook.created = data.generatedAt;
  workbook.modified = data.generatedAt;

  const generatedAt = format(data.generatedAt, "dd/MM/yyyy HH:mm", { locale: ptBR });
  const s = data.summary;
  // Cabeçalho navy do Excel → logo branco
  const logoBytes =
    (await fetchBrandLogoBytes(BRAND_LOGO_ON_DARK)) ??
    (await fetchBrandLogoBytes(BRAND_LOGO_ON_LIGHT));

  const resumo = workbook.addWorksheet("Resumo", {
    properties: { defaultRowHeight: 20 },
  });

  // Faixa de marca com logo
  resumo.mergeCells("A1:C1");
  const brandRow = resumo.getCell("A1");
  brandRow.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XLSX_COLORS.navy } };
  brandRow.alignment = { vertical: "middle", horizontal: "left" };
  resumo.getRow(1).height = 46;

  if (logoBytes) {
    const imageId = workbook.addImage({
      base64: bytesToBase64(logoBytes),
      extension: "png",
    });
    resumo.addImage(imageId, {
      tl: { col: 0.15, row: 0.25 },
      ext: { width: 148, height: 34 },
      editAs: "oneCell",
    });
  } else {
    brandRow.value = "EasyCare";
    brandRow.font = { bold: true, size: 16, color: { argb: XLSX_COLORS.white }, name: "Calibri" };
  }

  resumo.mergeCells("A2:C2");
  const title = resumo.getCell("A2");
  title.value = "Relatório operacional";
  title.font = { bold: true, size: 14, color: { argb: XLSX_COLORS.white }, name: "Calibri" };
  title.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XLSX_COLORS.navy } };
  title.alignment = { vertical: "middle", horizontal: "left" };
  resumo.getRow(2).height = 26;

  resumo.mergeCells("A3:C3");
  const subtitle = resumo.getCell("A3");
  subtitle.value = `${data.organizationName}  ·  Gerado em ${generatedAt}  ·  Por ${data.generatedBy}`;
  subtitle.font = { size: 10, color: { argb: XLSX_COLORS.white }, name: "Calibri" };
  subtitle.fill = { type: "pattern", pattern: "solid", fgColor: { argb: XLSX_COLORS.blue } };
  resumo.getRow(3).height = 22;

  resumo.addRow([]);
  const kpiHeader = resumo.addRow(["Indicador", "Valor", "Detalhe"]);
  styleHeaderRow(kpiHeader, XLSX_COLORS.blue);

  const kpiRows: SheetRow[] = [
    ["Pacientes ativos", s.totalResidents, `Ocupação ${s.occupancyRate}% (${s.totalResidents}/${s.capacity})`],
    ["Equipe ativa", s.activeStaff, "Colaboradores operacionais"],
    ["Medicações ativas", s.activeMedications, `${s.overdueMedicationDoses} dose(s) atrasada(s)`],
    ["Pendências de ponto", s.timeClockPending, "Batidas, ajustes e jornadas"],
    ["Plantões agora", s.activeShifts, `${s.shiftsThisMonth} no mês`],
    ["Ocorrências abertas", s.openOccurrences, "Aguardando resolução"],
    ["Mensalidades pagas", s.feesPaidCount, s.feesPaidAmount],
    ["Mensalidades pendentes", s.feesPendingCount, s.feesPendingAmount],
    ["Mensalidades vencidas", s.feesOverdueCount, s.feesOverdueAmount],
  ];

  kpiRows.forEach((values, index) => {
    const row = resumo.addRow(values);
    styleDataRow(row, index);
    if (index >= 6) {
      const amountCell = row.getCell(3);
      amountCell.numFmt = '"R$" #,##0.00';
      if (index === 6) applyStatusFill(row.getCell(1), "pago");
      if (index === 7) applyStatusFill(row.getCell(1), "pendente");
      if (index === 8) applyStatusFill(row.getCell(1), "vencido");
    }
  });

  resumo.getColumn(1).width = 28;
  resumo.getColumn(2).width = 14;
  resumo.getColumn(3).width = 42;

  addSheetTable(
    workbook,
    "Pacientes",
    ["Nome", "Quarto", "Admissão", "Alergias", "Contato"],
    data.residents.length
      ? data.residents.map((r) => [
          r.name,
          r.roomNumber || "—",
          r.admissionDate ? format(new Date(`${r.admissionDate}T00:00:00`), "dd/MM/yyyy") : "—",
          r.allergies || "—",
          r.contactName || "—",
        ])
      : [["Nenhum paciente ativo", "", "", "", ""]],
    { widths: [28, 12, 14, 24, 22], accent: XLSX_COLORS.blue },
  );

  const feeStatusLabel = (status: string) =>
    status === "paid" ? "Pago" : status === "pending" ? "Pendente" : status === "overdue" ? "Vencido" : status || "—";

  const feesSheet = addSheetTable(
    workbook,
    "Mensalidades",
    ["Paciente", "Competência", "Valor (R$)", "Status", "Pago em"],
    data.fees.length
      ? data.fees.map((f) => [
          f.residentName || "—",
          formatReferenceMonth(f.referenceMonth),
          f.amount,
          feeStatusLabel(f.status),
          f.paidAt ? format(new Date(f.paidAt), "dd/MM/yyyy") : "—",
        ])
      : [["Nenhuma mensalidade cadastrada", "", "", "", ""]],
    {
      widths: [26, 14, 14, 12, 14],
      statusColumn: 4,
      currencyColumns: [3],
      accent: XLSX_COLORS.blue,
    },
  );

  if (data.fees.length > 0) {
    feesSheet.addRow([]);
    const totals = [
      ["Total pago", s.feesPaidAmount, "Pago"],
      ["Total pendente", s.feesPendingAmount, "Pendente"],
      ["Total vencido", s.feesOverdueAmount, "Vencido"],
    ] as const;
    totals.forEach(([label, amount, status], index) => {
      const row = feesSheet.addRow([label, "", amount, status, ""]);
      styleDataRow(row, index);
      row.getCell(1).font = { bold: true, size: 10, name: "Calibri" };
      row.getCell(3).numFmt = '"R$" #,##0.00';
      applyStatusFill(row.getCell(4), status);
    });
  }

  addSheetTable(
    workbook,
    "Medicacoes",
    ["Paciente", "Medicamento", "Dosagem", "Frequência", "Status"],
    data.medications.length
      ? data.medications.map((m) => [m.residentName || "—", m.name, m.dosage || "—", m.frequency || "—", "Ativo"])
      : [["Nenhuma medicação ativa", "", "", "", ""]],
    { widths: [24, 24, 14, 18, 12], statusColumn: 5, accent: XLSX_COLORS.blue },
  );

  const severityLabel = (severity?: string | null) => {
    if (severity === "low") return "Baixa";
    if (severity === "medium") return "Média";
    if (severity === "high") return "Alta";
    if (severity === "critical") return "Crítica";
    return severity || "—";
  };

  addSheetTable(
    workbook,
    "Ocorrencias",
    ["Paciente", "Tipo", "Descrição", "Severidade", "Data"],
    data.occurrences.length
      ? data.occurrences.map((o) => [
          o.residentName || "—",
          o.type || "—",
          o.description || "—",
          severityLabel(o.severity),
          o.createdAt ? format(new Date(o.createdAt), "dd/MM/yyyy HH:mm") : "—",
        ])
      : [["Nenhuma ocorrência aberta", "", "", "", ""]],
    { widths: [22, 14, 40, 12, 16], statusColumn: 4, accent: XLSX_COLORS.blue },
  );

  addSheetTable(
    workbook,
    "Plantoes",
    ["Colaborador", "Paciente", "Início", "Fim", "Tipo"],
    data.shifts.length
      ? data.shifts.map((sh) => [
          sh.staffName || "—",
          sh.residentName || "—",
          sh.startTime ? format(new Date(sh.startTime), "dd/MM/yyyy HH:mm") : "—",
          sh.endTime ? format(new Date(sh.endTime), "dd/MM/yyyy HH:mm") : "—",
          sh.type || "—",
        ])
      : [["Nenhum plantão ativo no momento", "", "", "", ""]],
    { widths: [22, 22, 18, 18, 14], accent: XLSX_COLORS.blue },
  );

  addSheetTable(
    workbook,
    "Equipe",
    ["Nome", "Cargo", "Status"],
    data.staff.length
      ? data.staff.map((member) => [member.name, member.roleLabel, "Ativo"])
      : [["Nenhum colaborador ativo", "", ""]],
    { widths: [28, 24, 12], statusColumn: 3, accent: XLSX_COLORS.blue },
  );

  const buffer = await workbook.xlsx.writeBuffer();
  const blob = new Blob([buffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
  const filename = `easycare-relatorio-${fileSlug(data.organizationName) || "easycare"}-${format(
    data.generatedAt,
    "yyyy-MM-dd-HHmm",
  )}.xlsx`;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
  return filename;
}
