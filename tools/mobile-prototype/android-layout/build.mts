// Build steps of the Android host that are more than a compiler call: taking a few methods out of
// the installed React Native sources so they compile against the host, and unpacking the class
// jars and resources that Gradle already cached. Each step fails loudly when the source it reads
// has changed shape. Usage: node android-layout/build.mts <step> <arguments>
import { execFileSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { basename, dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const read = (path: string): string => readFileSync(path, 'utf8');

function fail(message: string): never {
  throw new Error(message);
}

function count(text: string, part: string): number {
  return text.split(part).length - 1;
}

/** The text from `start`, which must occur once, up to `end`; `keep` characters of `end` stay. */
function section(
  text: string,
  start: string,
  end: string,
  keep = 0,
  name = start,
): string {
  if (count(text, start) !== 1)
    fail(`${name}: expected once, found ${count(text, start)} times`);
  const from = text.indexOf(start);
  const to = text.indexOf(end, from);
  if (to < 0) fail(`${name}: no end`);
  return text.slice(from, to + keep);
}

/** React Native's Back methods, compiled against the host's own Activity. */
function back(source: string, out: string): void {
  const method = (file: string, signature: string): string => {
    const found = section(
      read(join(source, file)),
      signature,
      '\n  }',
      4,
      file,
    );
    if (count(found, '{') !== count(found, '}'))
      fail(`${file}: unbalanced ${signature}`);
    return found;
  };
  const templates = join(here, 'activity');
  writeFileSync(
    join(out, 'ReactActivity.java'),
    read(join(templates, 'ReactActivity.java'))
      .replace('  // BACK', () =>
        method('ReactActivity.java', '  public void onBackPressed() {'),
      )
      .replace('  // DEFAULT', () =>
        method(
          'ReactActivity.java',
          '  public void invokeDefaultOnBackPressed() {',
        ),
      ),
  );
  writeFileSync(
    join(out, 'ActivityBack.java'),
    `package com.facebook.react;
import java.util.Objects;
public abstract class ActivityBack {
  protected final ReactDelegate mReactDelegate;
  protected ActivityBack(ReactActivity activity){mReactDelegate=new ReactDelegate(activity);}
  public double takeBack(){ return mReactDelegate.takeBack(); }
  public void defaultBack(){ mReactDelegate.defaultBack(); }
  public int backCount(){ return mReactDelegate.getEmissions(); }
${method('ReactActivityDelegate.java', '  public boolean onBackPressed() {')}
}
`,
  );
  writeFileSync(
    join(out, 'ReactDelegate.kt'),
    read(join(templates, 'Back.kt.in'))
      .replace('  // HOST', () =>
        method(
          'runtime/ReactHostImpl.kt',
          '  override fun onBackPressed(): Boolean {',
        ),
      )
      .replace('  // DELEGATE', () =>
        method('ReactDelegate.kt', '  public fun onBackPressed(): Boolean {'),
      ),
  );
  const spec = read(join(here, '..', 'android-state', 'Spec.kt'));
  writeFileSync(
    join(out, 'BackSpec.kt'),
    `package com.facebook.fbreact.specs\nimport com.facebook.react.bridge.ReactApplicationContext\n${section(spec, 'abstract class NativeDeviceEventManagerSpec', 'abstract class NativeIntentAndroidSpec')}`,
  );
}

/** Expo's Back method in its Activity delegate wrapper. */
function wrapper(source: string, out: string): void {
  const body = section(
    read(source),
    '  override fun onBackPressed(): Boolean {',
    '\n  }',
    4,
  );
  if (!body.includes('delegate.onBackPressed()'))
    fail("ReactActivityDelegateWrapper's Back changed");
  writeFileSync(
    out,
    read(join(here, 'argo', 'Wrapper.kt.in')).replace(
      '    // BACK',
      () => body,
    ),
  );
}

/** ReactRootView's two keyboard methods, in the window inset adapter. */
function keyboard(source: string, template: string, out: string): void {
  const text = read(source);
  const parts = [
    '    private void checkForKeyboardEvents()',
    '    private WritableMap createKeyboardEventPayload(',
  ].map((signature) => section(text, signature, '\n    }\n', 6));
  writeFileSync(
    out,
    read(template).replace('  // INSERT_METHODS', () => parts.join('\n')),
  );
}

/** ReactEditText's two event counter methods, in a small base class. */
function counter(source: string, out: string): void {
  const lines = read(source).split('\n');
  const methods = [
    'public fun incrementAndGetEventCounter(',
    'public fun canUpdateWithEventCount(',
  ].map((signature) => {
    const found = lines.filter((line) => line.trim().startsWith(signature));
    const [method] = found;
    if (
      found.length !== 1 ||
      !method?.includes(' = ') ||
      !method.includes('nativeEventCount')
    )
      fail("ReactEditText's counter changed");
    return method;
  });
  writeFileSync(
    out,
    `package com.facebook.react.views.textinput\n\ninternal open class NativeCounter {\n  protected var nativeEventCount: Int = 0\n${methods.join('\n')}\n}\n`,
  );
}

/** React's modal listeners, unchanged, in the state host's dialog. */
function modal(source: string, out: string): void {
  const view = read(join(source, 'ReactModalHostView.kt'));
  const manager = read(join(source, 'ReactModalHostManager.kt'));
  writeFileSync(
    out,
    read(join(here, '..', 'android-state', 'Modal.kt.in'))
      .replace('    // INTERFACE', () =>
        section(
          view,
          '  public fun interface OnRequestCloseListener',
          '  private companion object',
        ),
      )
      .replace('        // MANAGER', () =>
        section(
          manager,
          '      view.onRequestCloseListener =',
          '      view.onShowListener =',
        ),
      )
      .replace('        // LISTENERS', () =>
        section(
          view,
          '    val handleCloseAction:',
          '    window.setSoftInputMode',
        ),
      ),
  );
}

// The libraries the Compose host loads, as Argo's Android build resolves them.
const compose = '1.12.1';
const composeLibraries = [
  ['ui', 'ui'],
  ['ui', 'ui-geometry'],
  ['ui', 'ui-graphics'],
  ['ui', 'ui-text'],
  ['ui', 'ui-unit'],
  ['ui', 'ui-util'],
  ['runtime', 'runtime'],
  ['runtime', 'runtime-saveable'],
  ['runtime', 'runtime-annotation'],
  ['runtime', 'runtime-retain'],
  ['foundation', 'foundation'],
  ['foundation', 'foundation-layout'],
  ['animation', 'animation'],
  ['animation', 'animation-core'],
].map(
  ([group, name]) => `androidx.compose.${group}:${name}-android:${compose}`,
);
const libraries = [
  ...composeLibraries,
  ...`
androidx.compose.material3:material3-android:1.5.0-beta01
androidx.compose.material3:material3-ripple-android:1.5.0-beta01
androidx.compose.material:material-ripple-android:1.12.0
androidx.savedstate:savedstate-android:1.4.0
androidx.savedstate:savedstate-compose-android:1.4.0
androidx.lifecycle:lifecycle-runtime-android:2.10.0
androidx.lifecycle:lifecycle-runtime-compose-android:2.10.0
androidx.lifecycle:lifecycle-common-jvm:2.10.0
androidx.lifecycle:lifecycle-viewmodel-android:2.10.0
androidx.lifecycle:lifecycle-viewmodel-savedstate-android:2.10.0
androidx.activity:activity:1.11.0
androidx.collection:collection-jvm:1.5.0
androidx.graphics:graphics-shapes-android:1.1.0
androidx.customview:customview-poolingcontainer:1.0.0
androidx.customview:customview:1.2.0
androidx.autofill:autofill:1.3.0
androidx.core:core:1.18.0
androidx.core:core-ktx:1.18.0
androidx.core:core-viewtree:1.0.0
androidx.arch.core:core-common:2.2.0
androidx.arch.core:core-runtime:2.2.0
androidx.annotation:annotation-jvm:1.10.0
androidx.emoji2:emoji2:1.4.0
androidx.emoji2:emoji2-views-helper:1.4.0
androidx.tracing:tracing:1.2.0
androidx.interpolator:interpolator:1.0.0
androidx.profileinstaller:profileinstaller:1.4.1
androidx.versionedparcelable:versionedparcelable:1.1.1
androidx.window:window:1.5.1
androidx.transition:transition:1.7.0
androidx.fragment:fragment:1.8.9
androidx.appcompat:appcompat:1.7.1
androidx.appcompat:appcompat-resources:1.7.1
androidx.coordinatorlayout:coordinatorlayout:1.2.0
androidx.swiperefreshlayout:swiperefreshlayout:1.1.0
androidx.drawerlayout:drawerlayout:1.1.1
androidx.recyclerview:recyclerview:1.3.2
androidx.vectordrawable:vectordrawable:1.1.0
androidx.vectordrawable:vectordrawable-animated:1.1.0
androidx.cursoradapter:cursoradapter:1.0.0
androidx.dynamicanimation:dynamicanimation:1.1.0
androidx.lifecycle:lifecycle-livedata-core:2.10.0
androidx.loader:loader:1.1.0
androidx.viewpager:viewpager:1.0.0
androidx.fragment:fragment-ktx:1.8.9
org.jetbrains.kotlinx:kotlinx-coroutines-core-jvm:1.10.2
org.jetbrains.kotlinx:kotlinx-coroutines-android:1.10.2
org.jetbrains.kotlin:kotlin-reflect:2.3.0
com.google.android.material:material:1.13.0
com.squareup.okhttp3:okhttp:4.12.1
com.squareup.okio:okio-jvm:3.16.0
com.facebook.react:react-android:0.88.1
com.facebook.fbjni:fbjni:0.7.0
com.facebook.fresco:fbcore:3.7.0
com.facebook.soloader:soloader:0.12.1
com.facebook.soloader:annotation:0.12.1
com.facebook.soloader:nativeloader:0.12.1
com.facebook.yoga:proguard-annotations:1.19.0
com.facebook.infer.annotation:infer-annotation:0.18.0
javax.inject:javax.inject:1
org.jspecify:jspecify:1.0.0
com.google.code.findbugs:jsr305:3.0.2
com.facebook.fresco:fresco:3.7.0
com.facebook.fresco:drawee:3.7.0
com.facebook.fresco:imagepipeline:3.7.0
com.facebook.fresco:imagepipeline-base:3.7.0
com.facebook.fresco:ui-common:3.7.0
com.facebook.fresco:ui-core:3.7.0
com.facebook.fresco:middleware:3.7.0
io.github.expo:expo-modules-v2-react:0.3.0
io.github.expo.pika:pika-api:1.1.0
`
    .trim()
    .split('\n'),
];

const kinds = [
  'attr',
  'id',
  'string',
  'color',
  'dimen',
  'drawable',
  'style',
  'layout',
  'bool',
  'integer',
  'anim',
  'animator',
  'interpolator',
  'font',
  'raw',
  'plurals',
  'array',
  'mipmap',
  'transition',
  'xml',
  'menu',
];
const hex = (value: number): string => `0x${value.toString(16)}`;
const list = (folder: string): string[] =>
  existsSync(folder) ? readdirSync(folder).sort() : [];

/** The direct children of an XML file's root that carry a name: their tag, name and type. */
function children(
  xml: string,
): Array<{ tag: string; name: string; type: string | undefined }> {
  const found: Array<{ tag: string; name: string; type: string | undefined }> =
    [];
  let depth = 0;
  for (const [
    ,
    comment,
    closing,
    tag = '',
    attributes = '',
    empty,
  ] of xml.matchAll(
    /<(!--[\s\S]*?--|\?[\s\S]*?\?)>|<(\/)?([\w.:-]+)((?:"[^"]*"|'[^']*'|[^>"'])*?)(\/)?>/g,
  )) {
    if (comment) continue;
    if (closing) {
      depth -= 1;
      continue;
    }
    const name = /\bname="([^"]*)"/.exec(attributes)?.[1];
    if (depth === 1 && name !== undefined)
      found.push({ tag, name, type: /\btype="([^"]*)"/.exec(attributes)?.[1] });
    if (!empty) depth += 1;
  }
  return found;
}

/**
 * Unpacks the Compose, Expo and React Native class jars that Gradle already cached. No network: a
 * missing artifact is an error naming it. Each AAR's res folder is unpacked for LayoutHost to
 * load, and the libraries share one R table, as an app's merged resources do, with each styleable
 * holding the ids of its attributes.
 */
function libs(out: string, ui: string, core: string, sources: string[]): void {
  const caches = join(homedir(), '.gradle', 'caches');
  const cache = join(caches, 'modules-2', 'files-2.1');
  const jars = join(out, 'jars');
  mkdirSync(jars, { recursive: true });
  const tables = new Map<string, string[]>();
  const folders: string[] = [];
  const unzip = (file: string, entry: string): Buffer =>
    execFileSync('unzip', ['-p', file, entry], { maxBuffer: 1 << 30 });

  const record = (
    name: string,
    manifest: string,
    table: string,
    files: boolean,
    extract: (target: string) => void,
  ): void => {
    const id =
      /package="([^"]+)"/.exec(manifest)?.[1] ?? fail(`${name}: no package`);
    const rows = tables.get(id) ?? [];
    rows.push(
      ...table
        .split('\n')
        .map((row) => row.trim())
        .filter(Boolean),
    );
    tables.set(id, rows);
    if (!files) return;
    extract(join(out, 'res', name.slice(0, -4)));
    folders.push(name.slice(0, -4));
  };

  const unpack = (file: string, name: string): void => {
    if (file.endsWith('.jar')) {
      cpSync(file, join(jars, name));
      return;
    }
    const entries = execFileSync('unzip', ['-Z1', file], {
      encoding: 'utf8',
    }).split('\n');
    writeFileSync(join(jars, name), unzip(file, 'classes.jar'));
    record(
      name,
      unzip(file, 'AndroidManifest.xml').toString(),
      entries.includes('R.txt') ? unzip(file, 'R.txt').toString() : '',
      entries.some((entry) => entry.startsWith('res/') && !entry.endsWith('/')),
      (target) => {
        mkdirSync(target, { recursive: true });
        execFileSync('unzip', ['-q', '-o', file, 'res/*', '-d', target]);
      },
    );
  };

  /** An AAR that Gradle kept only unpacked, in its transforms cache. */
  const unpackExploded = (folder: string, name: string): void => {
    cpSync(join(folder, 'jars', 'classes.jar'), join(jars, name));
    const table = join(folder, 'R.txt');
    record(
      name,
      read(join(folder, 'AndroidManifest.xml')),
      existsSync(table) ? read(table) : '',
      existsSync(join(folder, 'res')),
      (target) =>
        cpSync(join(folder, 'res'), join(target, 'res'), { recursive: true }),
    );
  };

  /** A library that ships as source, such as React Native Screens: its res folder and R names. */
  const unpackSource = (id: string, res: string): void => {
    const rows: string[] = [];
    for (const folder of list(res)) {
      const [kind = ''] = folder.split('-');
      for (const file of list(join(res, folder))) {
        if (kind !== 'values') {
          rows.push(`int ${kind} ${file.split('.')[0]} 0x0`);
          continue;
        }
        for (const item of children(read(join(res, folder, file))))
          rows.push(
            `int ${item.type ?? item.tag} ${item.name.replace(/[.:-]/g, '_')} 0x0`,
          );
      }
    }
    record(`${id}.jar`, `package="${id}"`, rows.join('\n'), true, (target) =>
      cpSync(res, join(target, 'res'), { recursive: true }),
    );
  };

  for (const library of libraries) {
    const [group = '', artifact = '', version = ''] = library.split(':');
    const versions = join(cache, group, artifact, version);
    const found = list(versions)
      .flatMap((hash) =>
        list(join(versions, hash)).map((file) => join(versions, hash, file)),
      )
      .filter(
        (file) =>
          /\.(aar|jar)$/.test(file) &&
          !/sources|javadoc|debug/.test(basename(file)),
      );
    const exploded = found.length
      ? []
      : list(caches)
          .flatMap((each) =>
            list(join(caches, each, 'transforms')).map((hash) =>
              join(
                caches,
                each,
                'transforms',
                hash,
                'transformed',
                `${artifact}-${version}`,
              ),
            ),
          )
          .filter((folder) => existsSync(join(folder, 'jars')))
          .sort();
    const [file] = found;
    const [folder] = exploded;
    if (file) unpack(file, `${artifact}-${version}.jar`);
    else if (folder) unpackExploded(folder, `${artifact}-${version}.jar`);
    else fail(`Not in the local Gradle cache: ${library}`);
  }
  unpack(ui, 'expo-ui.jar');
  for (const source of sources) {
    const at = source.indexOf('=');
    unpackSource(source.slice(0, at), source.slice(at + 1));
  }
  cpSync(core, join(jars, 'expo-modules-core.jar'));

  // AAR styles are not loaded, and Layoutlib cannot resolve an unknown style. Compose builds its
  // dialog window on these two; android.R.style.ThemeOverlay is the framework's empty overlay.
  const ids = new Map<string, number>(
    ['DialogWindowTheme', 'FloatingDialogWindowTheme'].map((name) => [
      `style ${name}`,
      16974407,
    ]),
  );
  const perKind = new Map<string, number>([['style', 2]]);
  const resource = (kind: string, name: string): number => {
    const key = `${kind} ${name}`;
    const known = ids.get(key);
    if (known !== undefined) return known;
    const index = kinds.indexOf(kind);
    if (index < 0) fail(`Unknown resource kind ${kind}`);
    const taken = perKind.get(kind) ?? 0;
    perKind.set(kind, taken + 1);
    const id = 0x7f000000 | ((index + 1) << 16) | taken;
    ids.set(key, id);
    return id;
  };
  const split = (row: string): [string, string, string, string] => {
    const [java = '', kind = '', name = '', ...rest] = row.split(' ');
    return [java, kind, name, rest.join(' ')];
  };

  /**
   * Each styleable's attribute ids, in index order. R.txt lists an array, then its indexes. A
   * framework attribute keeps the id R.txt gives; a library's takes its id in this table.
   */
  const styleables = (rows: string[]): Map<string, number[]> => {
    const arrays = new Map<string, number[]>();
    let current = '';
    for (const row of rows) {
      const [java, kind, name, value] = split(row);
      if (kind !== 'styleable') continue;
      if (java === 'int[]') {
        current = name;
        arrays.set(
          name,
          (value.match(/0x[0-9a-fA-F]+/g) ?? []).map((item) =>
            Number.parseInt(item, 16),
          ),
        );
        continue;
      }
      if (!name.startsWith(`${current}_`))
        fail(`Styleable index ${name} outside ${current}`);
      const attribute = name.slice(current.length + 1);
      const array = arrays.get(current) ?? fail(`No styleable ${current}`);
      if (!attribute.startsWith('android_'))
        array[Number(value)] = resource('attr', attribute);
    }
    return arrays;
  };

  for (const [id, rows] of tables) {
    const groups = new Map<string, string[]>();
    const arrays = styleables(rows);
    for (const row of [...new Set(rows)].sort()) {
      const [java, kind, name, value] = split(row);
      let field = `public static int ${name}=${value};`;
      if (kind !== 'styleable')
        field = `public static int ${name}=${hex(resource(kind, name))};`;
      else if (java === 'int[]')
        field = `public static int[] ${name}={${(arrays.get(name) ?? []).map(hex).join(',')}};`;
      groups.set(kind, [...(groups.get(kind) ?? []), field]);
    }
    const folder = join(out, 'r', ...id.split('.'));
    mkdirSync(folder, { recursive: true });
    const body = [...groups]
      .map(
        ([kind, fields]) =>
          `public static final class ${kind} {${fields.join('')}}\n`,
      )
      .join('');
    writeFileSync(
      join(folder, 'R.java'),
      `package ${id};\npublic final class R {\n${body}}\n`,
    );
  }
  mkdirSync(join(out, 'classes'), { recursive: true });
  // Every id above, for LayoutHost to tell Layoutlib which resource an id names, and the res folders.
  writeFileSync(
    join(out, 'classes', 'aar-ids.tsv'),
    [...ids]
      .filter(([, value]) => value >= 0x7f000000)
      .map(([key, value]) => `${hex(value)}\t${key.replace(' ', '\t')}\n`)
      .join(''),
  );
  writeFileSync(
    join(out, 'classes', 'aar-res.txt'),
    folders.map((folder) => `${resolve(out, 'res', folder, 'res')}\n`).join(''),
  );
}

const [step, ...rest] = process.argv.slice(2);
const [one = '', two = '', three = ''] = rest;
switch (step) {
  case 'back':
    back(one, two);
    break;
  case 'wrapper':
    wrapper(one, two);
    break;
  case 'keyboard':
    keyboard(one, two, three);
    break;
  case 'counter':
    counter(one, two);
    break;
  case 'modal':
    modal(one, two);
    break;
  case 'libs':
    libs(one, two, three, rest.slice(3));
    break;
  default:
    fail(`unknown step ${step}`);
}
