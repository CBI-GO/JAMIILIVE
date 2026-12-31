import { expect, test } from 'vitest';
import { choices } from './sound.js';
const d = (kind, deviceId, label) => ({ kind, deviceId, label });
test('Android moves the sound with its microphones; computers list speakers; iPhone gives no choice', () => {
  const phone = [d('audioinput', 'default', 'Default'), d('audioinput', '1', 'Speakerphone'), d('audioinput', '2', 'Headset earpiece'), d('audioinput', '3', 'Bluetooth headset'), d('audiooutput', 'default', 'Default')];
  expect(choices(phone, { android: true })).toEqual([{ id: '1', name: 'Loudspeaker', by: 'mic', loud: true }, { id: '2', name: 'Phone at my ear', by: 'mic', loud: false }, { id: '3', name: 'Bluetooth', by: 'mic', loud: false }]);
  expect(choices([d('audiooutput', 'default', 'Default'), d('audiooutput', 'a', 'Realtek (0bda:1234)'), d('audiooutput', 'b', 'HDMI')]).map((x) => [x.name, x.by])).toEqual([['Realtek', 'sink'], ['HDMI', 'sink']]);
  expect(choices([d('audioinput', '1', 'iPhone Microphone')], { sink: false })).toEqual([]);
});
