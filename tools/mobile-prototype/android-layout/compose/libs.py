"""Unpack the Compose, Expo and React Native class jars that Gradle already cached.

No network: a missing artifact is an error naming it. Each AAR's res folder is
unpacked for LayoutHost to load, and the libraries share one R table, as an app's
merged resources do, with each styleable holding the ids of its attributes.
"""
import pathlib, re, shutil, sys, zipfile
from xml.etree import ElementTree

cache = pathlib.Path.home() / '.gradle/caches/modules-2/files-2.1'
out = pathlib.Path(sys.argv[1])
ui = pathlib.Path(sys.argv[2])
core = pathlib.Path(sys.argv[3])
compose = '1.12.1'
libs = [(f'androidx.compose.{group}', f'{name}-android', compose) for group, name in [
    ('ui', 'ui'), ('ui', 'ui-geometry'), ('ui', 'ui-graphics'), ('ui', 'ui-text'), ('ui', 'ui-unit'), ('ui', 'ui-util'),
    ('runtime', 'runtime'), ('runtime', 'runtime-saveable'), ('runtime', 'runtime-annotation'), ('runtime', 'runtime-retain'),
    ('foundation', 'foundation'), ('foundation', 'foundation-layout'), ('animation', 'animation'), ('animation', 'animation-core')]]
libs += [tuple(line.split(':')) for line in '''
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
'''.split()]

jars = out / 'jars'
jars.mkdir(parents=True, exist_ok=True)
tables = {}
strings = {}
folders = []


def record(name, manifest, table, values, files, extract):
    package = re.search(r'package="([^"]+)"', manifest)[1]
    tables.setdefault(package, []).extend(row.strip() for row in table.splitlines() if row.strip())
    if values:
        for item in ElementTree.fromstring(values).iter('string'):
            # As aapt reads a value: quotes delimit, a backslash escapes.
            strings[item.get('name')] = re.sub(r'(?<!\\)"|\\(?=.)', '', ''.join(item.itertext()))
    if files:
        extract(out / 'res' / name[:-4])
        folders.append(name[:-4])


def unpack(file, name):
    if file.suffix == '.jar':
        (jars / name).write_bytes(file.read_bytes())
        return
    with zipfile.ZipFile(file) as archive:
        entries = archive.namelist()
        (jars / name).write_bytes(archive.read('classes.jar'))
        files = [entry for entry in entries if entry.startswith('res/') and not entry.endswith('/')]
        record(name, archive.read('AndroidManifest.xml').decode(),
               archive.read('R.txt').decode() if 'R.txt' in entries else '',
               archive.read('res/values/values.xml') if 'res/values/values.xml' in entries else None,
               files, lambda folder: archive.extractall(folder, files))


def unpack_exploded(folder, name):
    """An AAR that Gradle kept only unpacked, in its transforms cache."""
    (jars / name).write_bytes((folder / 'jars/classes.jar').read_bytes())
    table = folder / 'R.txt'
    values = folder / 'res/values/values.xml'
    record(name, (folder / 'AndroidManifest.xml').read_text(), table.read_text() if table.exists() else '',
           values.read_bytes() if values.exists() else None, (folder / 'res').exists(),
           lambda target: shutil.copytree(folder / 'res', target / 'res'))


for group, artifact, version in libs:
    found = [f for f in (cache / group / artifact / version).glob('*/*')
             if f.suffix in ('.aar', '.jar') and not re.search('sources|javadoc|debug', f.name)]
    exploded = [] if found else sorted(cache.parent.parent.glob(f'*/transforms/*/transformed/{artifact}-{version}/jars'))
    if found:
        unpack(found[0], f'{artifact}-{version}.jar')
    elif exploded:
        unpack_exploded(exploded[0].parent, f'{artifact}-{version}.jar')
    else:
        sys.exit(f'Not in the local Gradle cache: {group}:{artifact}:{version}')



def unpack_source(package, res):
    """A library that ships as source, such as React Native Screens: its res folder and R names."""
    rows = []
    for folder in sorted(pathlib.Path(res).iterdir()):
        kind = folder.name.split('-')[0]
        for file in sorted(folder.iterdir()):
            if kind != 'values':
                rows.append(f'int {kind} {file.name.split(".")[0]} 0x0')
                continue
            for item in ElementTree.parse(file).getroot():
                rows.append(f'int {item.get("type", item.tag)} {re.sub("[.:-]", "_", item.get("name"))} 0x0')
    record(package + '.jar', f'package="{package}"', '\n'.join(rows), None, True,
           lambda target: shutil.copytree(res, target / 'res'))


unpack(ui, 'expo-ui.jar')
for source in sys.argv[4:]:
    unpack_source(*source.split('=', 1))
(jars / 'expo-modules-core.jar').write_bytes(core.read_bytes())

kinds = ['attr', 'id', 'string', 'color', 'dimen', 'drawable', 'style', 'layout', 'bool', 'integer', 'anim', 'animator',
         'interpolator', 'font', 'raw', 'plurals', 'array', 'mipmap', 'transition', 'xml', 'menu']
# AAR styles are not loaded, and Layoutlib cannot resolve an unknown style. Compose builds its dialog
# window on these two; android.R.style.ThemeOverlay is the framework's empty overlay.
ids = {('style', name): 16974407 for name in ('DialogWindowTheme', 'FloatingDialogWindowTheme')}


def resource(kind, name):
    key = (kind, name)
    if key not in ids:
        ids[key] = 0x7f000000 | (kinds.index(kind) + 1) << 16 | sum(1 for other in ids if other[0] == kind)
    return ids[key]


def styleables(rows):
    """Each styleable's attribute ids, in index order. R.txt lists an array, then its indexes.

    A framework attribute keeps the id R.txt gives; a library's takes its id in this table.
    """
    arrays = {}
    current = None
    for row in rows:
        java, kind, name, value = row.split(' ', 3)
        if kind != 'styleable':
            continue
        if java == 'int[]':
            current = name
            arrays[name] = [int(item, 16) for item in re.findall(r'0x[0-9a-fA-F]+', value)]
        else:
            attr = name[len(current) + 1:]
            if not name.startswith(current + '_'):
                sys.exit(f'Styleable index {name} outside {current}')
            if not attr.startswith('android_'):
                arrays[current][int(value)] = resource('attr', attr)
    return arrays


for package, rows in tables.items():
    groups = {}
    arrays = styleables(rows)
    for row in sorted(set(rows)):
        java, kind, name, value = row.split(' ', 3)
        if kind != 'styleable':
            field = f'public static int {name}={hex(resource(kind, name))};'
        elif java == 'int[]':
            field = f'public static int[] {name}={{{",".join(map(hex, arrays[name]))}}};'
        else:
            field = f'public static int {name}={value};'
        groups.setdefault(kind, []).append(field)
    folder = out / 'r' / package.replace('.', '/')
    folder.mkdir(parents=True, exist_ok=True)
    body = ''.join(f'public static final class {kind} {{{"".join(fields)}}}\n' for kind, fields in groups.items())
    (folder / 'R.java').write_text(f'package {package};\npublic final class R {{\n{body}}}\n')

(out / 'classes').mkdir(exist_ok=True)
# Every id above, for LayoutHost to tell Layoutlib which resource an id names, and the res folders.
(out / 'classes' / 'aar-ids.tsv').write_text(''.join(f'{hex(value)}\t{kind}\t{name}\n' for (kind, name), value in ids.items() if value >= 0x7f000000))
(out / 'classes' / 'aar-res.txt').write_text(''.join(f'{(out / "res" / folder / "res").resolve()}\n' for folder in folders))
