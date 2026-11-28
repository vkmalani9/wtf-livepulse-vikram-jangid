import { GYM_DIRECTORY, SEED_OPEN_SESSIONS, capacityPct } from '@livepulse/contracts';

/*
 * Representative dashboard state for the design gallery. Values mirror a freshly seeded
 * network (Bandra West over its breach line, Velachery silent) so the review shows every
 * visual state the live system produces. Development builds only.
 */

const REVENUE_TODAY = {
  'bandra-west': 29_994,
  powai: 23_995,
  'lajpat-nagar': 17_490,
  indiranagar: 15_996,
  'connaught-place': 13_497,
  koramangala: 11_997,
  'banjara-hills': 7_497,
  'sector-18-noida': 5_997,
  'salt-lake': 1_499,
  velachery: 0,
};

const OCCUPANCY = {
  ...SEED_OPEN_SESSIONS,
  powai: 142,
  'lajpat-nagar': 118,
  indiranagar: 96,
  'connaught-place': 71,
  koramangala: 64,
  'banjara-hills': 41,
  'sector-18-noida': 37,
  'salt-lake': 22,
};

const ALERTS_BY_GYM = { 'bandra-west': 1, 'salt-lake': 1, velachery: 1 };

const fleet = GYM_DIRECTORY.map((gym) => ({
  id: gym.slug,
  name: gym.name,
  city: gym.city,
  capacity: gym.capacity,
  occupancy: OCCUPANCY[gym.slug],
  pct: capacityPct(OCCUPANCY[gym.slug], gym.capacity),
  revenueToday: REVENUE_TODAY[gym.slug],
  activeAnomalies: ALERTS_BY_GYM[gym.slug] ?? 0,
}));

const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000).toISOString();

const FEED_SAMPLE = [
  ['CHECKIN', 'Priya Mehta', 'bandra-west', null, null],
  ['PAYMENT', 'Arjun Patel', 'powai', 3_999, 'quarterly'],
  ['CHECKOUT', 'Neha Gupta', 'lajpat-nagar', null, null],
  ['CHECKIN', 'Rahul Sharma', 'indiranagar', null, null],
  ['CHECKIN', 'Kavya Iyer', 'koramangala', null, null],
  ['PAYMENT', 'Vikram Reddy', 'bandra-west', 11_999, 'annual'],
  ['CHECKOUT', 'Ananya Bose', 'connaught-place', null, null],
  ['CHECKIN', 'Imran Khan', 'banjara-hills', null, null],
  ['CHECKIN', 'Sneha Kulkarni', 'powai', null, null],
  ['PAYMENT', 'Gurpreet Singh', 'sector-18-noida', 1_499, 'monthly'],
  ['CHECKOUT', 'Rohan Das', 'salt-lake', null, null],
  ['CHECKIN', 'Meera Nair', 'bandra-west', null, null],
];

const gymName = (slug) => GYM_DIRECTORY.find((gym) => gym.slug === slug)?.name ?? slug;

/** @type {import('../features/live-dashboard/model.js').DashboardModel} */
export const SAMPLE_DASHBOARD_MODEL = {
  summary: {
    totalCheckedIn: fleet.reduce((sum, row) => sum + row.occupancy, 0),
    totalCapacity: fleet.reduce((sum, row) => sum + row.capacity, 0),
    todayRevenue: fleet.reduce((sum, row) => sum + row.revenueToday, 0),
    todayPayments: 34,
    activeAnomalies: { critical: 1, warning: 2 },
    busiestGym: { id: 'bandra-west', name: gymName('bandra-west'), pct: capacityPct(276, 300) },
  },
  gym: {
    id: 'bandra-west',
    name: gymName('bandra-west'),
    city: 'Mumbai',
    capacity: 300,
    opensAt: '05:00',
    closesAt: '23:00',
    openNow: true,
    occupancy: 276,
    pct: capacityPct(276, 300),
    revenueToday: REVENUE_TODAY['bandra-west'],
    paymentsToday: 4,
  },
  fleet,
  feed: FEED_SAMPLE.map(([type, memberName, slug, amount, planType], index) => ({
    id: 1000 - index,
    type,
    memberName,
    gymName: gymName(slug),
    amount,
    planType,
    occurredAt: minutesAgo(index * 2 + 1),
  })),
  gymAlerts: [
    {
      id: 'sample-capacity',
      type: 'capacity_breach',
      severity: 'critical',
      message: 'Bandra West at 92.0% capacity (276 / 300)',
      detectedAt: minutesAgo(3),
    },
  ],
};
