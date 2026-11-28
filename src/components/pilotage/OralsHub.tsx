import React, { useState } from 'react';
import { Mic } from 'lucide-react';
import { PageProps, Page, Button, Badge } from './ui';
import { OralStage } from './OralStage';
import { OralEaf } from './OralEaf';
import { OralDnb } from './OralDnb';
import { dnbCandidates, eafCandidates } from '../../domain/oralsExam';

type Tab = 'stage' | 'eaf' | 'dnb';

/** Oraux organisés par examen : oral de stage, oral de français (EAF), oral du DNB. */
export function OralsHub(props: PageProps) {
  const { db } = props;
  const [tab, setTab] = useState<Tab>(() => (eafCandidates(db.students).length && !dnbCandidates(db.students).length ? 'eaf' : dnbCandidates(db.students).length ? 'dnb' : 'stage'));
  const o = db.orals || {};
  const TABS: { id: Tab; label: string; count: string }[] = [
    { id: 'stage', label: 'Oral de stage', count: `${o.stage?.passages.length || 0}/${o.stage?.candidates.length || 0}` },
    { id: 'eaf', label: 'Oral de français (EAF)', count: `${o.eaf?.passages.length || 0}/${eafCandidates(db.students).length}` },
    { id: 'dnb', label: 'Oral du DNB', count: `${o.dnb?.passages.length || 0}/${dnbCandidates(db.students).length}` },
  ];
  return (
    <Page title="Oraux" subtitle="Un écran par oral. Les plannings sont calculés automatiquement puis restent modifiables à la main ; les conflits sont signalés et repris dans le contrôle avant publication." icon={Mic}>
      <div className="flex flex-wrap gap-2" role="tablist">
        {TABS.map(t => (
          <Button key={t.id} variant={tab === t.id ? 'primary' : 'secondary'} onClick={() => setTab(t.id)}>
            {t.label} <Badge tone={tab === t.id ? 'info' : 'neutral'}>{t.count}</Badge>
          </Button>
        ))}
      </div>
      {tab === 'stage' && <OralStage {...props} />}
      {tab === 'eaf' && <OralEaf {...props} />}
      {tab === 'dnb' && <OralDnb {...props} />}
    </Page>
  );
}
