/**
 * The ten gym locations and their membership profile, exactly as specified. The seed uses this
 * directory as its input, and data acceptance checks compare names, cities, capacities and hours
 * against it.
 *
 * @typedef {object} GymDefinition
 * @property {string} slug Stable key used by seed targets and tests.
 * @property {string} name Display name (contains an em dash).
 * @property {string} city
 * @property {number} capacity
 * @property {string} opensAt Local opening time, HH:MM.
 * @property {string} closesAt Local closing time, HH:MM.
 * @property {number} members Member count for this gym.
 * @property {{ monthly: number, quarterly: number, annual: number }} planMix Members per plan.
 * @property {number} activePct Share of members with status `active`, in percent.
 */

/** @type {ReadonlyArray<Readonly<GymDefinition>>} */
export const GYM_DIRECTORY = Object.freeze(
  [
    {
      slug: 'lajpat-nagar',
      name: 'WTF Gyms — Lajpat Nagar',
      city: 'New Delhi',
      capacity: 220,
      opensAt: '05:30',
      closesAt: '22:30',
      members: 650,
      planMix: { monthly: 325, quarterly: 195, annual: 130 },
      activePct: 88,
    },
    {
      slug: 'connaught-place',
      name: 'WTF Gyms — Connaught Place',
      city: 'New Delhi',
      capacity: 180,
      opensAt: '06:00',
      closesAt: '22:00',
      members: 550,
      planMix: { monthly: 220, quarterly: 220, annual: 110 },
      activePct: 85,
    },
    {
      slug: 'bandra-west',
      name: 'WTF Gyms — Bandra West',
      city: 'Mumbai',
      capacity: 300,
      opensAt: '05:00',
      closesAt: '23:00',
      members: 750,
      planMix: { monthly: 300, quarterly: 300, annual: 150 },
      activePct: 90,
    },
    {
      slug: 'powai',
      name: 'WTF Gyms — Powai',
      city: 'Mumbai',
      capacity: 250,
      opensAt: '05:30',
      closesAt: '22:30',
      members: 600,
      planMix: { monthly: 240, quarterly: 240, annual: 120 },
      activePct: 87,
    },
    {
      slug: 'indiranagar',
      name: 'WTF Gyms — Indiranagar',
      city: 'Bengaluru',
      capacity: 200,
      opensAt: '05:30',
      closesAt: '22:00',
      members: 550,
      planMix: { monthly: 220, quarterly: 220, annual: 110 },
      activePct: 89,
    },
    {
      slug: 'koramangala',
      name: 'WTF Gyms — Koramangala',
      city: 'Bengaluru',
      capacity: 180,
      opensAt: '06:00',
      closesAt: '22:00',
      members: 500,
      planMix: { monthly: 200, quarterly: 200, annual: 100 },
      activePct: 86,
    },
    {
      slug: 'banjara-hills',
      name: 'WTF Gyms — Banjara Hills',
      city: 'Hyderabad',
      capacity: 160,
      opensAt: '06:00',
      closesAt: '22:00',
      members: 450,
      planMix: { monthly: 225, quarterly: 135, annual: 90 },
      activePct: 84,
    },
    {
      slug: 'sector-18-noida',
      name: 'WTF Gyms — Sector 18 Noida',
      city: 'Noida',
      capacity: 140,
      opensAt: '06:00',
      closesAt: '21:30',
      members: 400,
      planMix: { monthly: 240, quarterly: 100, annual: 60 },
      activePct: 82,
    },
    {
      slug: 'salt-lake',
      name: 'WTF Gyms — Salt Lake',
      city: 'Kolkata',
      capacity: 120,
      opensAt: '06:00',
      closesAt: '21:00',
      members: 300,
      planMix: { monthly: 180, quarterly: 90, annual: 30 },
      activePct: 80,
    },
    {
      slug: 'velachery',
      name: 'WTF Gyms — Velachery',
      city: 'Chennai',
      capacity: 110,
      opensAt: '06:00',
      closesAt: '21:00',
      members: 250,
      planMix: { monthly: 150, quarterly: 75, annual: 25 },
      activePct: 78,
    },
  ].map((gym) => Object.freeze({ ...gym, planMix: Object.freeze(gym.planMix) })),
);

export const TOTAL_MEMBERS = GYM_DIRECTORY.reduce((sum, gym) => sum + gym.members, 0);

/**
 * Looks up a gym definition by slug.
 *
 * @param {string} slug
 * @returns {Readonly<GymDefinition>}
 * @throws {RangeError} When the slug is not part of the directory.
 */
export function gymBySlug(slug) {
  const gym = GYM_DIRECTORY.find((candidate) => candidate.slug === slug);
  if (!gym) {
    throw new RangeError(`Unknown gym slug: ${slug}`);
  }
  return gym;
}
