import { z } from 'zod';
import { GymAnalytics, AnalyticsQuery, CrossGymRevenue } from './analytics.js';
import { AnomaliesQuery, Anomaly, AnomalyList } from './anomalies.js';
import { IdParams } from './common.js';
import { OperationsSummary, RecentEventsQuery } from './events.js';
import { ActivityEvent, GymLiveSnapshot, GymSummaryList } from './gyms.js';
import {
  SimulatorPausedResponse,
  SimulatorResetResponse,
  SimulatorRunningResponse,
  SimulatorStartBody,
  SimulatorStatus,
} from './simulator.js';

/**
 * @typedef {object} EndpointDefinition
 * @property {'get' | 'post' | 'patch'} method
 * @property {string} path Express-style path below the server root.
 * @property {string} tag
 * @property {string} summary
 * @property {import('zod').ZodType} [params]
 * @property {import('zod').ZodType} [query]
 * @property {import('zod').ZodType} [body]
 * @property {import('zod').ZodType} response
 * @property {number[]} [errors] Status codes this endpoint can answer besides 400, 429 and 500.
 */

/**
 * Catalogue of every REST endpoint with the schemas that validate it. Routes use the same schemas
 * for validation, and the OpenAPI document is generated from this list, so documentation cannot
 * drift from what the server enforces.
 *
 * @type {readonly EndpointDefinition[]}
 */
export const API_ENDPOINTS = Object.freeze([
  {
    method: 'get',
    path: '/api/gyms',
    tag: 'Gyms',
    summary: 'All locations with live occupancy, today’s revenue and active anomaly count',
    response: GymSummaryList,
  },
  {
    method: 'get',
    path: '/api/gyms/:id/live',
    tag: 'Gyms',
    summary: 'Live snapshot of one location: occupancy, revenue, recent events, active anomalies',
    params: IdParams,
    response: GymLiveSnapshot,
    errors: [404],
  },
  {
    method: 'get',
    path: '/api/gyms/:id/analytics',
    tag: 'Analytics',
    summary:
      'Peak-hour heatmap, revenue by plan, churn risk and new/renewal split for one location',
    params: IdParams,
    query: AnalyticsQuery,
    response: GymAnalytics,
    errors: [404],
  },
  {
    method: 'get',
    path: '/api/analytics/cross-gym',
    tag: 'Analytics',
    summary: 'Revenue for every location over the last 30 days, ranked',
    response: CrossGymRevenue,
  },
  {
    method: 'get',
    path: '/api/summary',
    tag: 'Analytics',
    summary: 'Network-wide totals for the summary bar',
    response: OperationsSummary,
  },
  {
    method: 'get',
    path: '/api/events/recent',
    tag: 'Activity',
    summary: 'Most recent check-ins, check-outs and payments, newest first',
    query: RecentEventsQuery,
    response: z.array(ActivityEvent),
  },
  {
    method: 'get',
    path: '/api/anomalies',
    tag: 'Anomalies',
    summary: 'Active anomalies, optionally with those resolved in the last 24 hours or dismissed',
    query: AnomaliesQuery,
    response: AnomalyList,
  },
  {
    method: 'patch',
    path: '/api/anomalies/:id/dismiss',
    tag: 'Anomalies',
    summary: 'Dismiss an active warning-level anomaly (critical anomalies cannot be dismissed)',
    params: IdParams,
    response: Anomaly,
    errors: [403, 404, 409],
  },
  {
    method: 'post',
    path: '/api/simulator/start',
    tag: 'Simulator',
    summary: 'Start or re-speed the activity simulator',
    body: SimulatorStartBody,
    response: SimulatorRunningResponse,
  },
  {
    method: 'post',
    path: '/api/simulator/stop',
    tag: 'Simulator',
    summary: 'Pause the activity simulator',
    response: SimulatorPausedResponse,
  },
  {
    method: 'post',
    path: '/api/simulator/reset',
    tag: 'Simulator',
    summary: 'Pause the simulator and restore the post-seed baseline',
    response: SimulatorResetResponse,
  },
  {
    method: 'get',
    path: '/api/simulator/status',
    tag: 'Simulator',
    summary: 'Current simulator state',
    response: SimulatorStatus,
  },
]);
