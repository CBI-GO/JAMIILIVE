/**
 * Where the sound of a call comes out: loudspeaker, earpiece, Bluetooth, earphones.
 *   computers and some phones: every speaker is in the list, and we choose one for each voice (setSinkId)
 *   Android Chrome: the list of MICROPHONES says "Speakerphone", "Headset earpiece", "Bluetooth"; choosing one moves the sound too
 *   iPhone: the browser gives no choice, so there is no button
 */
const nameOf = (label) => (/speaker ?phone|loud/i.test(label) ? 'Loudspeaker' : /earpiece/i.test(label) ? 'Phone at my ear' : /bluetooth/i.test(label) ? 'Bluetooth' : /headset|headphone|wired/i.test(label) ? 'Earphones' : label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)$/i, '') || 'Speaker');
export function choices(devices, { sink = true, android = false } = {}) {
  const real = devices.filter((d) => d.deviceId && !['default', 'communications'].includes(d.deviceId)), tidy = (list, by) => list.map((d) => ({ id: d.deviceId, name: nameOf(d.label), by, loud: nameOf(d.label) === 'Loudspeaker' }));
  const outs = real.filter((d) => d.kind === 'audiooutput'); if (sink && outs.length > 1) return tidy(outs, 'sink');
  const ins = android ? real.filter((d) => d.kind === 'audioinput' && /speaker|earpiece|bluetooth|headset|headphone|wired/i.test(d.label)) : [];
  return ins.length > 1 ? tidy(ins, 'mic') : [];
}
export async function soundChoices() {
  try { return choices(await navigator.mediaDevices.enumerateDevices(), { sink: 'setSinkId' in HTMLMediaElement.prototype, android: /android/i.test(navigator.userAgent) }); } catch { return []; }
}
