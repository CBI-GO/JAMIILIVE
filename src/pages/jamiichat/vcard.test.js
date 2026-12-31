import { expect, test } from 'vitest';
import { readContacts } from './vcard.js';

test('reads files of iPhone and Android', () => {
  const file = ['BEGIN:VCARD', 'VERSION:3.0', 'N:Otieno;Brian;;;', 'FN:Brian Otieno', 'item1.TEL;type=CELL:+254 712 000 002', 'TEL;type=HOME:0733000002', 'EMAIL;type=INTERNET:b@example.com', 'END:VCARD',
    'BEGIN:VCARD', 'VERSION:2.1', 'N;CHARSET=UTF-8;ENCODING=QUOTED-PRINTABLE:Wanj=C3=A9;Amina;;;', 'TEL;CELL:0712000001', 'END:VCARD', 'BEGIN:VCARD', 'FN:No number', 'END:VCARD'].join('\r\n');
  expect(readContacts(file)).toEqual([{ name: 'Brian Otieno', numbers: ['+254 712 000 002', '0733000002'], email: 'b@example.com' }, { name: 'Amina Wanjé', numbers: ['0712000001'], email: '' }]);
  expect(readContacts('hello')).toEqual([]);
});
