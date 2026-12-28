/**
 * Import robuste des élèves (un import par niveau : 3e, 1re, Terminale), des enseignants et de la
 * liste de l'oral de stage (CSV / XLSX). Les salles ne s'importent pas : elles se créent à la main.
 *
 * Étapes : lecture → détection de la ligne d'en-tête → correspondance des colonnes
 * (automatique, modifiable) → validation → détection des doublons (fichier et base)
 * → aperçu → application. L'application n'efface jamais rien : elle ajoute les nouveaux
 * enregistrements et, si demandé, complète les existants avec les champs non vides.
 */
import { Exam, Room, StageCandidate, Student, Teacher, WeeklySlot } from '../types';
import { Niveau, NIVEAU_LABELS, levelOf } from './enrollment';

export type Entity = 'eleves' | 'enseignants' | 'stage';

export interface FieldDef { field: string; label: string; synonyms: string[]; required?: boolean; help?: string; tleOnly?: boolean }

export const FIELDS: Record<Entity, FieldDef[]> = {
  eleves: [
    { field: 'nom', label: 'Nom', synonyms: ['nom', 'nom de famille', 'nom eleve', 'last name', 'name'], required: true },
    { field: 'prenom', label: 'Prénom', synonyms: ['prenom', 'prenom eleve', 'first name', 'prenoms'], required: true },
    { field: 'nomComplet', label: 'Nom et prénom (une colonne)', synonyms: ['eleve', 'nom prenom', 'nom et prenom', 'candidat', 'nom complet'], help: 'Format Pronote « NOM Prénom »' },
    { field: 'dateNaissance', label: 'Né(e) le', synonyms: ['ne e le', 'ne le', 'nee le', 'date de naissance', 'naissance', 'date naissance', 'ne e'], help: 'JJ/MM/AAAA' },
    { field: 'classe', label: 'Classe', synonyms: ['classe', 'division', 'classe eleve', 'groupe classe'], required: true },
    { field: 'pap', label: 'PAP (oui/non)', synonyms: ['pap', 'pap oui non', 'pap pps', 'plan d accompagnement personnalise'], help: 'oui / non' },
    { field: 'specialty1', label: 'Spécialité 1 (suivie)', synonyms: ['specialite 1', 'spe 1', 'specialite1', 'enseignement de specialite 1', 'spe1'], tleOnly: true },
    { field: 'specialty2', label: 'Spécialité 2 (suivie)', synonyms: ['specialite 2', 'spe 2', 'specialite2', 'enseignement de specialite 2', 'spe2'], tleOnly: true },
    { field: 'specialtyChoice1', label: 'Choix Spécialité 1', synonyms: ['choix specialite 1', 'choix spe 1', 'choix specialite1', 'choix spe1'], tleOnly: true },
    { field: 'specialtyChoice2', label: 'Choix Spécialité 2', synonyms: ['choix specialite 2', 'choix spe 2', 'choix specialite2', 'choix spe2'], tleOnly: true },
    { field: 'tt', label: 'Tiers-temps (facultatif)', synonyms: ['tiers temps', 'tt', 'temps majore', '1 3 temps'] },
    { field: 'ine', label: 'Identifiant INE (facultatif)', synonyms: ['ine', 'identifiant', 'numero eleve', 'n eleve', 'id eleve', 'numero national'] },
    { field: 'sexe', label: 'Sexe (facultatif)', synonyms: ['sexe', 'genre'] },
    { field: 'amenagements', label: 'Autres aménagements (facultatif)', synonyms: ['amenagements', 'amenagement', 'besoins particuliers'], help: 'Codes séparés par « ; » (ORDI, AESH…)' },
  ],
  enseignants: [
    { field: 'civ', label: 'Civilité', synonyms: ['civilite', 'civ', 'titre'] },
    { field: 'nom', label: 'Nom', synonyms: ['nom', 'nom de famille', 'last name', 'name'], required: true },
    { field: 'prenom', label: 'Prénom', synonyms: ['prenom', 'first name'] },
    { field: 'nomComplet', label: 'Nom et prénom (une colonne)', synonyms: ['professeur', 'enseignant', 'nom prenom', 'nom et prenom'] },
    { field: 'matiere', label: 'Discipline', synonyms: ['discipline', 'disciplines', 'matiere', 'matieres', 'subject'], required: true },
    { field: 'indisponibilites', label: 'Indisponibilités de surveillance', synonyms: ['indisponibilites de surveillance', 'indisponibilites', 'indisponibilite', 'absences', 'indispo'], help: '« lundi matin ; mardi 14:00-17:00 ; 18/05/2026 08:00-12:00 »' },
    { field: 'id', label: 'Identifiant (facultatif)', synonyms: ['identifiant', 'id', 'matricule'] },
    { field: 'classes', label: 'Classes enseignées (facultatif)', synonyms: ['classes', 'classes enseignees', 'groupes'], help: 'Séparées par « ; »' },
    { field: 'maxSurveillances', label: 'Maximum de surveillances (facultatif)', synonyms: ['max surveillances', 'maximum surveillances', 'nb max', 'maximum'] },
    { field: 'teachingHours', label: "Heures d'enseignement / semaine (facultatif)", synonyms: ['heures d enseignement', 'heures enseignement', 'heures de cours', 'obligation de service'] },
    { field: 'email', label: 'E-mail (facultatif)', synonyms: ['email', 'e mail', 'courriel', 'mail'] },
  ],
  stage: [
    { field: 'nom', label: 'Nom', synonyms: ['nom', 'nom de famille', 'nom eleve', 'name'], required: true },
    { field: 'prenom', label: 'Prénom', synonyms: ['prenom', 'prenom eleve', 'prenoms'], required: true },
    { field: 'nomComplet', label: 'Nom et prénom (une colonne)', synonyms: ['eleve', 'nom prenom', 'nom et prenom', 'candidat'] },
    { field: 'classe', label: 'Classe', synonyms: ['classe', 'division'], required: true, help: 'classe de 3e (l\'oral de stage concerne les 3e)' },
    { field: 'intitule', label: 'Intitulé du stage', synonyms: ['intitule du stage', 'intitule', 'stage', 'sujet', 'theme', 'entreprise', 'lieu de stage', 'structure d accueil'], required: true },
    { field: 'dateNaissance', label: 'Né(e) le (facultatif)', synonyms: ['ne e le', 'ne le', 'nee le', 'date de naissance', 'naissance'] },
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

/** Champs proposés : les spécialités ne concernent que la Terminale. */
export function fieldsFor(entity: Entity, niveau?: Niveau): FieldDef[] {
  return FIELDS[entity].filter(f => !f.tleOnly || !niveau || niveau === 'Tle');
}

/** Correspondance automatique des colonnes (chaque colonne n'est utilisée qu'une fois). */
export function autoMap(entity: Entity, headers: unknown[], niveau?: Niveau): Mapping {
  const candidates: { field: string; col: number; score: number }[] = [];
  fieldsFor(entity, niveau).forEach(f => headers.forEach((h, col) => {
    const score = Math.max(0, ...f.synonyms.map(s => scoreHeader(String(h ?? ''), s)));
    if (score > 0) candidates.push({ field: f.field, col, score });
  }));
  candidates.sort((a, b) => b.score - a.score || a.col - b.col);
  const mapping: Mapping = Object.fromEntries(fieldsFor(entity, niveau).map(f => [f.field, null]));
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
export function detectHeaderRow(entity: Entity, rows: unknown[][], niveau?: Niveau): number {
  let best = 0, bestScore = -1;
  rows.slice(0, 10).forEach((r, i) => {
    const m = autoMap(entity, r, niveau);
    const score = Object.values(m).filter(v => v !== null).length;
    if (score > bestScore) { best = i; bestScore = score; }
  });
  return best;
}

const WEEKDAY_WORDS: [RegExp, number][] = [
  [/\blun(di)?\b/i, 1], [/\bmar(di)?\b/i, 2], [/\bmer(credi)?\b/i, 3], [/\bjeu(di)?\b/i, 4],
  [/\bven(dredi)?\b/i, 5], [/\bsam(edi)?\b/i, 6], [/\bdim(anche)?\b/i, 0],
];
/** Demi-journées : matin 07:00-12:30, après-midi 12:30-19:00. */
const HALF_DAYS: [RegExp, string, string][] = [
  [/\bmatin(ee)?s?\b|\bmatinée\b/i, '07:00', '12:30'],
  [/apr[eè]s[\s-]?midi|\baprem\b|\bpm\b/i, '12:30', '19:00'],
];

/** Date « JJ/MM/AAAA », « AAAA-MM-JJ », « JJ.MM.AA »… ou numéro de série Excel → AAAA-MM-JJ. */
export function parseDateFr(v: unknown): string | null {
  const t = String(v ?? '').trim();
  if (!t) return null;
  if (/^\d{4,5}(\.\d+)?$/.test(t)) {
    // Numéro de série Excel (jours depuis le 30/12/1899)
    const d = new Date(Date.UTC(1899, 11, 30) + Math.floor(Number(t)) * 86400000);
    return d.toISOString().slice(0, 10);
  }
  let m = t.match(/^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})/);
  if (m) return valid(+m[1], +m[2], +m[3]);
  m = t.match(/^(\d{1,2})[-/. ](\d{1,2})[-/. ](\d{2,4})/);
  if (m) {
    let y = +m[3];
    if (y < 100) y += y > (new Date().getFullYear() % 100) ? 1900 : 2000;
    return valid(y, +m[2], +m[1]);
  }
  return null;
  function valid(y: number, mo: number, d: number) {
    if (mo < 1 || mo > 12 || d < 1 || d > 31) return null;
    return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  }
}

export const frDateShort = (iso?: string) => (iso && /^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : iso || '');

/**
 * Plages séparées par « ; », « , », « et » ou retour à la ligne :
 *  - datées : « 18/05/2026 08:00-12:00 », « 2026-05-19 », « 19/05/2026 matin » ;
 *  - récurrentes : « lundi », « mardi matin », « jeudi après-midi », « vendredi 14h-17h ».
 */
export function parseSlots(text: string): { slots: { date: string; start: string; end: string }[]; weekly: WeeklySlot[]; errors: string[] } {
  const slots: { date: string; start: string; end: string }[] = [];
  const weekly: WeeklySlot[] = [];
  const errors: string[] = [];
  const hh = (h: string, m?: string) => `${h.padStart(2, '0')}:${(m || '00').padStart(2, '0')}`;
  String(text || '').split(/[;\n,]+|\s+et\s+/i).map(s => s.trim()).filter(Boolean).forEach(part => {
    const d = part.match(/(\d{4})-(\d{2})-(\d{2})|(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    const rest = d ? part.replace(d[0], '') : part;
    const t = rest.match(/(\d{1,2})[h:](\d{2})?\s*[-–à]\s*(\d{1,2})[h:]?(\d{2})?/i);
    let range: [string, string] | null = null;
    if (t) {
      range = [hh(t[1], t[2]), hh(t[3], t[4])];
      if (range[1] <= range[0]) { errors.push(`Plage incohérente : « ${part} »`); return; }
    } else {
      const half = HALF_DAYS.find(([re]) => re.test(rest));
      if (half) range = [half[1], half[2]];
      else if (/journ[ée]e/i.test(rest)) range = ['00:00', '23:59'];
    }
    if (d) {
      const date = d[1] ? `${d[1]}-${d[2]}-${d[3]}` : `${d[6]}-${d[5].padStart(2, '0')}-${d[4].padStart(2, '0')}`;
      if (!range && rest.replace(/[^a-z0-9]/gi, '').length && !/journ/i.test(rest)) { errors.push(`Horaire illisible : « ${part} »`); return; }
      slots.push({ date, start: range ? range[0] : '00:00', end: range ? range[1] : '23:59' });
      return;
    }
    const wd = WEEKDAY_WORDS.find(([re]) => re.test(rest));
    if (wd) {
      weekly.push({ weekday: wd[1], start: range ? range[0] : '00:00', end: range ? range[1] : '23:59' });
      return;
    }
    errors.push(`Date ou jour illisible : « ${part} »`);
  });
  return { slots, weekly, errors };
}

const WEEKDAY_NAMES = ['dimanche', 'lundi', 'mardi', 'mercredi', 'jeudi', 'vendredi', 'samedi'];

/** Plage horaire lisible et relisible par `parseSlots` : rien (journée), « matin », « après-midi » ou « 14:00-17:00 ». */
function rangeText(start: string, end: string): string {
  if (start === '00:00' && end >= '23:59') return '';
  const half = HALF_DAYS.find(([, a, b]) => a === start && b === end);
  if (half) return half === HALF_DAYS[0] ? ' matin' : ' après-midi';
  return ` ${start}-${end}`;
}

/**
 * Texte des indisponibilités d'un enseignant, dans le format de l'import
 * (« lundi matin ; 19/05/2026 14:00-17:00 »). `parseSlots` relit exactement ce texte.
 */
export function formatSlots(t: { unavailabilitySlots?: { date: string; start: string; end: string }[]; weeklyUnavailability?: WeeklySlot[] }): string {
  const weekly = [...(t.weeklyUnavailability || [])].sort((a, b) => ((a.weekday + 6) % 7) - ((b.weekday + 6) % 7) || a.start.localeCompare(b.start))
    .map(w => `${WEEKDAY_NAMES[w.weekday] ?? ''}${rangeText(w.start, w.end)}`);
  const dated = [...(t.unavailabilitySlots || [])].sort((a, b) => a.date.localeCompare(b.date) || a.start.localeCompare(b.start))
    .map(u => { const [y, m, d] = u.date.split('-'); return `${d}/${m}/${y}${rangeText(u.start, u.end)}`; });
  return [...weekly, ...dated].join(' ; ');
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

function readRecord(entity: Entity, row: unknown[], mapping: Mapping, exams: Exam[], niveau?: Niveau): { record: Record<string, any>; errors: string[] } {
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
  fieldsFor(entity, niveau).forEach(({ field }) => {
    if (field === 'nomComplet') return;
    const v = get(field);
    if (v === undefined || v === '') return;
    rec[field] = v;
  });
  if (rec.nom) rec.nom = String(rec.nom).toUpperCase();

  if ((entity === 'eleves' || entity === 'stage') && rec.dateNaissance !== undefined) {
    const iso = parseDateFr(rec.dateNaissance);
    if (!iso) errors.push(`Date de naissance illisible : « ${rec.dateNaissance} »`);
    else rec.dateNaissance = iso;
  }
  if (entity === 'stage' && rec.classe !== undefined && levelOf(rec.classe) !== '3e') {
    errors.push(`La classe « ${rec.classe} » n'est pas une classe de 3e : l'oral de stage concerne les élèves de 3e`);
  }
  if (entity === 'eleves') {
    if (rec.pap !== undefined) rec.pap = truthy(rec.pap);
    if (niveau && rec.classe !== undefined && levelOf(rec.classe) !== niveau) {
      errors.push(`La classe « ${rec.classe} » n'est pas une classe de ${NIVEAU_LABELS[niveau]} (import réservé à ce niveau)`);
    }
    if (rec.specialty1) rec.specialty1 = String(rec.specialty1).trim().toUpperCase();
    if (rec.specialty2) rec.specialty2 = String(rec.specialty2).trim().toUpperCase();
    if (rec.specialtyChoice1) rec.specialtyChoice1 = String(rec.specialtyChoice1).trim().toUpperCase();
    if (rec.specialtyChoice2) rec.specialtyChoice2 = String(rec.specialtyChoice2).trim().toUpperCase();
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
    if (rec.teachingHours !== undefined) {
      const n = Number(String(rec.teachingHours).replace(',', '.'));
      if (!Number.isFinite(n) || n < 0 || n > 60) errors.push(`Heures d'enseignement invalides : « ${rec.teachingHours} »`);
      else rec.teachingHours = n;
    }
    if (rec.indisponibilites) {
      const { slots, weekly, errors: e } = parseSlots(rec.indisponibilites);
      errors.push(...e);
      rec.unavailabilitySlots = slots;
      rec.weeklyUnavailability = weekly;
      delete rec.indisponibilites;
    }
  }
  fieldsFor(entity, niveau).filter(f => f.required).forEach(f => {
    if (rec[f.field] === undefined || rec[f.field] === '') errors.push(`${f.label} manquant`);
  });
  return { record: rec, errors };
}

type AnyItem = Student | Teacher | StageCandidate;

function identity(entity: Entity, r: Record<string, any>): string {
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

const LABELS: Record<string, string> = {
  ...Object.fromEntries(Object.values(FIELDS).flat().map(f => [f.field, f.label])),
  unavailabilitySlots: 'Indisponibilités datées', weeklyUnavailability: 'Indisponibilités récurrentes',
};
const DAYS = ['dim.', 'lun.', 'mar.', 'mer.', 'jeu.', 'ven.', 'sam.'];
const fmtVal = (v: any): string => {
  if (v === undefined || v === null || v === '') return '∅';
  if (typeof v === 'boolean') return v ? 'oui' : 'non';
  if (Array.isArray(v)) return v.map(x => (typeof x === 'object' ? `${x.date || DAYS[x.weekday] || ''} ${x.start}-${x.end}` : x)).join(', ') || '∅';
  return String(v);
};

export function buildImportPlan(entity: Entity, dataRows: unknown[][], mapping: Mapping, existing: AnyItem[], exams: Exam[] = [], firstLine = 2, niveau?: Niveau): ImportPlan {
  const missingRequired = fieldsFor(entity, niveau)
    .filter(f => f.required && (mapping[f.field] ?? null) === null
      && !((f.field === 'nom' || f.field === 'prenom') && (mapping.nomComplet ?? null) !== null))
    .map(f => f.label);
  const seen = new Map<string, number>();
  const rows: ImportRow[] = dataRows.map((row, i) => {
    const line = firstLine + i;
    const { record, errors } = readRecord(entity, row, mapping, exams, niveau);
    if (errors.length) return { line, status: 'erreur', record, changes: [], errors };
    const key = entity === 'eleves' && record.ine ? `ine:${record.ine}` : identity(entity, record);
    if (seen.has(key)) return { line, status: 'doublon', record, changes: [], errors: [`Doublon de la ligne ${seen.get(key)}`] };
    seen.set(key, line);
    const match = findExisting(entity, record, existing);
    if (!match) return { line, status: 'nouveau', record, changes: [], errors: [] };
    const current = (k: string) => (k === 'pap' ? ((match as Student).labels || []).includes('PAP') : (match as any)[k]);
    const changes = Object.entries(record)
      .filter(([k, v]) => k !== 'ine' && k !== 'id' && JSON.stringify(current(k) ?? (k === 'pap' ? false : null)) !== JSON.stringify(v))
      .map(([k, v]) => `${LABELS[k] || k} : ${fmtVal(current(k))} → ${fmtVal(v)}`);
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
      if (i >= 0) { items[i] = mergeItem(entity, items[i], r.record) as T; updated++; }
    } else skipped++;
  });
  return { items, added, updated, skipped };
}

function createItem(entity: Entity, rec: Record<string, any>): AnyItem {
  if (entity === 'eleves') {
    const { pap, ...rest } = rec;
    return {
      ...rest, id: rec.ine || newId(), nom: rec.nom, prenom: rec.prenom || '', classe: rec.classe || 'Non classé', sexe: rec.sexe || '',
      tt: !!rec.tt, labels: [...(rec.labels || []), ...(rec.tt ? ['TTEMPS'] : []), ...(pap ? ['PAP'] : [])].filter((v, i, a) => a.indexOf(v) === i),
      grades: {},
    } as Student;
  }
  if (entity === 'stage') {
    return { id: newId(), nom: rec.nom, prenom: rec.prenom || '', classe: rec.classe || '', intitule: rec.intitule || '', dateNaissance: rec.dateNaissance } as StageCandidate;
  }
  if (entity === 'enseignants') {
    return {
      id: rec.id || newId(), civ: rec.civ || 'M.', nom: rec.nom, prenom: rec.prenom || '', matiere: rec.matiere || 'Divers',
      noHSE: false, availability: 'full', availabilitySlots: [], ...rec,
    } as Teacher;
  }
  throw new Error(`Type d'import inconnu : ${entity}`);
}

/** Fusion d'une mise à jour : la colonne PAP (oui/non) ajoute ou retire l'aménagement « PAP ». */
function mergeItem(entity: Entity, item: AnyItem, rec: Record<string, any>): AnyItem {
  if (entity !== 'eleves') return { ...item, ...rec, id: item.id } as AnyItem;
  const { pap, labels: newLabels, ...rest } = rec;
  let labels = [...new Set([...(((item as Student).labels) || []), ...(newLabels || [])])];
  if (pap === true && !labels.includes('PAP')) labels.push('PAP');
  if (pap === false) labels = labels.filter(l => l !== 'PAP');
  if (rest.tt === true && !labels.includes('TTEMPS')) labels.push('TTEMPS');
  if (rest.tt === false) labels = labels.filter(l => l !== 'TTEMPS');
  return { ...item, ...rest, labels, id: item.id } as Student;
}

/** Modèles téléchargeables : en-têtes et une ligne d'exemple. */
export function templateFor(entity: Entity, niveau?: Niveau): string[][] {
  if (entity === 'eleves') {
    const tle = niveau === 'Tle';
    const head = ['Nom', 'Prénom', 'Né(e) le', 'Classe', 'PAP', ...(tle ? ['Spécialité 1', 'Spécialité 2', 'Choix Spécialité 1', 'Choix Spécialité 2'] : [])];
    const classe = niveau === '3e' ? '3A' : niveau === '1re' ? '1G1' : niveau === 'Tle' ? 'TG1' : '2A';
    return [head, ['DUPONT', 'Marie', '14/05/2009', classe, 'non', ...(tle ? ['MATHS', 'PC', 'MATHS', 'PC'] : [])]];
  }
  if (entity === 'enseignants') {
    return [
      ['Civilité', 'Nom', 'Prénom', 'Discipline', 'Indisponibilités de surveillance'],
      ['Mme', 'MARTIN', 'Claire', 'Lettres modernes', 'lundi matin ; 19/05/2026 14:00-17:00'],
    ];
  }
  return [['Nom', 'Prénom', 'Classe', 'Intitulé du stage'], ['DUPONT', 'Marie', '3A', 'Cabinet d\'architecte – découverte du métier']];
}
