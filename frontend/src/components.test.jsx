import { render, screen, within } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { CountBadge, LiveIndicator } from './design-system/index.js';
import { PeakHeatmap } from './features/analytics/PeakHeatmap.jsx';
import { ActivityFeed } from './features/live-dashboard/ActivityFeed.jsx';

describe('LiveIndicator', () => {
  it.each([
    ['live', 'Live'],
    ['connecting', 'Reconnecting'],
    ['offline', 'Offline'],
  ])('announces the %s state', (status, label) => {
    render(<LiveIndicator status={/** @type {any} */ (status)} />);
    const indicator = screen.getByRole('status');
    expect(indicator).toHaveAttribute('aria-label', `Real-time connection: ${label}`);
    expect(indicator).toHaveAttribute('data-status', status);
    expect(indicator).toHaveTextContent(label);
  });

  it('keeps the accessible name when rendered compact', () => {
    render(<LiveIndicator status="live" compact />);
    expect(screen.getByRole('status')).toHaveAttribute('aria-label', 'Real-time connection: Live');
    expect(screen.getByRole('status')).toHaveTextContent('');
  });
});

describe('CountBadge', () => {
  it('renders the count with an accessible label', () => {
    render(<CountBadge count={3} label="3 unread anomalies" testId="badge" />);
    expect(screen.getByTestId('badge')).toHaveTextContent('3');
    expect(screen.getByLabelText('3 unread anomalies')).toBeInTheDocument();
  });

  it('renders nothing for zero', () => {
    const { container } = render(<CountBadge count={0} label="none" />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('ActivityFeed', () => {
  const items = [
    {
      id: 2,
      type: /** @type {const} */ ('PAYMENT'),
      memberName: 'Ravi Iyer',
      gymName: 'WTF Gyms — Powai',
      amount: 3999,
      planType: /** @type {const} */ ('quarterly'),
      occurredAt: '2026-11-29T10:01:00.000+05:30',
    },
    {
      id: 1,
      type: /** @type {const} */ ('CHECKIN'),
      memberName: 'Asha Rao',
      gymName: 'WTF Gyms — Bandra West',
      amount: null,
      planType: null,
      occurredAt: '2026-11-29T10:00:00.000+05:30',
    },
  ];

  it('lists events newest first in a keyboard-reachable live region', () => {
    render(<ActivityFeed items={items} loading={false} />);
    const list = screen.getByTestId('activity-feed');
    expect(list).toHaveAttribute('aria-live', 'polite');
    expect(list).toHaveAttribute('tabindex', '0');
    const entries = within(list).getAllByRole('listitem');
    expect(entries).toHaveLength(2);
    expect(entries[0]).toHaveTextContent('Ravi Iyer');
    expect(entries[0]).toHaveTextContent('₹3,999');
    expect(entries[1]).toHaveTextContent('Asha Rao');
  });

  it('shows an empty state instead of a blank list', () => {
    render(<ActivityFeed items={[]} loading={false} />);
    expect(screen.queryByTestId('activity-feed')).toBeNull();
    expect(screen.getByText('No activity yet')).toBeInTheDocument();
  });
});

describe('PeakHeatmap', () => {
  const cells = [
    { day_of_week: 1, hour_of_day: 7, checkin_count: 40 },
    { day_of_week: 1, hour_of_day: 18, checkin_count: 95 },
  ];

  it('gives every header an accessible name, including unlabelled hours', () => {
    render(<PeakHeatmap cells={cells} loading={false} />);
    const headers = screen.getAllByRole('columnheader');
    expect(headers.length).toBeGreaterThan(1);
    for (const header of headers) {
      expect(header.textContent?.trim()).not.toBe('');
    }
    expect(headers[0]).toHaveTextContent('Day');
    // Hour columns are consecutive and each carries its label, visible or not.
    const hours = headers.slice(1).map((header) => Number(header.textContent?.slice(0, 2)));
    expect(hours).toEqual(hours.map((_, index) => hours[0] + index));
  });

  it('labels each cell with its day, hour and count, and names the busiest slot', () => {
    render(<PeakHeatmap cells={cells} loading={false} />);
    expect(screen.getByLabelText('Mon 18:00: 95 check-ins')).toBeInTheDocument();
    expect(screen.getByText(/Busiest slot: Mon 18:00 with 95 check-ins/)).toBeInTheDocument();
  });
});
