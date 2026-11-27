import { describe, expect, it } from 'vitest';
import { reply } from '../src/hello';

describe('reply', () => {
  it('greets by name and says nothing was sent', () => {
    expect(reply('Chris')).toBe('Hello, Chris. Nothing was sent: this page has no server.');
  });
  it('trims the name', () => {
    expect(reply('  Chris \n')).toBe(reply('Chris'));
  });
  it('asks for a name when there is none', () => {
    expect(reply('')).toBe('Type a name first.');
  });
  it('treats a name of only spaces as none', () => {
    expect(reply('   \t ')).toBe('Type a name first.');
  });
  it('keeps what is inside the name, markup and all, as plain text', () => {
    expect(reply('<b>x</b>')).toBe('Hello, <b>x</b>. Nothing was sent: this page has no server.');
  });
});
