import React from 'react';
import { DB } from '../../types';

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function OralConfig({ db }: SectionProps) { 
  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="text-[10px] font-black text-slate-300 uppercase tracking-[0.2em] mb-2 scale-90">Module en développement</div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Config Épreuve Orale</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto">Ce module permettra de gérer les jurys et les ordres de passage pour l'épreuve orale du DNB.</p>
    </div>
  ); 
}

export function SecretariatOrga({ db }: SectionProps) { 
  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="text-[10px] font-black text-indigo-300 uppercase tracking-[0.2em] mb-2 scale-90">Secrétariat Administratif</div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Pochettes d'Organisation</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto">Génération automatique des documents de pilotage pour le chef de centre.</p>
    </div>
  ); 
}

export function SecretariatAffichages({ db }: SectionProps) { 
  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="text-[10px] font-black text-rose-300 uppercase tracking-[0.2em] mb-2 scale-90">Information Candidats</div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Affichages Réglementaires</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto">Listes d'appel, plans de salle et consignes de sécurité pour les couloirs.</p>
    </div>
  ); 
}

export function SecretariatMatieres({ db }: SectionProps) { 
  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="text-[10px] font-black text-amber-300 uppercase tracking-[0.2em] mb-2 scale-90">Pilotage Disciplinaire</div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Pochettes Matières</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto">Préparation des enveloppes contenant les sujets et copies pour chaque épreuve.</p>
    </div>
  ); 
}

export function SecretariatLots({ db }: SectionProps) { 
  return (
    <div className="bg-white p-12 rounded-[2.5rem] shadow-sm border border-slate-100 text-center animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="text-[10px] font-black text-emerald-300 uppercase tracking-[0.2em] mb-2 scale-90">Gestion de la Correcton</div>
      <h3 className="text-xl font-bold text-slate-800 tracking-tight">Lots de Copies</h3>
      <p className="text-slate-400 text-sm mt-2 max-w-sm mx-auto">Préparation des lots anonymés pour la distribution aux correcteurs.</p>
    </div>
  ); 
}
