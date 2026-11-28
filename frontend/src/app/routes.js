import { Activity, BarChart3, ShieldAlert, SlidersHorizontal } from 'lucide-react';

/**
 * @typedef {object} RouteMeta
 * @property {string} path
 * @property {string} label Navigation label.
 * @property {string} title Page title shown in the top bar.
 * @property {string} description One-line purpose shown under the title.
 * @property {'operations' | 'insights' | 'controls'} section
 * @property {import('lucide-react').LucideIcon} icon
 * @property {boolean} [end] Exact-match the path when highlighting navigation.
 */

/** Single source for navigation, page titles and route registration. */
export const ROUTES = Object.freeze(
  /** @type {RouteMeta[]} */ ([
    {
      path: '/',
      label: 'Live Dashboard',
      title: 'Live Operations',
      description: 'Occupancy, revenue and activity across every location, as it happens.',
      section: 'operations',
      icon: Activity,
      end: true,
    },
    {
      path: '/anomalies',
      label: 'Anomalies',
      title: 'Anomaly Log',
      description: 'Capacity breaches, revenue drops and silent gyms, detected automatically.',
      section: 'operations',
      icon: ShieldAlert,
    },
    {
      path: '/analytics',
      label: 'Analytics',
      title: 'Analytics',
      description: 'Peak hours, revenue mix, churn risk and cross-gym performance.',
      section: 'insights',
      icon: BarChart3,
    },
    {
      path: '/simulator',
      label: 'Simulator',
      title: 'Simulator Controls',
      description: 'Drive realistic check-ins, check-outs and payments into the live system.',
      section: 'controls',
      icon: SlidersHorizontal,
    },
  ]),
);

export const NAV_SECTIONS = Object.freeze([
  { id: 'operations', label: 'Operations' },
  { id: 'insights', label: 'Insights' },
  { id: 'controls', label: 'Controls' },
]);

/**
 * Route metadata for a pathname, falling back to the dashboard.
 *
 * @param {string} pathname
 * @returns {RouteMeta}
 */
export function routeFor(pathname) {
  return ROUTES.find((route) => route.path !== '/' && pathname.startsWith(route.path)) ?? ROUTES[0];
}
