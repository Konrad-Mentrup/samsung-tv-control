import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

import {
  UpnpVolumeClient,
  UpnpError,
  UpnpTimeoutError,
  UpnpHttpError,
  UpnpResponseError
} from '../lib/upnp-volume.js';

function soapEnvelope(bodyXml) {
  return `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">
  <s:Body>
    ${bodyXml}
  </s:Body>
</s:Envelope>`;
}

function readRequestBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function startFakeServer(handler) {
  const sockets = new Set();
  const server = http.createServer(handler);

  server.on('connection', (socket) => {
    sockets.add(socket);
    socket.on('close', () => sockets.delete(socket));
  });

  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      server.removeListener('error', reject);
      resolve();
    });
  });

  const { port } = server.address();

  return {
    server,
    port,
    close: async () => {
      server.closeAllConnections?.();
      for (const socket of sockets) {
        socket.destroy();
      }
      await new Promise((resolve) => server.close(resolve));
    }
  };
}

test('GetVolume returns { success: true, volume, raw } on valid SOAP response', async (t) => {
  let receivedRequest = null;
  const responseXml = soapEnvelope(`
    <u:GetVolumeResponse xmlns:u="urn:schemas-upnp-org:service:RenderingControl:1">
      <CurrentVolume>42</CurrentVolume>
    </u:GetVolumeResponse>
  `);

  const srv = await startFakeServer(async (req, res) => {
    const body = await readRequestBody(req);
    receivedRequest = {
      method: req.method,
      url: req.url,
      soapAction: req.headers.soapaction,
      body
    };
    res.writeHead(200, { 'Content-Type': 'text/xml; charset="utf-8"' });
    res.end(responseXml);
  });
  t.after(() => srv.close());

  const client = new UpnpVolumeClient({ port: srv.port });
  const result = await client.getVolume('127.0.0.1');

  assert.deepEqual(result, {
    success: true,
    volume: 42,
    raw: responseXml
  });
  assert.equal(receivedRequest.method, 'POST');
  assert.equal(receivedRequest.url, '/upnp/control/RenderingControl1');
  assert.equal(
    receivedRequest.soapAction,
    '"urn:schemas-upnp-org:service:RenderingControl:1#GetVolume"'
  );
  assert.match(receivedRequest.body, /<u:GetVolume\b/);
  assert.match(receivedRequest.body, /<InstanceID>0<\/InstanceID>/);
  assert.match(receivedRequest.body, /<Channel>Master<\/Channel>/);
});

test('SetVolume sends expected SOAP body and returns { success: true, volume, status: 200 }', async (t) => {
  let receivedBody = '';
  let receivedSoapAction = '';
  const responseXml = soapEnvelope(`
    <u:SetVolumeResponse xmlns:u="urn:schemas-upnp-org:service:RenderingControl:1" />
  `);

  const srv = await startFakeServer(async (req, res) => {
    receivedSoapAction = req.headers.soapaction;
    receivedBody = await readRequestBody(req);
    res.writeHead(200, { 'Content-Type': 'text/xml; charset="utf-8"' });
    res.end(responseXml);
  });
  t.after(() => srv.close());

  const client = new UpnpVolumeClient({ port: srv.port });
  const result = await client.setVolume('127.0.0.1', 35);

  assert.deepEqual(result, {
    success: true,
    volume: 35,
    status: 200
  });
  assert.equal(
    receivedSoapAction,
    '"urn:schemas-upnp-org:service:RenderingControl:1#SetVolume"'
  );
  assert.match(receivedBody, /<u:SetVolume\b/);
  assert.match(receivedBody, /<InstanceID>0<\/InstanceID>/);
  assert.match(receivedBody, /<Channel>Master<\/Channel>/);
  assert.match(receivedBody, /<DesiredVolume>35<\/DesiredVolume>/);
});

test('SetVolume clamps values above 100 to 100 and below 0 to 0 in SOAP body and return value', async (t) => {
  const capturedBodies = [];
  const responseXml = soapEnvelope(`
    <u:SetVolumeResponse xmlns:u="urn:schemas-upnp-org:service:RenderingControl:1" />
  `);

  const srv = await startFakeServer(async (req, res) => {
    capturedBodies.push(await readRequestBody(req));
    res.writeHead(200, { 'Content-Type': 'text/xml; charset="utf-8"' });
    res.end(responseXml);
  });
  t.after(() => srv.close());

  const client = new UpnpVolumeClient({ port: srv.port });

  const highResult = await client.setVolume('127.0.0.1', 150);
  assert.deepEqual(highResult, { success: true, volume: 100, status: 200 });
  assert.match(capturedBodies[0], /<DesiredVolume>100<\/DesiredVolume>/);

  const lowResult = await client.setVolume('127.0.0.1', -5);
  assert.deepEqual(lowResult, { success: true, volume: 0, status: 200 });
  assert.match(capturedBodies[1], /<DesiredVolume>0<\/DesiredVolume>/);
});

test('GetMute maps CurrentMute "1" to true and "0" to false with { success: true, mute, raw }', async (t) => {
  const responses = [
    soapEnvelope(`
      <u:GetMuteResponse xmlns:u="urn:schemas-upnp-org:service:RenderingControl:1">
        <CurrentMute>1</CurrentMute>
      </u:GetMuteResponse>
    `),
    soapEnvelope(`
      <u:GetMuteResponse xmlns:u="urn:schemas-upnp-org:service:RenderingControl:1">
        <CurrentMute>0</CurrentMute>
      </u:GetMuteResponse>
    `)
  ];
  let callIndex = 0;

  const srv = await startFakeServer(async (req, res) => {
    await readRequestBody(req);
    const xml = responses[callIndex++];
    res.writeHead(200, { 'Content-Type': 'text/xml; charset="utf-8"' });
    res.end(xml);
  });
  t.after(() => srv.close());

  const client = new UpnpVolumeClient({ port: srv.port });

  const muted = await client.getMute('127.0.0.1');
  assert.deepEqual(muted, { success: true, mute: true, raw: responses[0] });

  const unmuted = await client.getMute('127.0.0.1');
  assert.deepEqual(unmuted, { success: true, mute: false, raw: responses[1] });
});

