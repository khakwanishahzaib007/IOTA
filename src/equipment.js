// Portable fire extinguishers: colour coding, ratings and behaviour on each fire class.
// Classes: A solids (paper, wood, textiles) · B flammable liquids · E live electrical · F cooking oil/fat
export const EXT = {
  water: {
    name: 'Water', label: 'Water (6 L)', band: '#d62828', body: '#c1121f', range: 4.0, duration: 40, cool: 25,
    eff: { A: 1.0, B: 0.0, E: 0.6, F: 0 },
    note: 'Class A only — paper, wood, fabric. Never on electrical equipment or cooking oil.',
  },
  foam: {
    name: 'Foam', label: 'AFFF Foam (6 L)', band: '#f1d38a', body: '#c1121f', range: 4.0, duration: 35, cool: 20,
    eff: { A: 0.95, B: 1.0, E: 0.35, F: 0.25 },
    note: 'Class A and B — solids and flammable liquids. Not for cooking oil fires.',
  },
  co2: {
    name: 'CO₂', label: 'Carbon dioxide (2 kg)', band: '#111111', body: '#c1121f', range: 2.6, duration: 15, cool: 3,
    eff: { A: 0.25, B: 0.8, E: 1.0, F: 0 },
    note: 'Electrical equipment and class B. Little cooling — solids can re-ignite.',
  },
  powder: {
    name: 'Dry powder', label: 'ABC Powder (6 kg)', band: '#1d4ed8', body: '#c1121f', range: 4.0, duration: 15, cool: 12,
    eff: { A: 0.8, B: 0.9, E: 0.85, F: 0 },
    note: 'Multi-purpose, but the cloud cuts visibility and is harmful to breathe indoors.',
  },
  wetchem: {
    name: 'Wet chemical', label: 'Wet chemical (6 L)', band: '#f6c90e', body: '#c1121f', range: 3.0, duration: 35, cool: 30,
    eff: { A: 0.85, B: 0.2, E: 0.4, F: 1.0 },
    note: 'Class F — deep fat fryers and cooking oil. Apply gently from a distance.',
  },
};

// Outcomes of using an agent on the wrong class. kind: 'critical' ends in failure, 'mistake' costs points.
export function hazardFor(type, cls) {
  if (type === 'water' && cls === 'E') return { kind: 'critical', key: 'water-electric', text: 'Water used on live electrical equipment — electrocution risk' };
  if (type === 'water' && cls === 'F') return { kind: 'critical', key: 'water-oil', text: 'Water on burning oil — violent flare-up (fireball)' };
  if (type === 'foam' && cls === 'F') return { kind: 'mistake', key: 'foam-oil', text: 'Foam is not rated for cooking-oil (class F) fires' };
  if (type === 'foam' && cls === 'E') return { kind: 'mistake', key: 'foam-electric', text: 'Foam is not recommended on live electrical equipment' };
  if (type === 'wetchem' && cls === 'E') return { kind: 'mistake', key: 'wet-electric', text: 'Wet chemical is not for electrical fires' };
  if ((type === 'co2' || type === 'powder') && cls === 'F') return { kind: 'mistake', key: 'gas-oil', text: `${EXT[type].name} can splash burning oil — use wet chemical` };
  return null;
}

export const CLASS_NAMES = { A: 'Class A — ordinary combustibles', B: 'Class B — flammable liquids', E: 'Electrical', F: 'Class F — cooking oil' };
