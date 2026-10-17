/**
 * Import robuste des candidats, enseignants et salles (CSV / XLSX).
 *
 * Étapes : lecture → détection de la ligne d'en-tête → correspondance des colonnes
 * (automatique, modifiable) → validation → détection des doublons (fichier et base)
 * → aperçu → application. L'application n'efface jamais rien : elle ajoute les nouveaux
 * enregistrements et, si demandé, complète les existants avec les champs non vides.
 */
import { Exam, Room, Student, Teacher } from '../types';

export type Entity = 'eleves' | 'enseignants' | 'salles';

export interface FieldDef { field: string; label: string; synonyms: string[]; required?: boolean; help?: string }

export const FIELDS: Record<Entity, FieldDef[]> = {
  eleves: [
    { field: 'ine', label: 'Identifiant (INE)', synonyms: ['ine', 'identifiant', 'id', 'numero eleve', 'n eleve', 'id eleve', 'numero national'] },
    { field: 'nom', label: 'Nom', synonyms: ['nom', 'nom de famille', 'nom eleve', 'last name', 'name'], required: true },
    { field: 'prenom', label: 'Prénom', synonyms: ['prenom', 'prenom eleve', 'first name', 'prenoms'], required: true },
    { field: 'nomComplet', label: 'Nom et prénom (une colonne)', synonyms: ['eleve', 'nom prenom', 'nom et prenom', 'candidat', 'nom complet'], help: 'Format Pronote « NOM Prénom »' },
    { field: 'classe', label: 'Classe', synonyms: ['classe', 'division', 'classe eleve', 'groupe classe'], required: true },
    { field: 'sexe', label: 'Sexe', synonyms: ['sexe', 'genre', 'civilite'] },
    { field: 'tt', label: 'Tiers-temps', synonyms: ['tiers temps', 'tt', 'temps majore', '1 3 temps'] },
    { field: 'specialty1', label: 'Spécialité 1', synonyms: ['specialite 1', 'spe 1', 'specialite1', 'enseignement de specialite 1'] },
    { field: 'specialty2', label: 'Spécialité 2', synonyms: ['specialite 2', 'spe 2', 'specialite2', 'enseignement de specialite 2'] },
    { field: 'specialty', label: 'Option / série', synonyms: ['specialite', 'option', 'serie', 'groupe'] },
    { field: 'epreuves', label: 'Épreuves passées', synonyms: ['epreuves', 'inscriptions', 'epreuves passees'], help: 'Noms d\'épreuves séparés par « ; »' },
    { field: 'amenagements', label: 'Aménagements', synonyms: ['amenagements', 'amenagement', 'besoins particuliers', 'pap pai'], help: 'Codes séparés par « ; » (ORDI, AESH…)' },
    { field: 'profRepetiteur', label: 'Accompagnateur', synonyms: ['accompagnateur', 'repetiteur', 'secretaire', 'professeur repetiteur'] },
    { field: 'mef', label: 'MEF', synonyms: ['mef', 'module'] },
    { field: 'anonymat', label: 'N° d\'anonymat', synonyms: ['anonymat', 'numero anonymat', 'n anonymat'] },
  ],
  enseignants: [
    { field: 'id', label: 'Identifiant', synonyms: ['identifiant', 'id', 'matricule'] },
    { field: 'civ', label: 'Civilité', synonyms: ['civilite', 'civ', 'titre', 'genre'] },
    { field: 'nom', label: 'Nom', synonyms: ['nom', 'nom de famille', 'last name', 'name'], required: true },
    { field: 'prenom', label: 'Prénom', synonyms: ['prenom', 'first name'] },
    { field: 'nomComplet', label: 'Nom et prénom (une colonne)', synonyms: ['professeur', 'enseignant', 'nom prenom', 'nom et prenom'] },
    { field: 'matiere', label: 'Discipline(s)', synonyms: ['discipline', 'disciplines', 'matiere', 'matieres', 'subject'] },
    { field: 'classes', label: 'Classes enseignées', synonyms: ['classes', 'classes enseignees', 'groupes'], help: 'Séparées par « ; »' },
    { field: 'disponibilites', label: 'Disponibilités', synonyms: ['disponibilites', 'disponibilite', 'dispo'], help: '« 2026-05-11 08:00-12:00 ; 12/05/2026 14:00-17:00 »' },
    { field: 'indisponibilites', label: 'Indisponibilités', synonyms: ['indisponibilites', 'indisponibilite', 'absences', 'indispo'], help: 'Même format que les disponibilités' },
    { field: 'maxSurveillances', label: 'Maximum de surveillances', synonyms: ['max surveillances', 'maximum surveillances', 'nb max', 'maximum'] },
    { field: 'fonctions', label: 'Fonctions / contraintes', synonyms: ['fonctions', 'fonction', 'responsabilites', 'contraintes'] },
    { field: 'email', label: 'E-mail', synonyms: ['email', 'e mail', 'courriel', 'mail'] },
  ],
  salles: [
    { field: 'nom', label: 'Nom / numéro', synonyms: ['salle', 'nom', 'numero', 'nom salle', 'numero salle'], required: true },
    { field: 'capacite', label: 'Capacité', synonyms: ['capacite', 'places', 'capacite maximale', 'nb places', 'effectif max'], required: true },
    { field: 'type', label: 'Type', synonyms: ['type', 'type de salle', 'categorie'], help: 'standard, tiers-temps, aménagée, spéciale' },
    { field: 'nbSurv', label: 'Surveillants requis', synonyms: ['surveillants', 'nb surveillants', 'nombre de surveillants'] },
    { field: 'accessible', label: 'Accessibilité PMR', synonyms: ['accessibilite', 'accessible', 'pmr'] },
    { field: 'contraintes', label: 'Contraintes', synonyms: ['contraintes', 'remarques', 'commentaire'] },
  ],
};

