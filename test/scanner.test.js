import test from 'node:test';
import assert from 'node:assert/strict';

import { parseProcNetArp, getArpTableIps } from '../lib/scanner.js';

test('parseProcNetArp extracts active unicast peers and skips incomplete or multicast rows', () => {
  const sample = [
    'IP address       HW type     Flags       HW address            Mask     Device',
    '192.168.178.1    0x1         0x2         e0:28:6d:c6:eb:2b     *        enp42s0',
    '192.168.178.83   0x1         0x0         00:00:00:00:00:00     *        enp42s0',
    '224.0.0.251      0x1         0x2         01:00:5e:00:00:fb     *        enp42s0',
    '192.168.178.255  0x1         0x2         ff:ff:ff:ff:ff:ff     *        enp42s0',
    '169.254.10.42    0x1         0x2         aa:bb:cc:dd:ee:ff     *        eth0'
  ].join('\n');

  const entries = parseProcNetArp(sample);
  assert.deepEqual(entries, [
    { ip: '192.168.178.1', mac: 'e0:28:6d:c6:eb:2b', type: 'enp42s0' },
    { ip: '169.254.10.42', mac: 'aa:bb:cc:dd:ee:ff', type: 'eth0' }
  ]);
});

test('getArpTableIps returns an array of valid neighbor entries on current OS', async () => {
  const entries = await getArpTableIps();
  assert.ok(Array.isArray(entries));
  for (const entry of entries) {
    assert.match(entry.ip, /^\d{1,3}(?:\.\d{1,3}){3}$/);
    assert.ok(entry.mac && entry.mac !== '00:00:00:00:00:00');
  }
});
