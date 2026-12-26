import React from 'react';
import { DB, Room } from '../../types';
import { NIVEAUX, NIVEAU_LABELS, Niveau, candidateWindows, isAmenage, levelOf } from '../../domain/enrollment';
import { DEFAULT_PAP_THRESHOLD, roomsForLevel } from '../../domain/distribution';

interface Props { db: DB; updateDb: (updater: (prev: DB) => DB) => void; locked?: boolean }

/**
 * Choix des salles par niveau (3e, 1re, Terminale), des salles réservées aux élèves à
 * aménagements, et du seuil à partir duquel ces élèves composent à part.
 */
export function RoomLevels({ db, updateDb, locked }: Props) {
  const seuil = db.config.papSeuilSalle ?? DEFAULT_PAP_THRESHOLD;
  const rooms = [...db.rooms].filter(r => !r.isSpecial).sort((a, b) => String(a.nom).localeCompare(String(b.nom), 'fr', { numeric: true }));
  const special = db.rooms.filter(r => r.isSpecial);

  const setRoom = (id: Room['id'], patch: Partial<Room>) =>
    updateDb(prev => ({ ...prev, rooms: prev.rooms.map(r => (r.id === id ? { ...r, ...patch } : r)) }));
  const toggleLevel = (r: Room, l: Niveau) => {
    const cur = r.niveaux || [];
    setRoom(r.id, { niveaux: cur.includes(l) ? cur.filter(x => x !== l) : [...cur, l] });
  };

  const candidats = db.students.filter(s => db.exams.some(e => candidateWindows(s, e).length));
  const stats = NIVEAUX.map(l => {
    const list = candidats.filter(s => levelOf(s.classe) === l);
    const salles = roomsForLevel(db.rooms, l);
    const amen = list.filter(isAmenage).length;
    const places = salles.filter(r => !(r.isAmen || r.isTT)).reduce((a, r) => a + r.capacite, 0);
    const placesAmen = salles.filter(r => r.isAmen || r.isTT).reduce((a, r) => a + r.capacite, 0);
    return { l, n: list.length, amen, separe: amen >= seuil, salles, places, placesAmen };
  }).filter(x => x.n > 0);
  const anyChoice = db.rooms.some(r => (r.niveaux || []).length);

  return (
    <section className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-3">
        <h3 className="text-lg font-semibold text-slate-800">Salles par niveau</h3>
        <label className="text-sm text-slate-700 flex items-center gap-2">
          Salle séparée pour les élèves à aménagements à partir de
          <input type="number" min={1} disabled={locked} value={seuil} aria-label="Seuil de salle séparée"
            onChange={e => updateDb(prev => ({ ...prev, config: { ...prev.config, papSeuilSalle: Math.max(1, Number(e.target.value) || 1) } }))}
            className="w-16 border border-slate-300 rounded px-2 py-1" />
          élèves par niveau
        </label>
        <label className="text-sm text-slate-700 flex items-center gap-2">
          <input type="checkbox" disabled={locked} checked={!!db.config.classesSeparees} aria-label="Ne pas mélanger les classes"
            onChange={e => updateDb(prev => ({ ...prev, config: { ...prev.config, classesSeparees: e.target.checked } }))} />
          Ne pas mélanger les classes (une seule classe par salle)
        </label>
      </div>
      <p className="text-sm text-slate-600">
        Cochez les salles de chaque niveau : la répartition automatique n'utilise que ces salles et ne mélange jamais deux niveaux au même moment.
        Les salles « aménagées » accueillent en priorité les élèves à aménagements (PAP, PPS, tiers-temps, ordinateur…) lorsqu'ils sont au moins {seuil} dans le niveau.
        {db.config.classesSeparees && <> Classes séparées : chaque salle ne reçoit qu'une classe (la salle séparée des aménagements regroupe plusieurs classes) ; s'il manque des salles, une classe est complétée avec une autre et la salle est signalée.</>}
        {!anyChoice && <strong> Aucune salle n'est encore choisie : toutes les salles sont utilisables par tous les niveaux.</strong>}
      </p>

      {stats.length > 0 && (
        <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
          {stats.map(x => {
            const short = x.n - (x.separe ? x.amen : 0) > x.places;
            return (
              <div key={x.l} className={`border rounded-md p-3 text-sm ${short ? 'border-rose-300 bg-rose-50' : 'border-slate-200'}`}>
                <div className="font-semibold text-slate-800">{NIVEAU_LABELS[x.l]} : {x.n} candidats</div>
                <div className="text-slate-600">{x.salles.length} salle(s), {x.places} places{x.placesAmen ? ` + ${x.placesAmen} aménagées` : ''}</div>
                <div className="text-slate-600">{x.amen} élève(s) à aménagements : {x.separe ? 'salle séparée' : 'avec leur classe'}</div>
                {short && <div className="text-rose-700 font-semibold mt-1">Places insuffisantes : ajoutez une salle à ce niveau.</div>}
                {x.separe && !x.placesAmen && <div className="text-amber-700 mt-1">Aucune salle aménagée cochée : une salle du niveau sera réservée aux élèves à aménagements.</div>}
              </div>
            );
          })}
        </div>
      )}

      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="text-left text-slate-500 border-b border-slate-300">
              <th className="py-2 pr-3 font-medium">Salle</th>
              <th className="py-2 pr-3 font-medium">Places</th>
              <th className="py-2 pr-3 font-medium">Surveillants</th>
              {NIVEAUX.map(l => <th key={l} className="py-2 px-3 font-medium text-center">{NIVEAU_LABELS[l]}</th>)}
              <th className="py-2 px-3 font-medium text-center">Salle aménagée</th>
            </tr>
          </thead>
          <tbody>
            {rooms.map(r => (
              <tr key={r.id} className="border-b border-slate-100">
                <td className="py-1.5 pr-3 font-medium text-slate-800">{r.nom}</td>
                <td className="py-1.5 pr-3">{r.capacite}</td>
                <td className="py-1.5 pr-3">
                  <input type="number" min={1} disabled={locked} aria-label={`Surveillants ${r.nom}`} value={r.nbSurv || db.config.nbSurv || 2}
                    onChange={e => setRoom(r.id, { nbSurv: Math.max(1, Number(e.target.value) || 1) })} className="w-14 border border-slate-300 rounded px-2 py-0.5" />
                </td>
                {NIVEAUX.map(l => (
                  <td key={l} className="py-1.5 px-3 text-center">
                    <input type="checkbox" disabled={locked} aria-label={`${r.nom} : ${NIVEAU_LABELS[l]}`} checked={(r.niveaux || []).includes(l)} onChange={() => toggleLevel(r, l)} />
                  </td>
                ))}
                <td className="py-1.5 px-3 text-center">
                  <input type="checkbox" disabled={locked} aria-label={`${r.nom} : salle aménagée`} checked={!!(r.isAmen || r.isTT)} onChange={e => setRoom(r.id, { isAmen: e.target.checked, isTT: false })} />
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {special.length > 0 && <p className="text-xs text-slate-500">Salles réservées aux épreuves à salle imposée (non utilisées par la répartition automatique) : {special.map(r => r.nom).join(', ')}.</p>}
    </section>
  );
}