export const normalizeHeader = (h: unknown) =>
  String(h ?? '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();

const normValue = (v: unknown) => normalizeHeader(v);

/** Lecture CSV (séparateur « ; », « , » ou tabulation détecté, guillemets gérés). */
export function parseCsv(text: string): string[][] {
  const clean = text.replace(/^﻿/, '');
  const first = clean.split(/\r?\n/)[0] || '';
  const delim = [';', ',', '\t'].map(d => [d, first.split(d).length] as const).sort((a, b) => b[1] - a[1])[0][0];
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  for (let i = 0; i < clean.length; i++) {
    const c = clean[i];
    if (quoted) {
      if (c === '"' && clean[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"') quoted = true;
    else if (c === delim) { row.push(cell); cell = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && clean[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(r => r.some(c => c.trim() !== ''));
}

export type Mapping = Record<string, number | null>;

function scoreHeader(header: string, syn: string): number {
  const h = normalizeHeader(header);
  if (!h) return 0;
  if (h === syn) return 3;
  const ht = h.split(' '), st = syn.split(' ');
  if (st.every(t => ht.includes(t))) return 2 - (ht.length - st.length) * 0.1;
  return 0;
}

/** Correspondance automatique des colonnes (chaque colonne n'est utilisée qu'une fois). */
export function autoMap(entity: Entity, headers: unknown[]): Mapping {
  const candidates: { field: string; col: number; score: number }[] = [];
  FIELDS[entity].forEach(f => headers.forEach((h, col) => {
    const score = Math.max(0, ...f.synonyms.map(s => scoreHeader(String(h ?? ''), s)));
    if (score > 0) candidates.push({ field: f.field, col, score });
  }));
  candidates.sort((a, b) => b.score - a.score || a.col - b.col);
  const mapping: Mapping = Object.fromEntries(FIELDS[entity].map(f => [f.field, null]));
  const used = new Set<number>();
  candidates.forEach(c => {
    if (mapping[c.field] !== null || used.has(c.col)) return;
    mapping[c.field] = c.col;
    used.add(c.col);
  });
  // « Nom et prénom » en une colonne rend inutiles les colonnes séparées, et inversement
  if (mapping.nomComplet !== null && mapping.nom !== null && mapping.prenom !== null) mapping.nomComplet = null;
  return mapping;
}

/** Ligne d'en-tête : la première des 10 premières lignes qui reconnaît le plus de champs. */
export function detectHeaderRow(entity: Entity, rows: unknown[][]): number {
  let best = 0, bestScore = -1;
  rows.slice(0, 10).forEach((r, i) => {
    const m = autoMap(entity, r);
    const score = Object.values(m).filter(v => v !== null).length;
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

/** Plages « date [hh:mm-hh:mm] » séparées par « ; » ou retour à la ligne. */
export function parseSlots(text: string): { slots: { date: string; start: string; end: string }[]; errors: string[] } {
  const slots: { date: string; start: string; end: string }[] = [];
  const errors: string[] = [];
  String(text || '').split(/[;\n]+/).map(s => s.trim()).filter(Boolean).forEach(part => {
    const d = part.match(/(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (!d) { errors.push(`Date illisible : « ${part} »`); return; }
    const date = d[1] ? `${d[1]}-${d[2]}-${d[3]}` : `${d[6]}-${d[5].padStart(2, '0')}-${d[4].padStart(2, '0')}`;
    const rest = part.replace(d[0], '');
    const t = rest.match(/(\d{1,2})[h:](\d{2})?\s*[-–à]\s*(\d{1,2})[h:](\d{2})?/i);
    if (!t) {
      if (rest.trim()) { errors.push(`Horaire illisible : « ${part} »`); return; }
      slots.push({ date, start: '00:00', end: '23:59' });
      return;
    }
    const hh = (h: string, m?: string) => `${h.padStart(2, '0')}:${(m || '00').padStart(2, '0')}`;
    const start = hh(t[1], t[2]), end = hh(t[3], t[4]);
    if (end <= start) { errors.push(`Plage incohérente : « ${part} »`); return; }
    slots.push({ date, start, end });
  });
  return { slots, errors };
}

const truthy = (v: unknown) => ['oui', 'o', 'x', '1', 'true', 'vrai', 'tt', 'yes', 'y'].includes(normValue(v));
const splitList = (v: unknown) => String(v ?? '').split(/[;,\n]+/).map(s => s.trim()).filter(Boolean);

export interface ImportRow {
  line: number; // numéro de ligne dans le fichier (1 = première ligne)
  status: 'nouveau' | 'identique' | 'mise_a_jour' | 'erreur' | 'doublon';
  record: Record<string, any>;
  matchId?: string | number;
  changes: string[];
  errors: string[];
}

export interface ImportPlan {
  entity: Entity;
  rows: ImportRow[];
  missingRequired: string[];
  counts: Record<ImportRow['status'], number>;
}

function readRecord(entity: Entity, row: unknown[], mapping: Mapping, exams: Exam[]): { record: Record<string, any>; errors: string[] } {
  const get = (f: string) => (mapping[f] === null || mapping[f] === undefined ? undefined : String(row[mapping[f]!] ?? '').trim());
  const errors: string[] = [];
  const rec: Record<string, any> = {};
  const nomComplet = get('nomComplet');
  if (nomComplet && !get('nom')) {
    // « DUPONT Marie-Claire » : mots en capitales = nom
    const words = nomComplet.split(/\s+/);
    const upper = words.filter(w => w === w.toUpperCase() && /[A-Z]/.test(w));
    rec.nom = (upper.length ? upper : words.slice(0, 1)).join(' ').toUpperCase();
    rec.prenom = words.filter(w => !(upper.length ? upper : words.slice(0, 1)).includes(w)).join(' ');
  }
  FIELDS[entity].forEach(({ field }) => {
    if (field === 'nomComplet') return;
    const v = get(field);
    if (v === undefined || v === '') return;
    rec[field] = v;
  });
  if (rec.nom) rec.nom = String(rec.nom).toUpperCase();

  if (entity === 'eleves') {
    if (rec.tt !== undefined) rec.tt = truthy(rec.tt);
    if (rec.sexe !== undefined) rec.sexe = /^(f|mme|fille)/i.test(rec.sexe) ? 'F' : 'M';
    if (rec.amenagements) { rec.labels = splitList(rec.amenagements).map(s => s.toUpperCase()); delete rec.amenagements; }
    if (rec.epreuves) {
      const ids: string[] = [];
      splitList(rec.epreuves).forEach(name => {
        const ex = exams.find(e => normValue(e.name) === normValue(name));
        if (!ex) errors.push(`Épreuve inconnue : « ${name} »`);
        else if (!ex.id) errors.push(`Épreuve « ${name} » sans identifiant (rechargez l'application)`);
        else ids.push(ex.id);
      });
      rec.epreuves = ids;
    }
  }
  if (entity === 'enseignants') {
    if (rec.civ !== undefined) rec.civ = /^(f|mme|madame)/i.test(rec.civ) ? 'Mme' : 'M.';
    if (rec.classes) rec.classes = splitList(rec.classes);
    if (rec.maxSurveillances !== undefined) {
      const n = Number(rec.maxSurveillances);
      if (!Number.isInteger(n) || n < 0) errors.push(`Maximum de surveillances invalide : « ${rec.maxSurveillances} »`);
      else rec.maxSurveillances = n;
    }
    (['disponibilites', 'indisponibilites'] as const).forEach(f => {
      if (!rec[f]) return;
      const { slots, errors: e } = parseSlots(rec[f]);
      errors.push(...e);
      rec[f === 'disponibilites' ? 'availabilitySlots' : 'unavailabilitySlots'] = slots;
      delete rec[f];
    });
  }
  if (entity === 'salles') {
    const n = Number(String(rec.capacite ?? '').replace(',', '.'));
    if (rec.capacite === undefined) { /* champ requis signalé plus bas */ }
    else if (!Number.isInteger(n) || n <= 0) errors.push(`Capacité invalide : « ${rec.capacite} »`);
    else rec.capacite = n;
    if (rec.nbSurv !== undefined) {
      const s = Number(rec.nbSurv);
      if (!Number.isInteger(s) || s < 1) errors.push(`Nombre de surveillants invalide : « ${rec.nbSurv} »`);
      else rec.nbSurv = s;
    }
    const type = normValue(rec.type);
    rec.isTT = type.includes('tiers') || type === 'tt';
    rec.isAmen = type.includes('amenag');
    rec.isSpecial = type.includes('special');
    delete rec.type;
    if (rec.accessible !== undefined) rec.accessible = truthy(rec.accessible);
  }
  FIELDS[entity].filter(f => f.required).forEach(f => {
    if (rec[f.field] === undefined || rec[f.field] === '') errors.push(`${f.label} manquant`);
  });
  return { record: rec, errors };
}

type AnyItem = Student | Teacher | Room;

function identity(entity: Entity, r: Record<string, any>): string {
  if (entity === 'salles') return normValue(r.nom);
  if (entity === 'enseignants') return `${normValue(r.nom)}|${normValue(r.prenom)}`;
  return `${normValue(r.nom)}|${normValue(r.prenom)}|${normValue(r.classe)}`;
}

function findExisting(entity: Entity, rec: Record<string, any>, existing: AnyItem[]): AnyItem | undefined {
  if (entity === 'eleves' && rec.ine) {
    const byIne = (existing as Student[]).find(s => s.ine === rec.ine || String(s.id) === rec.ine);
    if (byIne) return byIne;
  }
  if (entity === 'enseignants' && rec.id) {
    const byId = existing.find(t => String(t.id) === rec.id);
    if (byId) return byId;
  }
  const key = identity(entity, rec);
  const exact = existing.find(e => identity(entity, e as any) === key);
  if (exact) return exact;
  if (entity === 'eleves') {
    // Changement de classe : même nom et prénom, homonyme unique
    const same = (existing as Student[]).filter(s => normValue(s.nom) === normValue(rec.nom) && normValue(s.prenom) === normValue(rec.prenom));
    if (same.length === 1 && !rec.ine) return same[0];
  }
  return undefined;
}

const LABELS: Record<string, string> = Object.fromEntries(Object.values(FIELDS).flat().map(f => [f.field, f.label]));

export function buildImportPlan(entity: Entity, dataRows: unknown[][], mapping: Mapping, existing: AnyItem[], exams: Exam[] = [], firstLine = 2): ImportPlan {
  const missingRequired = FIELDS[entity]
    .filter(f => f.required && (mapping[f.field] ?? null) === null
      && !((f.field === 'nom' || f.field === 'prenom') && (mapping.nomComplet ?? null) !== null))
    .map(f => f.label);
  const seen = new Map<string, number>();
  const rows: ImportRow[] = dataRows.map((row, i) => {
    const line = firstLine + i;
    const { record, errors } = readRecord(entity, row, mapping, exams);
    if (errors.length) return { line, status: 'erreur', record, changes: [], errors };
    const key = entity === 'eleves' && record.ine ? `ine:${record.ine}` : identity(entity, record);
    if (seen.has(key)) return { line, status: 'doublon', record, changes: [], errors: [`Doublon de la ligne ${seen.get(key)}`] };
    seen.set(key, line);
    const match = findExisting(entity, record, existing);
    if (!match) return { line, status: 'nouveau', record, changes: [], errors: [] };
    const changes = Object.entries(record)
      .filter(([k, v]) => k !== 'ine' && k !== 'id' && JSON.stringify((match as any)[k] ?? null) !== JSON.stringify(v))
      .map(([k, v]) => `${LABELS[k] || k} : ${(match as any)[k] ?? '∅'} → ${Array.isArray(v) ? v.map(x => (typeof x === 'object' ? `${x.date} ${x.start}-${x.end}` : x)).join(', ') : v}`);
    return { line, status: changes.length ? 'mise_a_jour' : 'identique', record, matchId: match.id, changes, errors: [] };
  });
  const counts = { nouveau: 0, identique: 0, mise_a_jour: 0, erreur: 0, doublon: 0 };
  rows.forEach(r => counts[r.status]++);
  return { entity, rows, missingRequired, counts };
}

let seq = 0;
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `id-${Date.now()}-${++seq}`);

/** Applique un plan d'import. Aucune suppression ; les existants ne sont modifiés que si `update`. */
export function applyImportPlan<T extends AnyItem>(entity: Entity, existing: T[], plan: ImportPlan, update: boolean): { items: T[]; added: number; updated: number; skipped: number } {
  const items = existing.map(e => ({ ...e }));
  let added = 0, updated = 0, skipped = 0;
  plan.rows.forEach(r => {
    if (r.status === 'nouveau') {
      items.push(createItem(entity, r.record) as T);
      added++;
    } else if (r.status === 'mise_a_jour' && update) {
      const i = items.findIndex(e => e.id === r.matchId);
      if (i >= 0) { items[i] = { ...items[i], ...r.record, id: items[i].id }; updated++; }
    } else skipped++;
  });
  return { items, added, updated, skipped };
}

function createItem(entity: Entity, rec: Record<string, any>): AnyItem {
  if (entity === 'eleves') {
    return {
      ...rec, id: rec.ine || newId(), nom: rec.nom, prenom: rec.prenom || '', classe: rec.classe || 'Non classé', sexe: rec.sexe || 'M',
      tt: !!rec.tt, labels: [...(rec.labels || []), ...(rec.tt ? ['TTEMPS'] : [])].filter((v, i, a) => a.indexOf(v) === i),
      grades: {},
    } as Student;
  }
  if (entity === 'enseignants') {
    return {
      id: rec.id || newId(), civ: rec.civ || 'M.', nom: rec.nom, prenom: rec.prenom || '', matiere: rec.matiere || 'Divers',
      noHSE: false, availability: 'full', availabilitySlots: [], ...rec,
    } as Teacher;
  }
  return { id: newId(), nom: rec.nom, capacite: rec.capacite, isTT: !!rec.isTT, isAmen: !!rec.isAmen, ...rec } as Room;
}

/** Modèles téléchargeables : en-têtes et une ligne d'exemple. */
export const TEMPLATES: Record<Entity, string[][]> = {
  eleves: [
    ['INE', 'Nom', 'Prénom', 'Classe', 'Sexe', 'Tiers-temps', 'Spécialité 1', 'Spécialité 2', 'Épreuves', 'Aménagements', 'Accompagnateur'],
    ['123456789AB', 'DUPONT', 'Marie', 'TG1', 'F', 'non', 'MATHS', 'PC', '', '', ''],
  ],
  enseignants: [
    ['Identifiant', 'Civilité', 'Nom', 'Prénom', 'Discipline', 'Classes', 'Disponibilités', 'Indisponibilités', 'Max surveillances', 'Fonctions', 'E-mail'],
    ['P001', 'Mme', 'MARTIN', 'Claire', 'Lettres', '1G1;1G2', '', '2026-05-11 14:00-17:00', '6', 'Professeure principale 1G1', ''],
  ],
  salles: [
    ['Salle', 'Capacité', 'Type', 'Surveillants', 'Accessibilité', 'Contraintes'],
    ['101', '24', 'standard', '1', 'oui', ''],
    ['CDI', '8', 'tiers-temps', '1', 'oui', 'Ordinateurs disponibles'],
  ],
};
