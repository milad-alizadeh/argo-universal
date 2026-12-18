import fs from 'node:fs';
import Module from 'node:module';
import path from 'node:path';

const attributesByTag = {
  path: [
    'd',
    'stroke',
    'strokeWidth',
    'strokeLinejoin',
    'strokeLinecap',
    'fill',
  ],
  circle: ['cx', 'cy', 'r', 'fill'],
  rect: ['width', 'height', 'fill', 'transform'],
  g: ['clipPath'],
  defs: [],
  clipPath: ['id'],
};

function validate(type, attributes) {
  const allowed = attributesByTag[type];

  for (const name of Object.keys(attributes)) {
    if (!allowed.includes(name))
      throw new Error('Unsupported SVG ' + type + ' ' + name);
  }
}

function svgElement({ type, props }) {
  if (!Object.hasOwn(attributesByTag, type))
    throw new Error('Unsupported Android SVG element');
  const { children, ...attributes } = props;

  validate(type, attributes);

  return { type, ...attributes, children: children.map(svgElement) };
}

export function androidSvg(req, React) {
  const file = path.join(
    path.dirname(req.resolve('react-native-svg/package.json')),
    'lib/commonjs/xml.js',
  );

  const tags = Object.fromEntries(
    Object.keys(attributesByTag).map((name) => [name, name]),
  );

  tags.svg = ({ xml, width, height, viewBox, fill, children, ...options }) => {
    for (const name of Object.keys(options)) {
      if (name !== 'xmlns' && name !== 'onError')
        throw new Error('Unsupported SVG root ' + name);
    }

    const vector = { viewBox, fill, children: children.map(svgElement) };

    return React.createElement('View', {
      asset: xml.trim(),
      vector,
      style: { width: Number(width), height: Number(height) },
    });
  };

  const mod = new Module(file);
  mod.require = (name) => {
    if (name === 'react') return React;

    if (name === './xmlTags') return { tags };

    if (name === './utils/fetchData') return {};
    throw new Error('Unsupported SVG import ' + name);
  };

  mod._compile(fs.readFileSync(file, 'utf8'), file);
  console.error('source react-native-svg/lib/commonjs/xml.js');

  return {
    SvgXml(props) {
      if (/href|<!|<script|url\((?!#)/i.test(props.xml))
        throw new Error('Unsupported SVG');

      return React.createElement(mod.exports.SvgXml, {
        ...props,
        onError(error) {
          throw error;
        },
      });
    },
  };
}
