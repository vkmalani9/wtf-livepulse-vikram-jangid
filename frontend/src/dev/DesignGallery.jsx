import { useState } from 'react';
import { Play, RotateCcw, ShieldAlert } from 'lucide-react';
import {
  Badge,
  Button,
  Card,
  CardHeader,
  LiveIndicator,
  PanelError,
  SegmentedControl,
} from '../design-system/index.js';
import { DashboardView } from '../features/live-dashboard/DashboardView.jsx';
import { SAMPLE_DASHBOARD_MODEL } from './sampleModel.js';
import styles from './DesignGallery.module.css';

const VIEW_OPTIONS = [
  { value: /** @type {const} */ ('live'), label: 'Populated' },
  { value: /** @type {const} */ ('loading'), label: 'Loading' },
];

/**
 * Visual review surface for the design system and the live dashboard composition. Available
 * at /__design in development builds only.
 */
export function DesignGallery() {
  const [view, setView] = useState(/** @type {'live' | 'loading'} */ ('live'));
  const [selectedGymId, setSelectedGymId] = useState('bandra-west');

  return (
    <div className={styles.gallery}>
      <div className={styles.toolbar}>
        <Badge tone="gold">Design review · sample data</Badge>
        <SegmentedControl
          label="Dashboard state"
          options={VIEW_OPTIONS}
          value={view}
          onChange={setView}
        />
      </div>

      <DashboardView
        model={view === 'live' ? SAMPLE_DASHBOARD_MODEL : null}
        loading={view === 'loading'}
        connection="live"
        selectedGymId={selectedGymId}
        onSelectGym={setSelectedGymId}
      />

      <div className={styles.primitives}>
        <Card>
          <CardHeader eyebrow="Primitives" title="Actions" />
          <div className={styles.row}>
            <Button variant="primary" icon={<Play />}>
              Start simulation
            </Button>
            <Button variant="secondary" icon={<RotateCcw />}>
              Reset to baseline
            </Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger" icon={<ShieldAlert />}>
              Dismiss warning
            </Button>
          </div>
        </Card>
        <Card>
          <CardHeader eyebrow="Primitives" title="Status language" />
          <div className={styles.row}>
            <Badge tone="normal" dot>
              Comfortable
            </Badge>
            <Badge tone="elevated" dot>
              Busy
            </Badge>
            <Badge tone="critical" dot>
              Near capacity
            </Badge>
            <Badge tone="accent">WTF red</Badge>
            <Badge tone="gold">Gold</Badge>
            <Badge tone="info">Info</Badge>
          </div>
          <div className={styles.row}>
            <LiveIndicator status="live" />
            <LiveIndicator status="connecting" />
            <LiveIndicator status="offline" />
          </div>
        </Card>
        <Card>
          <CardHeader eyebrow="Primitives" title="Panel error" />
          <PanelError
            message="The analytics service did not respond in time."
            onRetry={() => undefined}
          />
        </Card>
      </div>
    </div>
  );
}
