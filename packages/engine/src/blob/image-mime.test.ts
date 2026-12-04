import { describe, expect, it } from 'vitest';
import { sniffImageMime } from './image-mime';

const hex = (text: string): Buffer =>
  Buffer.from(text.replaceAll(' ', ''), 'hex');

const text = (value: string): Buffer => Buffer.from(value, 'utf8');

// An ISO base media file starts with a box size, `ftyp`, then its major brand.
const ftyp = (brand: string): Buffer =>
  Buffer.concat([hex('0000001c'), text('ftyp'), text(brand), hex('00000000')]);

// A BMP file header, then the size of the BITMAPINFOHEADER that follows it.
const bmp = Buffer.concat([
  text('BM'),
  hex('3e000000 0000 0000 36000000 28000000'),
]);

describe('sniffImageMime', () => {
  it.each([
    ['image/png', hex('89504e470d0a1a0a')],
    ['image/jpeg', hex('ffd8ffe0')],
    ['image/gif', text('GIF89a')],
    [
      'image/webp',
      Buffer.concat([text('RIFF'), hex('00000000'), text('WEBP')]),
    ],
    ['image/avif', ftyp('avif')],
    ['image/avif', ftyp('avis')],
    ['image/heic', ftyp('heic')],
    ['image/heic', ftyp('heix')],
    ['image/heif', ftyp('mif1')],
    ['image/x-icon', hex('00000100 0100 1010')],
    ['image/bmp', bmp],
  ])('reads %s from its first bytes', (mime, bytes) => {
    expect(sniffImageMime(bytes)).toBe(mime);
  });

  it.each([
    ['a bare root', '<svg xmlns="http://www.w3.org/2000/svg"/>'],
    [
      'an XML declaration',
      '<?xml version="1.0"?>\n<svg viewBox="0 0 1 1"></svg>',
    ],
    ['a comment and a doctype', '﻿<!-- icon -->\n<!DOCTYPE svg>\n  <svg></svg>'],
  ])('reads an SVG that opens with %s', (_, source) => {
    expect(sniffImageMime(text(source))).toBe('image/svg+xml');
  });

  it.each([
    ['an HTML page', '<!doctype html><html><svg></svg></html>'],
    ['plain text', 'BMW service notes'],
    ['a video', ftyp('isom').toString('latin1')],
    ['an empty file', ''],
  ])('reads %s as no image', (_, source) => {
    expect(sniffImageMime(Buffer.from(source, 'latin1'))).toBeUndefined();
  });
});
