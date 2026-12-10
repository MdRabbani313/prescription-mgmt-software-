import { jsPDF } from "jspdf";
import type { Clinic, ClinicMember, Prescription, PrescriptionTemplate } from "../types";

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "").trim();
  if (clean.length !== 6) return [15, 23, 42];
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  if (Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b)) return [15, 23, 42];
  return [r, g, b];
}

function mapPdfFont(fontFamily?: string): "helvetica" | "times" | "courier" {
  const f = (fontFamily ?? "").toLowerCase();
  if (f.includes("serif") || f.includes("georgia") || f.includes("times")) return "times";
  if (f.includes("mono") || f.includes("courier")) return "courier";
  return "helvetica";
}

export function downloadPrescriptionPdf(
  rx: Prescription,
  clinic: Clinic,
  doctor: ClinicMember | undefined,
  template: PrescriptionTemplate
): void {
  const isA5 = template.pageSize === "A5";
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: isA5 ? "a5" : "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = isA5 ? 10 : 14;
  const contentWidth = pageWidth - margin * 2;
  const baseFontSize = template.fontSize ?? (isA5 ? 9.5 : 10.5);
  const pdfFont = mapPdfFont(template.fontFamily);
  const pageRgb = hexToRgb(template.pageColor || "#ffffff");
  const textRgb = hexToRgb(template.textColor || "#0f172a");
  const accentRgb = hexToRgb(template.accentColor || "#0f766e");

  const paintPageBackground = () => {
    if (pageRgb[0] !== 255 || pageRgb[1] !== 255 || pageRgb[2] !== 255) {
      doc.setFillColor(...pageRgb);
      doc.rect(0, 0, pageWidth, pageHeight, "F");
    }
    doc.setTextColor(...textRgb);
  };

  paintPageBackground();
  let y = margin;

  // Clinic & Doctor Header
  doc.setFont(pdfFont, "bold");
  doc.setFontSize(baseFontSize + 5);
  doc.setTextColor(...accentRgb);
  doc.text(clinic.name || "Medical Clinic", margin, y);

  doc.setFont(pdfFont, "bold");
  doc.setFontSize(baseFontSize);
  doc.text(rx.rxNumber, pageWidth - margin, y, { align: "right" });
  y += 5;

  doc.setFont(pdfFont, "normal");
  doc.setFontSize(baseFontSize - 1.5);
  doc.setTextColor(...textRgb);
  if (clinic.address) {
    const addrLines = doc.splitTextToSize(clinic.address, contentWidth * 0.6);
    doc.text(addrLines, margin, y);
    y += addrLines.length * 4;
  }
  const contactLine = [clinic.phone, clinic.email].filter(Boolean).join(" | ");
  if (contactLine) {
    doc.text(contactLine, margin, y);
    y += 4;
  }
  if (template.headerText) {
    doc.setTextColor(...accentRgb);
    doc.text(template.headerText, margin, y);
    doc.setTextColor(...textRgb);
    y += 4;
  }

  // Doctor info right block / divider
  const docName = rx.doctorName || doctor?.name || "Attending Physician";
  const docQual = rx.doctorQualifications || doctor?.qualifications || "";
  const docReg = rx.doctorRegNumber || doctor?.registrationNumber || "";
  doc.setFont(pdfFont, "bold");
  doc.setFontSize(baseFontSize - 0.5);
  doc.text(docName, margin, y + 2);
  doc.setFont(pdfFont, "normal");
  doc.setFontSize(baseFontSize - 1.5);
  const docMeta = [docQual, docReg ? `Reg. No: ${docReg}` : ""].filter(Boolean).join(" · ");
  if (docMeta) {
    doc.text(docMeta, pageWidth - margin, y + 2, { align: "right" });
  }
  y += 5;

  doc.setDrawColor(...accentRgb);
  doc.setLineWidth(0.5);
  doc.line(margin, y, pageWidth - margin, y);
  y += 5;

  // Patient Strip
  doc.setFont(pdfFont, "bold");
  doc.setFontSize(baseFontSize);
  doc.text(
    `Patient: ${rx.patientName || "—"} (${rx.patientAge ?? "—"}y / ${rx.patientGender || "—"})`,
    margin,
    y
  );
  doc.setFont(pdfFont, "normal");
  doc.setFontSize(baseFontSize - 1);
  const dateStr = rx.approvedAt
    ? new Date(rx.approvedAt).toLocaleDateString()
    : new Date().toLocaleDateString();
  doc.text(`ID: ${rx.patientCode || "—"} · Date: ${dateStr}`, pageWidth - margin, y, {
    align: "right",
  });
  y += 5;

  if (rx.patientMobile) {
    doc.text(`Mobile: ${rx.patientMobile}`, margin, y);
    doc.text(
      `Status: ${rx.status.toUpperCase()} (v${rx.version})`,
      pageWidth - margin,
      y,
      { align: "right" }
    );
    y += 5;
  }

  const ensureSpace = (neededMm: number) => {
    if (y + neededMm > pageHeight - margin - 14) {
      doc.addPage();
      paintPageBackground();
      y = margin;
    }
  };

  // Vitals
  if (template.showVitals !== false && rx.vitals) {
    const vParts = [
      rx.vitals.bp ? `BP: ${rx.vitals.bp}` : "",
      rx.vitals.pulse ? `Pulse: ${rx.vitals.pulse}` : "",
      rx.vitals.temp ? `Temp: ${rx.vitals.temp}` : "",
      rx.vitals.spo2 ? `SpO2: ${rx.vitals.spo2}` : "",
      rx.vitals.weight ? `Wt: ${rx.vitals.weight}` : "",
      rx.vitals.height ? `Ht: ${rx.vitals.height}` : "",
    ].filter(Boolean);
    if (vParts.length > 0) {
      ensureSpace(8);
      doc.setFont(pdfFont, "bold");
      doc.setFontSize(baseFontSize - 1);
      doc.text("Vitals: ", margin, y);
      doc.setFont(pdfFont, "normal");
      const vLines = doc.splitTextToSize(vParts.join("  |  "), contentWidth - 15);
      doc.text(vLines, margin + 14, y);
      y += vLines.length * 4 + 2;
    }
  }

  // Complaints & Examination
  const addTextBlock = (label: string, val?: string) => {
    if (!val || !val.trim()) return;
    const lines = doc.splitTextToSize(val.trim(), contentWidth);
    ensureSpace(lines.length * 4.2 + 7);
    doc.setFont(pdfFont, "bold");
    doc.setFontSize(baseFontSize - 0.5);
    doc.text(label, margin, y);
    y += 4;
    doc.setFont(pdfFont, "normal");
    doc.setFontSize(baseFontSize - 1);
    doc.text(lines, margin, y);
    y += lines.length * 4.2 + 2.5;
  };

  addTextBlock("Chief Complaints & Symptoms", [rx.chiefComplaints, rx.symptoms].filter(Boolean).join(" — "));
  addTextBlock("Clinical Examination", rx.clinicalExamination);

  if (template.showDiagnosis !== false && rx.diagnosis) {
    const dxText = rx.icd10Code ? `${rx.diagnosis} (ICD-10: ${rx.icd10Code})` : rx.diagnosis;
    addTextBlock("Diagnosis", dxText);
  }

  // Rx Medicines Table (never splits a medicine row across pages)
  const meds = rx.medicines ?? [];
  if (meds.length > 0) {
    ensureSpace(14);
    doc.setFont(pdfFont, "bold");
    doc.setFontSize(baseFontSize + 1.5);
    doc.setTextColor(...accentRgb);
    doc.text("Rx  Medications", margin, y);
    doc.setTextColor(...textRgb);
    y += 5;

    // Header row
    doc.setDrawColor(203, 213, 225);
    doc.setLineWidth(0.25);
    doc.line(margin, y, pageWidth - margin, y);
    y += 4;
    doc.setFont(pdfFont, "bold");
    doc.setFontSize(baseFontSize - 1.5);
    const col1 = margin;
    const col2 = margin + contentWidth * 0.38;
    const col3 = margin + contentWidth * 0.58;
    const col4 = margin + contentWidth * 0.78;
    doc.text("Medicine", col1, y);
    doc.text("Dosage / Route", col2, y);
    doc.text("Frequency", col3, y);
    doc.text("Duration / Qty", col4, y);
    y += 2.5;
    doc.line(margin, y, pageWidth - margin, y);
    y += 4;

    doc.setFont(pdfFont, "normal");
    meds.forEach((med, idx) => {
      const medTitle = `${idx + 1}. ${med.medicineName}${med.strength ? ` (${med.strength})` : ""}`;
      const medSub = [med.genericName, med.foodTiming, med.instructions].filter(Boolean).join(" · ");
      const titleLines = doc.splitTextToSize(medTitle, contentWidth * 0.36);
      const subLines = medSub ? doc.splitTextToSize(medSub, contentWidth * 0.92) : [];
      const rowHeight = titleLines.length * 4 + subLines.length * 3.6 + 4.5;

      // Guarantee single medicine row stays together on one page
      ensureSpace(rowHeight);

      doc.setFont(pdfFont, "bold");
      doc.setFontSize(baseFontSize - 1);
      doc.text(titleLines, col1, y);

      doc.setFont(pdfFont, "normal");
      doc.text(doc.splitTextToSize([med.dosage, med.route].filter(Boolean).join(" / ") || "—", contentWidth * 0.18), col2, y);
      doc.text(doc.splitTextToSize(med.frequency || "—", contentWidth * 0.18), col3, y);
      doc.text(
        doc.splitTextToSize([med.duration, med.quantity ? `Qty: ${med.quantity}` : ""].filter(Boolean).join(" · ") || "—", contentWidth * 0.2),
        col4,
        y
      );

      let nextY = y + titleLines.length * 4;
      if (subLines.length > 0) {
        doc.setFontSize(baseFontSize - 2);
        doc.text(subLines, col1 + 3, nextY);
        nextY += subLines.length * 3.6;
      }
      y = nextY + 2;
      doc.setDrawColor(226, 232, 240);
      doc.line(margin, y, pageWidth - margin, y);
      y += 3.5;
    });
  }

  if (template.showInvestigations !== false && rx.investigations && rx.investigations.length > 0) {
    addTextBlock("Lab Investigations", rx.investigations.join(", "));
  }
  addTextBlock("Clinical Advice", rx.clinicalAdvice);
  addTextBlock("Diet & Lifestyle Instructions", rx.dietInstructions);
  if (rx.followUpDate) {
    addTextBlock("Next Follow-Up Date", rx.followUpDate);
  }

  // Signature & Footer
  ensureSpace(24);
  y += 6;
  doc.setFont(pdfFont, "bold");
  doc.setFontSize(baseFontSize - 0.5);
  doc.text(doctor?.signatureText || docName, pageWidth - margin, y, { align: "right" });
  y += 4;
  doc.setFont(pdfFont, "normal");
  doc.setFontSize(baseFontSize - 2);
  if (docReg) {
    doc.text(`Reg. No: ${docReg}`, pageWidth - margin, y, { align: "right" });
  }

  if (template.footerText) {
    const footerLines = doc.splitTextToSize(template.footerText, contentWidth);
    doc.setFontSize(baseFontSize - 2.5);
    doc.text(footerLines, margin, pageHeight - margin - footerLines.length * 3.2);
  }

  doc.save(`${rx.rxNumber}.pdf`);
}

export function downloadReportPdf(
  title: string,
  clinicName: string,
  headers: string[],
  rows: Array<Array<string | number>>
): void {
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const margin = 14;
  let y = 16;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text(title, margin, y);
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9.5);
  doc.text(`${clinicName} · Generated ${new Date().toLocaleString()}`, margin, y);
  y += 8;

  const colWidth = (210 - margin * 2) / Math.max(headers.length, 1);
  doc.setFont("helvetica", "bold");
  headers.forEach((h, i) => {
    doc.text(String(h).slice(0, 24), margin + i * colWidth, y);
  });
  y += 3;
  doc.line(margin, y, 210 - margin, y);
  y += 5;

  doc.setFont("helvetica", "normal");
  rows.forEach((row) => {
    if (y > 278) {
      doc.addPage();
      y = 16;
    }
    row.forEach((cell, i) => {
      doc.text(String(cell ?? "").slice(0, 26), margin + i * colWidth, y);
    });
    y += 6;
  });

  doc.save(`${title.toLowerCase().replace(/[^a-z0-9]+/g, "_")}.pdf`);
}
