import {
  type ErrorToast,
  useErrorToast,
} from '@repo/kit/primitives/overlays/toast';
import { EmptyState } from '@repo/kit/primitives/status/empty-state';
import { Spinner } from '@repo/kit/primitives/status/spinner';
import type * as React from 'react';
import { View } from 'react-native';
import { comparisonKey } from '../../state/changes-state';
import { noChangesDescription } from '../../view/changes-comparison';
import {
  ChangesImagesContext,
  noChangesImages,
} from '../../view/changes-images';
import type {
  ChangedFile,
  ChangesViewProps,
} from '../../view/changes-view-props';
import { FileList } from './changes-file-list';

export type ChangesFilesProps = ChangesViewProps & {
  // What leads the files and scrolls with them, as a phone's sheet leads with the Session's pull requests.
  header?: React.ReactNode;
};

// Before the files load, the header still shows above the spinner.
function Above(props: {
  header: React.ReactNode;
  children: React.ReactNode;
}): React.JSX.Element {
  return (
    <View className="flex-1">
      {props.header}
      {props.children}
    </View>
  );
}

const loadingChangesLabel = 'Loading changes';

const loadErrorTitle = "Couldn't load changes";

/*
 * The changed files for the comparison in force, each showing its diff in place and folded once marked Viewed. A
 * failed load is the standard error toast; a failed refresh keeps the files from the last load.
 */
export function ChangesFiles({
  header,
  ...props
}: ChangesFilesProps): React.JSX.Element {
  useErrorToast(loadErrorToast(props.loadError));

  if (props.files === undefined)
    return (
      <Above header={header}>
        <Pending {...props} />
      </Above>
    );

  return <Loaded {...props} files={props.files} header={header} />;
}

type LoadedProps = ChangesFilesProps & { files: readonly ChangedFile[] };

// With a header, which has something to show, an empty Checkout adds no empty state under it.
function Loaded(props: LoadedProps): React.ReactNode {
  if (!props.files.length) return props.header ?? <NoChanges {...props} />;

  // Each comparison gets its own list, so its files start open again.
  return (
    <ChangesImagesContext value={props.images ?? noChangesImages}>
      <FileList key={comparisonKey(props.comparison)} {...props} />
    </ChangesImagesContext>
  );
}

const loadErrorToast = (message: string | undefined): ErrorToast | undefined =>
  message === undefined ? undefined : { title: loadErrorTitle, message };

// Before the first load settles: a spinner, or nothing once the toast says it failed.
function Pending(
  props: Pick<ChangesViewProps, 'loadError'>,
): React.JSX.Element | null {
  return props.loadError ? null : <LoadingChanges />;
}

function LoadingChanges(): React.JSX.Element {
  return (
    <View className="flex-1 items-center justify-center">
      <Spinner accessibilityLabel={loadingChangesLabel} />
    </View>
  );
}

function NoChanges(
  props: Pick<ChangesViewProps, 'comparison' | 'mainBranch'>,
): React.JSX.Element {
  return (
    <View className="flex-1 justify-center">
      <EmptyState
        icon="diff"
        title="No changes"
        description={noChangesDescription(props.comparison, props.mainBranch)}
      />
    </View>
  );
}
