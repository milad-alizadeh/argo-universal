import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import configPlugins from 'expo/config-plugins';

/*
 * Argo's iOS App Shortcuts: Start Conversation and Start Session, which the Action button, Shortcuts and Siri can run.
 * Their App Intents are compiled into the App's own target, where Xcode reads every App Shortcut the App offers.
 *
 * The paths and request names are written out here as well as in `@repo/contracts/session-route`. A prebuild plugin and
 * the App it builds are separate contexts, so they are duplicated with the seam left visible; the test beside this
 * file imports the App's own and holds the two together.
 */
export const startConversationPath = '/sessions/new?conversation=start';

// New Session opened for a Start Session request; the intent appends the request's id.
const sessionRequestLinkPath = '/sessions/new?request=';

const sessionRequestsFolder = 'session-requests';

const sessionRequestFile = 'request.json';

const intentFile = 'StartConversationIntent.swift';

const template = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  'app-shortcuts',
  intentFile,
);

// The scheme Expo registers first: `argo`, or `argo-release` for the production variant.
export function linkScheme(scheme) {
  const first = Array.isArray(scheme) ? scheme[0] : scheme;

  if (!first)
    throw new Error('The App Shortcut needs the App to have a scheme');

  return first;
}

// The intents' Swift with the links they open and where Start Session leaves its request filled in.
export function intentSource(source, scheme) {
  const appScheme = linkScheme(scheme);

  return source
    .replace(
      '{{START_CONVERSATION_LINK}}',
      `${appScheme}:/${startConversationPath}`,
    )
    .replace(
      '{{SESSION_REQUEST_LINK}}',
      `${appScheme}:/${sessionRequestLinkPath}`,
    )
    .replace('{{SESSION_REQUESTS_FOLDER}}', sessionRequestsFolder)
    .replace('{{SESSION_REQUEST_FILE}}', sessionRequestFile);
}

function addIntent(config) {
  const projectName = config.modRequest.projectName;

  const target = path.join(
    config.modRequest.platformProjectRoot,
    projectName,
    intentFile,
  );

  fs.writeFileSync(
    target,
    intentSource(fs.readFileSync(template, 'utf8'), config.scheme),
  );

  const filepath = `${projectName}/${intentFile}`;

  if (!config.modResults.hasFile(filepath))
    configPlugins.IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
      filepath,
      groupName: projectName,
      project: config.modResults,
    });

  // Xcode reads an App's App Shortcuts only from a target that links AppIntents itself; Swift's auto-linking is not enough.
  const app = configPlugins.IOSConfig.XcodeUtils.getApplicationNativeTarget({
    project: config.modResults,
    projectName,
  });

  config.modResults.addFramework('AppIntents.framework', { target: app.uuid });
  keepCodeInTheApp(config.modResults, app.target);

  return config;
}

/*
 * A Debug build moves the App's code into `Argo.debug.dylib` for Xcode Previews, which leaves the App Shortcut's
 * provider out of the App's own executable, and iOS then lists no App Shortcut. Argo uses no Previews.
 */
function keepCodeInTheApp(project, target) {
  const configurations =
    configPlugins.IOSConfig.XcodeUtils.getBuildConfigurationsForListId(
      project,
      target.buildConfigurationList,
    );

  for (const [, { buildSettings }] of configurations)
    buildSettings.ENABLE_DEBUG_DYLIB = 'NO';
}

export default function withAppShortcuts(config) {
  return configPlugins.withXcodeProject(config, addIntent);
}