test('SetMute sends <DesiredMute>1</DesiredMute> for true and <DesiredMute>0</DesiredMute> for false', async (t) => {
  const capturedBodies = [];
  const responseXml = soapEnvelope(`
    <u:SetMuteResponse xmlns:u="urn:schemas-upnp-org:service:RenderingControl:1" />
  `);

  const srv = await startFakeServer(async (req, res) => {
    capturedBodies.push(await readRequestBody(req));
    res.writeHead(200, { 'Content-Type': 'text/xml; charset="utf-8"' });
    res.end(responseXml);
  });
  t.after(() => srv.close());

  const client = new UpnpVolumeClient({ port: srv.port });

  const muteOn = await client.setMute('127.0.0.1', true);
  assert.deepEqual(muteOn, { success: true, mute: true, status: 200 });
  assert.match(capturedBodies[0], /<DesiredMute>1<\/DesiredMute>/);

  const muteOff = await client.setMute('127.0.0.1', false);
  assert.deepEqual(muteOff, { success: true, mute: false, status: 200 });
  assert.match(capturedBodies[1], /<DesiredMute>0<\/DesiredMute>/);
});

test('HTTP 500 throws UpnpHttpError with status 500 and isTimeout false', async (t) => {
  const srv = await startFakeServer(async (req, res) => {
    await readRequestBody(req);
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Internal Server Error');
  });
  t.after(() => srv.close());

  const client = new UpnpVolumeClient({
    port: srv.port,
    controlPath: '/upnp/control/TestRenderingControl'
  });

  await assert.rejects(
    () => client.getVolume('127.0.0.1'),
    (err) => {
      assert.ok(err instanceof UpnpHttpError);
      assert.ok(err instanceof UpnpError);
      assert.equal(err.status, 500);
      assert.equal(err.isTimeout, false);
      return true;
    }
  );
});

test('Unresponsive server triggers UpnpTimeoutError with isTimeout true', async (t) => {
  const srv = await startFakeServer((_req, _res) => {
    // Deliberately never respond so AbortSignal.timeout(timeoutMs) fires.
  });
  t.after(() => srv.close());

  const client = new UpnpVolumeClient({
    port: srv.port,
    timeoutMs: 80
  });

  await assert.rejects(
    () => client.getVolume('127.0.0.1'),
    (err) => {
      assert.ok(err instanceof UpnpTimeoutError);
      assert.ok(err instanceof UpnpError);
      assert.equal(err.isTimeout, true);
      return true;
    }
  );
});

test('Malformed XML response throws UpnpResponseError with isTimeout false', async (t) => {
  const srv = await startFakeServer(async (req, res) => {
    await readRequestBody(req);
    res.writeHead(200, { 'Content-Type': 'text/xml; charset="utf-8"' });
    res.end('<s:Envelope><s:Body><CurrentVolume>42</unclosed>');
  });
  t.after(() => srv.close());

  const client = new UpnpVolumeClient({
    port: srv.port,
    controlPath: '/upnp/control/TestRenderingControl'
  });

  await assert.rejects(
    () => client.getVolume('127.0.0.1'),
    (err) => {
      assert.ok(err instanceof UpnpResponseError);
      assert.ok(err instanceof UpnpError);
      assert.equal(err.isTimeout, false);
      return true;
    }
  );
});

test('GetVolume falls back to RenderingControl discovery on non-timeout failure and retries', async (t) => {
  const discoveryXml = `<?xml version="1.0" encoding="utf-8"?>
<root xmlns="urn:schemas-upnp-org:device-1-0">
  <device>
    <serviceList>
      <service>
        <serviceType>urn:schemas-upnp-org:service:RenderingControl:1</serviceType>
        <controlURL>/upnp/control/DiscoveredRenderingControl</controlURL>
      </service>
    </serviceList>
  </device>
</root>`;

  const validVolumeXml = soapEnvelope(`
    <u:GetVolumeResponse xmlns:u="urn:schemas-upnp-org:service:RenderingControl:1">
      <CurrentVolume>18</CurrentVolume>
    </u:GetVolumeResponse>
  `);

  const srv = await startFakeServer(async (req, res) => {
    await readRequestBody(req);
    if (req.url === '/upnp/control/RenderingControl1') {
      res.writeHead(404, { 'Content-Type': 'text/plain' });
      res.end('Not Found');
      return;
    }
    if (req.url === '/dmr/SamsungMRDesc.xml') {
      res.writeHead(200, { 'Content-Type': 'text/xml; charset="utf-8"' });
      res.end(discoveryXml);
      return;
    }
    if (req.url === '/upnp/control/DiscoveredRenderingControl') {
      res.writeHead(200, { 'Content-Type': 'text/xml; charset="utf-8"' });
      res.end(validVolumeXml);
      return;
    }
    res.writeHead(404);
    res.end();
  });
  t.after(() => srv.close());

  const client = new UpnpVolumeClient({ port: srv.port });
  const result = await client.getVolume('127.0.0.1');

  assert.deepEqual(result, {
    success: true,
    volume: 18,
    raw: validVolumeXml
  });
  assert.equal(client.controlPath, '/upnp/control/DiscoveredRenderingControl');
});
