/** Dossier examen (rangement des fichiers) et signature du chef d'établissement sur chaque PDF. */
import { describe, expect, it } from 'vitest';
import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import { folderFor } from '../src/lib/examFolder';
import { markSigned, setSignatureSource, stampSignature } from '../src/lib/signature';
import { drawImageFit } from '../src/lib/pdfImage';

// PNG 1×1 valide
const PNG = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

describe('Rangement des fichiers dans le dossier examen', () => {
  it.each([
    ['Convocations_surveillants.pdf', 'ConvocationsProfs'],
    ['Convocations_Jurys_Orales.pdf', 'ConvocationsProfs'],
    ['Convocations_Profs_DNB.pdf', 'ConvocationsProfs'],
    ['Convocations_eleves_3e.pdf', 'ConvocationsEleves'],
    ['Convocations_Orales_Eleves.pdf', 'ConvocationsEleves'],
    ['2026-12-11 - Sauvegarde Gestion des examens.json', 'Sauvegardes'],
    ['Planning_Matriciel_A3_DNB.pdf', 'Plannings'],
    ['Synthese_Heures_Professeurs_DNB.pdf', 'Plannings'],
    ['Releves_Notes_DNB.pdf', 'Resultats'],
    ['Modele_import_3e.xlsx', 'Imports'],
    ['Rapport_import_Tle.xlsx', 'Imports'],
    ['PV_Salles_RectoVerso_A3_DNB.pdf', 'Documents'],
    ['Etiquettes_Salles_2026.pdf', 'Documents'],
  ])('%s → %s', (name, folder) => expect(folderFor(name)).toBe(folder));
});

describe('Signature du chef d\'établissement', () => {
  it('ajoutée sur un document qui n\'en a pas', () => {
    setSignatureSource({ image: PNG, title: 'Le Proviseur', name: 'M. TEST', enabled: true });
    const doc: any = new jsPDF();
    doc.text('Liste', 10, 10);
    expect(stampSignature(doc, 'Listes_Affichage_Salles.pdf')).toBe(true);
    expect(doc.__signed).toBe(true);
    expect(doc.getNumberOfPages()).toBe(1);
  });

  it('jamais deux fois : un document qui dessine déjà la signature est repéré', () => {
    setSignatureSource({ image: PNG, enabled: true });
    const doc: any = new jsPDF();
    drawImageFit(doc, PNG, { x: 10, y: 10, w: 30, h: 15 });
    expect(doc.__signed).toBe(true);
    expect(stampSignature(doc, 'Convocations.pdf')).toBe(false);
  });

  it('page ajoutée si le tableau descend trop bas', () => {
    setSignatureSource({ image: PNG, enabled: true });
    const doc: any = new jsPDF();
    autoTable(doc, { body: Array.from({ length: 60 }, (_, i) => [`Ligne ${i}`]) });
    const before = doc.getNumberOfPages();
    const lastY = doc.lastAutoTable.finalY;
    stampSignature(doc, 'Recap.pdf');
    expect(doc.getNumberOfPages()).toBe(lastY > doc.internal.pageSize.getHeight() - 46 ? before + 1 : before);
  });

  it('désactivée, sans image, ou sur les étiquettes : rien n\'est ajouté', () => {
    setSignatureSource({ image: PNG, enabled: false });
    expect(stampSignature(new jsPDF(), 'Doc.pdf')).toBe(false);
    setSignatureSource({ enabled: true });
    expect(stampSignature(new jsPDF(), 'Doc.pdf')).toBe(false);
    setSignatureSource({ image: PNG, enabled: true });
    expect(stampSignature(new jsPDF(), 'Étiquettes_Salles.pdf')).toBe(false);
    const d: any = new jsPDF(); markSigned(d, 'data:image/png;base64,autre');
    expect(d.__signed).toBeUndefined();
  });
});
