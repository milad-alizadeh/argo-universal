import type * as React from 'react';
import { View } from 'react-native';
import {
  CentredModal,
  CentredModalDescription,
  CentredModalTitle,
} from '#primitives/overlays/centred-overlay';
import { Dialog } from '#primitives/overlays/dialog';
import { Spinner } from '#primitives/status/spinner';
import { AlertButtons } from './alert-buttons';
import {
  answeredAlert,
  ignoreCloseWhileBusy,
  type AlertProps,
  type AnsweredAlertProps,
} from './alert-props';

// A solid card. Glass over the scrim washes out to a flat grey, and the answers then have nothing steady to sit on.
const contentClassName =
  'z-50 mx-auto flex w-full min-w-80 max-w-sm flex-col gap-6 rounded-2xl bg-card p-6 shadow-card web:w-96 web:animate-in web:fade-in-0 web:zoom-in-95 web:max-w-full web:duration-200';

// The web draws an alert as a centred dialog at every width, never as a sheet.
export function Alert(input: AlertProps): React.JSX.Element {
  const props = answeredAlert(input);

  return (
    <Dialog open={props.open} onOpenChange={ignoreCloseWhileBusy(props)}>
      <AlertCard {...props} />
    </Dialog>
  );
}

function AlertCard(props: AnsweredAlertProps): React.JSX.Element {
  return (
    <CentredModal className={contentClassName}>
      <AlertHeading {...props} />
      <AlertButtons {...props} />
    </CentredModal>
  );
}

type AlertHeadingProps = Pick<AnsweredAlertProps, 'title' | 'message' | 'busy'>;

function AlertHeading(props: AlertHeadingProps): React.JSX.Element {
  return (
    <View className="gap-2">
      <AlertTitleLine {...props} />
      {props.message ? (
        <CentredModalDescription className="type-secondary">
          {props.message}
        </CentredModalDescription>
      ) : null}
    </View>
  );
}

// A waiting alert's spinner sits beside its title.
function AlertTitleLine(props: AlertHeadingProps): React.JSX.Element {
  return (
    <View className="flex-row items-center gap-3">
      {props.busy ? <Spinner accessibilityLabel={props.title} /> : null}
      <CentredModalTitle className="type-heading text-foreground">
        {props.title}
      </CentredModalTitle>
    </View>
  );
}

export type { AlertProps } from './alert-props';

Alert satisfies React.ComponentType<AlertProps>;
