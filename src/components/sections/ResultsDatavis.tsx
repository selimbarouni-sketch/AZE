import React, { useMemo } from 'react';
import { DB } from '../../types';
import { 
  Chart as ChartJS, 
  CategoryScale, 
  LinearScale, 
  BarElement, 
  Title, 
  Tooltip, 
  Legend, 
  PointElement, 
  LineElement,
  ArcElement
} from 'chart.js';
import { Bar, Pie, Line } from 'react-chartjs-2';
import { BarChart as LucideBarChart, PieChart, LineChart, TrendingUp, Users, Award } from 'lucide-react';
import { getNoteHGEMC } from '../../lib/utils';

ChartJS.register(
  CategoryScale,
  LinearScale,
  BarElement,
  PointElement,
  LineElement,
  ArcElement,
  Title,
  Tooltip,
  Legend
);

interface SectionProps {
  db: DB;
  updateDb: (updater: (prev: DB) => DB) => void;
}

export function ResultsDatavis({ db }: SectionProps) {
  const classes = useMemo(() => {
    return [...new Set(db.students.map(s => s.classe).filter(Boolean))].sort();
  }, [db.students]);

  const classAveragesData = useMemo(() => {
    const rawData = classes.map(cls => {
      const classStudents = db.students.filter(s => s.classe === cls);
      let totalMoy = 0;
      let count = 0;

      classStudents.forEach(s => {
        const g = s.grades || {};
        const nHG = getNoteHGEMC(s, !!db.config.splitHGEMC);
        
        let sc = 0, cSci = 0;
        if(g.svt != null) { sc += Number(g.svt); cSci++; }
        if(g.pc != null) { sc += Number(g.pc); cSci++; }
        if(g.tech != null) { sc += Number(g.tech); cSci++; }
        const moySci = cSci > 0 ? (sc / cSci) : null;

        const relevantGrades = [g.fr, g.math, nHG, moySci].filter(v => v !== null && v !== undefined);
        if (relevantGrades.length > 0) {
          totalMoy += (relevantGrades.reduce((a,b) => Number(a) + Number(b), 0) / relevantGrades.length);
          count++;
        }
      });

      return {
        label: cls,
        average: count > 0 ? totalMoy / count : 0
      };
    });

    return {
      labels: rawData.map(d => d.label),
      datasets: [
        {
          label: 'Moyenne Générale DNB Blanc',
          data: rawData.map(d => d.average),
          backgroundColor: 'rgba(52, 152, 219, 0.7)',
          borderColor: 'rgb(52, 152, 219)',
          borderWidth: 1,
          borderRadius: 8,
        },
      ],
    };
  }, [db.students, classes, db.config.splitHGEMC]);

  const genderDistribution = useMemo(() => {
    const girls = db.students.filter(s => s.sexe === 'F').length;
    const boys = db.students.filter(s => s.sexe === 'M').length;
    
    return {
      labels: ['Filles', 'Garçons'],
      datasets: [
        {
          data: [girls, boys],
          backgroundColor: [
            'rgba(231, 76, 60, 0.7)',
            'rgba(41, 128, 185, 0.7)',
          ],
          borderColor: [
            'rgb(231, 76, 60)',
            'rgb(41, 128, 185)',
          ],
          borderWidth: 1,
        },
      ],
    };
  }, [db.students]);

  const options = {
    responsive: true,
    plugins: {
      legend: {
        position: 'top' as const,
      },
      title: {
        display: false,
      },
    },
    scales: {
        y: {
            beginAtZero: true,
            max: 20
        }
    }
  };

  const pieOptions = {
    responsive: true,
    plugins: {
      legend: {
        position: 'bottom' as const,
      },
    },
  };

  if (db.students.length === 0) {
      return (
        <div className="bg-white p-20 text-center rounded-lg shadow-sm border-2 border-dashed border-gray-200">
          <LucideBarChart className="mx-auto text-gray-300 mb-4" size={48} />
          <h3 className="text-xl font-bold text-gray-400">Aucune donnée visuelle</h3>
          <p className="text-gray-400 mt-2">Importez des élèves et des notes pour générer les graphiques.</p>
        </div>
      );
  }

  return (
    <div className="space-y-8 animate-in fade-in slide-in-from-bottom-4 duration-300">
      <div className="bg-white p-8 rounded-3xl shadow-sm border border-slate-100">
        <div className="flex items-center gap-3">
            <div className="p-2 bg-indigo-50 rounded-xl text-indigo-600">
              <LucideBarChart size={24} />
            </div>
            <h3 className="text-xl font-bold text-slate-800 tracking-tight">Data Visualisation</h3>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="bg-white p-10 rounded-[3rem] shadow-sm border border-slate-100 group hover:shadow-xl hover:shadow-slate-200/50 transition-all duration-300">
            <div className="flex items-center justify-between mb-10">
              <h4 className="font-black text-slate-800 flex items-center gap-2 uppercase tracking-tighter text-lg">
                  <TrendingUp size={20} className="text-indigo-600" />
                  Moyenne par Classe
              </h4>
              <div className="text-[10px] font-black text-slate-300 uppercase tracking-widest bg-slate-50 px-3 py-1 rounded-full">Bar Chart</div>
            </div>
            <div className="h-[350px]">
                <Bar options={options} data={classAveragesData} />
            </div>
        </div>
        
        <div className="bg-white p-10 rounded-[3rem] shadow-sm border border-slate-100 group hover:shadow-xl hover:shadow-slate-200/50 transition-all duration-300">
            <div className="flex items-center justify-between mb-10">
              <h4 className="font-black text-slate-800 flex items-center gap-2 uppercase tracking-tighter text-lg">
                  <Users size={20} className="text-rose-500" />
                  Répartition par Sexe
              </h4>
              <div className="text-[10px] font-black text-slate-300 uppercase tracking-widest bg-slate-50 px-3 py-1 rounded-full">Pie Chart</div>
            </div>
            <div className="h-[350px] flex justify-center">
                <div className="w-[300px]">
                    <Pie options={pieOptions} data={genderDistribution} />
                </div>
            </div>
        </div>
      </div>
      
      <div className="bg-indigo-900 p-12 rounded-[3.5rem] shadow-xl shadow-indigo-100 text-center relative overflow-hidden">
          <div className="absolute top-0 right-0 w-64 h-64 bg-white/5 rounded-full -mr-32 -mt-32 blur-3xl"></div>
          <div className="absolute bottom-0 left-0 w-48 h-48 bg-indigo-400/10 rounded-full -ml-24 -mb-24 blur-2xl"></div>
          
          <div className="relative z-10">
            <div className="p-4 bg-white/10 backdrop-blur-md rounded-2xl inline-block mb-6 border border-white/10">
              <Award size={40} className="text-indigo-300" />
            </div>
            <h4 className="text-white font-black uppercase tracking-tighter text-xl mb-3">Module de Business Intelligence</h4>
            <p className="text-indigo-200 text-sm max-w-lg mx-auto font-medium leading-relaxed">D'autres graphiques avancés (répartition des mentions, courbes de progression temporelle et analyse d'écarts) seront ajoutés prochainement pour affiner le pilotage pédagogique.</p>
          </div>
      </div>
    </div>
  );
}
