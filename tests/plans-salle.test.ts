import { describe, expect, it } from 'vitest';
import { planDeSalleDocument } from '../src/lib/plansSalle';

describe('plans de salle', () => {
  it('produit une page par salle, avec une case par table', () => {
    const places = Array.from({ length: 23 }, (_, i) => ({ num: i + 1, prenom: 'Ali', nom: 'BEN ALI', classe: '2A' }));
    const doc = planDeSalleDocument([
      { titre: 'PLAN DE SALLE', salle: 'SALLE 101', epreuves: ['Français : 08h00 – 11h00'], places, pied: 'Examens blancs' },
      { titre: 'PLAN DE SALLE', salle: 'SALLE 102', epreuves: [], places: places.slice(0, 3), pied: 'Examens blancs' },
    ]);
    expect(doc.getNumberOfPages()).toBe(2);
  });
});
