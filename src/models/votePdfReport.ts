import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { VoteElection } from './types';

function pdfSafe(value: unknown): string {
  return String(value ?? '')
    .replace(/[\u2018\u2019\u2032]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/[\u00A0\u202F\u2009]/g, ' ')
    .replace(/\u0153/g, 'oe')
    .replace(/\u0152/g, 'OE')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA1-\xFF]/g, '');
}

function formatFullDateTime(tsSec: number): string {
  return pdfSafe(
    new Date(tsSec * 1000).toLocaleString('fr-FR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })
  );
}

function getFinalY(doc: jsPDF, fallback: number): number {
  const withTable = doc as jsPDF & { lastAutoTable?: { finalY?: number } };
  return typeof withTable.lastAutoTable?.finalY === 'number' ? withTable.lastAutoTable.finalY : fallback;
}

function splitFullName(fullName: string): { lastName: string; firstName: string } {
  const cleaned = pdfSafe(fullName).trim().replace(/\s+/g, ' ');
  if (!cleaned) return { lastName: 'Étudiant', firstName: '-' };
  const parts = cleaned.split(' ');
  if (parts.length === 1) return { lastName: parts[0], firstName: '-' };
  if (
    parts[0].length >= 2 &&
    parts[0] === parts[0].toUpperCase() &&
    /[A-Z\xC0-\xD6\xD8-\xDE]/.test(parts[0]) &&
    parts[parts.length - 1] !== parts[parts.length - 1].toUpperCase()
  ) {
    return { lastName: parts[0], firstName: parts.slice(1).join(' ') };
  }
  return {
    lastName: parts[parts.length - 1],
    firstName: parts.slice(0, -1).join(' '),
  };
}

export function generateVoteReportPdf(election: VoteElection): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const marginX = 12;
  const contentWidth = pageWidth - marginX * 2;

  const sortedCandidates = [...election.candidates].sort(
    (a, b) => (b.votes || 0) - (a.votes || 0) || a.id - b.id
  );
  const blankCount = election.blank_count ?? 0;
  const candidateVotesTotal = sortedCandidates.reduce((acc, c) => acc + (c.votes || 0), 0);
  const totalBallots = candidateVotesTotal + blankCount;
  const participationPct =
    election.eligible_count > 0
      ? Math.min(100, Math.round((election.voted_count * 100) / election.eligible_count))
      : 0;
  const maxVotes = sortedCandidates.reduce((mx, c) => Math.max(mx, c.votes || 0), 0);
  const winnersCount =
    maxVotes > 0 ? sortedCandidates.filter((c) => (c.votes || 0) === maxVotes).length : 0;

  // Header Banner
  doc.setFillColor(18, 27, 110);
  doc.rect(0, 0, pageWidth, 38, 'F');
  doc.setFillColor(243, 178, 27);
  doc.rect(0, 38, pageWidth, 1.8, 'F');

  doc.setTextColor(243, 178, 27);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9);
  doc.text(pdfSafe('ESTM DAKAR · PLATEFORME ESTM ENTRAIDE'), marginX, 11);

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text(pdfSafe('Rapport officiel du scrutin numérique'), marginX, 20);

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(10.5);
  doc.setTextColor(225, 232, 255);
  doc.text(pdfSafe(election.title), marginX, 27.5);

  doc.setFontSize(8.5);
  doc.setTextColor(190, 202, 245);
  doc.text(
    pdfSafe(`Édité le ${formatFullDateTime(Math.floor(Date.now() / 1000))}`),
    marginX,
    33.5
  );

  // Summary Cards
  const cardTop = 45;
  const cardGap = 3.5;
  const cardW = (contentWidth - cardGap * 3) / 4;
  const cardH = 18;

  const statusLabel =
    election.status === 'closed'
      ? election.proclaimed === 1
        ? 'Résultats proclamés'
        : 'Vote clos (non proclamé)'
      : election.status === 'open'
        ? 'Vote en cours'
        : 'En préparation';

  const summaryItems = [
    { label: 'Statut du scrutin', value: statusLabel },
    { label: 'Électeurs éligibles', value: `${election.eligible_count}` },
    { label: 'Votants (participation)', value: `${election.voted_count} (${participationPct} %)` },
    { label: 'Total bulletins (blancs)', value: `${totalBallots} (${blankCount} blanc${blankCount > 1 ? 's' : ''})` },
  ];

  summaryItems.forEach((item, idx) => {
    const x = marginX + idx * (cardW + cardGap);
    doc.setFillColor(244, 246, 252);
    doc.setDrawColor(214, 220, 238);
    doc.roundedRect(x, cardTop, cardW, cardH, 2.2, 2.2, 'FD');

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(7.5);
    doc.setTextColor(92, 102, 134);
    doc.text(pdfSafe(item.label), x + 3, cardTop + 6);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(15, 23, 56);
    const wrapped = doc.splitTextToSize(pdfSafe(item.value), cardW - 6);
    doc.text(wrapped[0] || '', x + 3, cardTop + 13.2);
  });

  // Section 1: Candidates & Post-vote Status
  let y = cardTop + cardH + 9;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(18, 27, 110);
  doc.text(pdfSafe('1. Résultats des candidats et statut reçu après le vote'), marginX, y);
  y += 3;

  const candidateRows: string[][] = sortedCandidates.map((c, idx) => {
    const votes = c.votes ?? 0;
    const pct = totalBallots > 0 ? Math.round((votes * 100) / totalBallots) : 0;
    const isTop = maxVotes > 0 && votes === maxVotes;

    let postVoteStatus = 'Non élu(e)';
    if (maxVotes === 0) {
      postVoteStatus = 'Aucun suffrage exprimé';
    } else if (election.proclaimed === 1) {
      if (isTop) {
        postVoteStatus = winnersCount > 1 ? 'Égalité en tête (à départager)' : 'Vainqueur - Élu(e)';
      } else {
        postVoteStatus = 'Non élu(e)';
      }
    } else {
      if (isTop) {
        postVoteStatus = winnersCount > 1 ? 'Égalité en tête (provisoire)' : 'En tête (en attente de proclamation)';
      } else {
        postVoteStatus = 'Non élu(e) (provisoire)';
      }
    }

    return [
      `#${idx + 1}`,
      pdfSafe(c.name),
      pdfSafe(c.klass || '-'),
      String(votes),
      `${pct} %`,
      pdfSafe(postVoteStatus),
    ];
  });

  const blankPct = totalBallots > 0 ? Math.round((blankCount * 100) / totalBallots) : 0;
  candidateRows.push(['-', 'Votes blancs', '-', String(blankCount), `${blankPct} %`, 'Bulletin blanc']);

  autoTable(doc, {
    startY: y,
    margin: { left: marginX, right: marginX },
    head: [['Rang', 'Candidat', 'Classe', 'Voix', 'Score', pdfSafe('Statut après le vote')]],
    body: candidateRows,
    theme: 'grid',
    styles: {
      font: 'helvetica',
      fontSize: 9,
      cellPadding: 2.8,
      textColor: [15, 23, 56],
      lineColor: [220, 225, 240],
      lineWidth: 0.25,
    },
    headStyles: {
      fillColor: [18, 27, 110],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
    },
    alternateRowStyles: {
      fillColor: [248, 249, 253],
    },
    columnStyles: {
      0: { halign: 'center', cellWidth: 14, fontStyle: 'bold' },
      1: { cellWidth: 46, fontStyle: 'bold' },
      2: { cellWidth: 30 },
      3: { halign: 'right', cellWidth: 16 },
      4: { halign: 'right', cellWidth: 18 },
      5: { cellWidth: 'auto', fontStyle: 'bold' },
    },
    didParseCell: (data) => {
      if (data.section === 'body' && data.column.index === 5) {
        const text = String(data.cell.raw || '');
        if (text.includes('Vainqueur') || text.includes('En tête')) {
          data.cell.styles.textColor = [18, 128, 92];
          data.cell.styles.fillColor = [232, 247, 241];
        } else if (text.includes('Égalité')) {
          data.cell.styles.textColor = [168, 102, 8];
          data.cell.styles.fillColor = [254, 246, 228];
        } else if (text.includes('Non élu')) {
          data.cell.styles.textColor = [92, 102, 134];
        } else {
          data.cell.styles.textColor = [108, 117, 152];
          data.cell.styles.fontStyle = 'normal';
        }
      }
    },
  });

  y = getFinalY(doc, y + 30) + 10;
  if (y > pageHeight - 45) {
    doc.addPage();
    y = 18;
  }

  // Section 2: Voters Roll Call (Name, Email, Kairos ID, Promo/Class, Timestamp)
  const voters = election.voters_list || [];
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.setTextColor(18, 27, 110);
  doc.text(pdfSafe(`2. Étudiants ayant voté (${voters.length})`), marginX, y);
  y += 3;

  if (voters.length === 0) {
    doc.setFont('helvetica', 'italic');
    doc.setFontSize(9.5);
    doc.setTextColor(92, 102, 134);
    doc.text(pdfSafe("Aucun étudiant n'a voté lors de ce scrutin."), marginX, y + 5);
    y += 12;
  } else {
    const voterRows = voters.map((v, idx) => {
      const { lastName, firstName } = splitFullName(v.name || 'Étudiant');
      return [
        String(idx + 1),
        lastName,
        firstName,
        pdfSafe(v.email || 'Non renseignée'),
        pdfSafe(v.kairos_id || 'Non renseigné'),
        pdfSafe([v.promo, v.klass].filter(Boolean).join(' · ') || '-'),
        formatFullDateTime(v.voted_at),
      ];
    });

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [['N°', 'Nom', pdfSafe('Prénom'), 'Adresse email', 'Identifiant Kairos', 'Classe', 'Date du vote']],
      body: voterRows,
      theme: 'striped',
      styles: {
        font: 'helvetica',
        fontSize: 8,
        cellPadding: 2.2,
        textColor: [15, 23, 56],
        lineColor: [224, 229, 242],
        lineWidth: 0.2,
        overflow: 'linebreak',
      },
      headStyles: {
        fillColor: [26, 35, 146],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [246, 248, 253],
      },
      columnStyles: {
        0: { halign: 'center', cellWidth: 9 },
        1: { cellWidth: 22, fontStyle: 'bold' },
        2: { cellWidth: 26, fontStyle: 'bold' },
        3: { cellWidth: 48 },
        4: { cellWidth: 26, fontStyle: 'bold' },
        5: { cellWidth: 27 },
        6: { cellWidth: 28, halign: 'right' },
      },
    });
    y = getFinalY(doc, y + 24) + 5;
  }

  doc.setFont('helvetica', 'italic');
  doc.setFontSize(8);
  doc.setTextColor(108, 117, 152);
  const privacyNote = doc.splitTextToSize(
    pdfSafe(
      "Note : Conformément au principe du scrutin secret, la liste d'émargement confirme uniquement la participation des étudiants (nom, prénom, email et identifiant Kairos) sans aucun lien avec leur bulletin."
    ),
    contentWidth
  );
  if (y + privacyNote.length * 4 > pageHeight - 20) {
    doc.addPage();
    y = 18;
  }
  doc.text(privacyNote, marginX, y);
  y += privacyNote.length * 4 + 6;

  // Section 3: Participation by promotion
  if (election.by_level.length > 0) {
    if (y > pageHeight - 40) {
      doc.addPage();
      y = 18;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(18, 27, 110);
    doc.text(pdfSafe('3. Participation par promotion'), marginX, y);
    y += 3;

    const promoRows = election.by_level.map((b) => {
      const pct = b.total > 0 ? Math.round((b.done * 100) / b.total) : 0;
      return [pdfSafe(b.level), String(b.done), String(b.total), `${pct} %`];
    });

    autoTable(doc, {
      startY: y,
      margin: { left: marginX, right: marginX },
      head: [['Promotion', 'Votants', pdfSafe('Éligibles'), 'Participation']],
      body: promoRows,
      theme: 'grid',
      styles: {
        font: 'helvetica',
        fontSize: 8.8,
        cellPadding: 2.4,
        textColor: [15, 23, 56],
        lineColor: [220, 225, 240],
        lineWidth: 0.25,
      },
      headStyles: {
        fillColor: [18, 27, 110],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      columnStyles: {
        1: { halign: 'right' },
        2: { halign: 'right' },
        3: { halign: 'right', fontStyle: 'bold' },
      },
    });
  }

  // Page numbers & footer on every page
  const totalPages = doc.getNumberOfPages();
  for (let i = 1; i <= totalPages; i++) {
    doc.setPage(i);
    doc.setDrawColor(220, 225, 240);
    doc.line(marginX, pageHeight - 13, pageWidth - marginX, pageHeight - 13);
    doc.setFont('helvetica', 'normal');
    doc.setFontSize(8);
    doc.setTextColor(108, 117, 152);
    doc.text(pdfSafe('ESTM Entraide · Procès-verbal de vote numérique'), marginX, pageHeight - 8);
    doc.text(pdfSafe(`Page ${i} / ${totalPages}`), pageWidth - marginX, pageHeight - 8, {
      align: 'right',
    });
  }

  doc.save('rapport-vote-estm.pdf');
}
