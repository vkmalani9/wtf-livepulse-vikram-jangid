import { ErrorBoundary } from 'react-error-boundary';
import { Card } from './Card.jsx';
import { PanelError } from './PanelState.jsx';

/**
 * Contains a rendering failure to the panel that caused it, so one broken chart never blanks
 * the page. Offers a retry that remounts the panel.
 *
 * @param {{ title: string, children: import('react').ReactNode }} props
 */
export function PanelBoundary({ title, children }) {
  return (
    <ErrorBoundary
      fallbackRender={({ resetErrorBoundary }) => (
        <Card>
          <PanelError
            title={`${title} could not be displayed`}
            message="An unexpected error occurred while rendering this panel."
            onRetry={resetErrorBoundary}
          />
        </Card>
      )}
    >
      {children}
    </ErrorBoundary>
  );
}
