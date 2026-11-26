import { XMLParser, XMLValidator } from 'fast-xml-parser';
import logger from './logger.js';

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  attributeNamePrefix: '@_',
  removeNSPrefix: true
});

const DEFAULT_UPNP_PORT = 9197;
const DEFAULT_CONTROL_PATH = '/upnp/control/RenderingControl1';
const SERVICE_TYPE = 'urn:schemas-upnp-org:service:RenderingControl:1';
const DEFAULT_TIMEOUT_MS = 3000;
const DISCOVERY_TIMEOUT_MS = 1200;

const TIMEOUT_ERROR_NAMES = new Set([
  'TimeoutError',
  'AbortError',
  'HeadersTimeoutError',
  'BodyTimeoutError',
  'ConnectTimeoutError'
]);

const TIMEOUT_ERROR_CODES = new Set([
  'ABORT_ERR',
  'ETIMEDOUT',
  'UND_ERR_HEADERS_TIMEOUT',
  'UND_ERR_BODY_TIMEOUT',
  'UND_ERR_CONNECT_TIMEOUT'
]);

export class UpnpError extends Error {
  constructor(message, options = {}) {
    super(message, options.cause ? { cause: options.cause } : undefined);
    this.name = new.target.name;
    this.isTimeout = false;
  }
}

export class UpnpTimeoutError extends UpnpError {
  constructor(message, options = {}) {
    super(message, options);
    this.isTimeout = true;
  }
}

export class UpnpHttpError extends UpnpError {
  constructor(status, message, options = {}) {
    super(message, options);
    this.status = status;
  }
}

export class UpnpResponseError extends UpnpError {
  constructor(message, options = {}) {
    super(message, options);
  }
}

function isTimeoutError(err) {
  let current = err;
  while (current && typeof current === 'object') {
    if (TIMEOUT_ERROR_NAMES.has(current.name) || TIMEOUT_ERROR_CODES.has(current.code)) {
      return true;
    }
    current = current.cause;
  }
  return false;
}

function sanitizeIp(ip) {
  return String(ip).replace(/^https?:\/\//, '').replace(/\/.*$/, '').trim();
}

function escapeXml(value) {
  return String(value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function buildSoapEnvelope(action, args = {}) {
  const bodyFields = Object.entries(args)
    .map(([key, value]) => `<${key}>${escapeXml(value)}</${key}>`)
    .join('');

  return `<?xml version="1.0" encoding="utf-8"?>
<s:Envelope xmlns:s="http://schemas.xmlsoap.org/soap/envelope/" s:encodingStyle="http://schemas.xmlsoap.org/soap/encoding/">
  <s:Body>
    <u:${action} xmlns:u="${SERVICE_TYPE}">
      ${bodyFields}
    </u:${action}>
  </s:Body>
</s:Envelope>`;
}

function findTagInObject(obj, tagName) {
  if (!obj || typeof obj !== 'object') return null;
  if (Object.hasOwn(obj, tagName)) return obj[tagName];

  for (const val of Object.values(obj)) {
    const found = findTagInObject(val, tagName);
    if (found !== null) return found;
  }
  return null;
}

function extractSoapField(body, responseTag, fieldName) {
  const direct = body?.[responseTag]?.[fieldName];
  if (direct !== undefined && direct !== null && direct !== '') {
    return direct;
  }
  const fallback = findTagInObject(body, fieldName);
  if (fallback !== undefined && fallback !== null && fallback !== '') {
    return fallback;
  }
  return null;
}

/**
 * Sends a UPnP SOAP request with timeout handling and validated XML parsing.
 */
async function soapCall(ip, port, controlPath, action, args = {}, timeoutMs = DEFAULT_TIMEOUT_MS) {
  const cleanIp = sanitizeIp(ip);
  const normalizedPath = controlPath.startsWith('/') ? controlPath : `/${controlPath}`;
  const url = `http://${cleanIp}:${port}${normalizedPath}`;
  const soapPayload = buildSoapEnvelope(action, args);
  const startTime = Date.now();

  try {
    const res = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'text/xml; charset="utf-8"',
        'SOAPAction': `"${SERVICE_TYPE}#${action}"`,
        'User-Agent': 'SamsungTizenTool/1.0 DLNADOC/1.50'
      },
      body: soapPayload,
      // AbortSignal.timeout covers both connection/headers and reading the response body.
      signal: AbortSignal.timeout(timeoutMs)
    });

    if (!res.ok) {
      await res.body?.cancel?.().catch(() => {});
      throw new UpnpHttpError(res.status, `SOAP HTTP error ${res.status} (${res.statusText || 'Unknown'}) for ${action}`);
    }

    const rawText = await res.text();
    if (!rawText || !rawText.trim()) {
      throw new UpnpResponseError(`Empty SOAP XML response for ${action}`);
    }

    // XMLValidator prevents XMLParser.parse from silently accepting malformed XML.
    const validation = XMLValidator.validate(rawText);
    if (validation !== true) {
      throw new UpnpResponseError(
        `Invalid SOAP XML response for ${action}: ${validation.err?.msg || 'malformed XML'}`
      );
    }

    const parsed = xmlParser.parse(rawText);
    const body = parsed?.Envelope?.Body;
    if (!body || typeof body !== 'object') {
      throw new UpnpResponseError(`Missing SOAP Body in response for ${action}`);
    }
    if (Object.hasOwn(body, 'Fault')) {
      throw new UpnpResponseError(`SOAP Fault returned for ${action}`);
    }

    const durationMs = Date.now() - startTime;
    logger.soap(`SOAP ${action} -> ${res.status} (${durationMs}ms)`, {
      action,
      status: res.status,
      durationMs
    });

    return {
      status: res.status,
      body,
      raw: rawText,
      durationMs
    };
  } catch (err) {
    const durationMs = Date.now() - startTime;

    if (err instanceof UpnpError) {
      const errorStatus = err instanceof UpnpHttpError ? err.status : 'RESPONSE_ERROR';
      logger.error('SOAP', `${action} failed (${errorStatus}, ${durationMs}ms): ${err.message}`, {
        action,
        status: errorStatus,
        durationMs
      });
      throw err;
    }

    if (isTimeoutError(err)) {
      const timeoutErr = new UpnpTimeoutError(
        `SOAP call ${action} timed out after ${timeoutMs}ms (TV port ${port} did not respond)`,
        { cause: err }
      );
      logger.error('SOAP', `${action} timed out (${durationMs}ms)`, {
        action,
        status: 'TIMEOUT',
        durationMs
      });
      throw timeoutErr;
    }

    const networkErr = new UpnpError(
      `SOAP call ${action} failed on ${url}: ${err?.message || 'Unknown error'}`,
      { cause: err }
    );
    logger.error('SOAP', `${action} failed (${durationMs}ms): ${networkErr.message}`, {
      action,
      status: err?.code || 'NETWORK_ERROR',
      durationMs
    });
    throw networkErr;
  }
}

function parseVolumeFromBody(body) {
  const rawVolume = extractSoapField(body, 'GetVolumeResponse', 'CurrentVolume');
  if (rawVolume === null) {
    throw new UpnpResponseError('CurrentVolume tag missing in SOAP response');
  }

  const volume = Number.parseInt(String(rawVolume), 10);
  if (!Number.isFinite(volume)) {
    throw new UpnpResponseError(`Invalid CurrentVolume value in SOAP response: ${rawVolume}`);
  }
  return volume;
}

export class UpnpVolumeClient {
  constructor(options = {}) {
    this.port = options.port || DEFAULT_UPNP_PORT;
    this.controlPath = options.controlPath || DEFAULT_CONTROL_PATH;
    this.timeoutMs = options.timeoutMs || DEFAULT_TIMEOUT_MS;
  }

  async resolveControlPath(ip, preferredPort = this.port) {
    const cleanIp = sanitizeIp(ip);
    // Depending on the Samsung model year, RenderingControl is exposed on port 9197 or 7676 with different paths.
    const candidateUrls = [
      `http://${cleanIp}:${preferredPort}/dmr/SamsungMRDesc.xml`,
      `http://${cleanIp}:${preferredPort}/upnp/device.xml`,
      `http://${cleanIp}:7676/smp_2_`,
      `http://${cleanIp}:7676/dmr/SamsungMRDesc.xml`
    ];

    for (const descUrl of candidateUrls) {
      try {
        const res = await fetch(descUrl, { signal: AbortSignal.timeout(DISCOVERY_TIMEOUT_MS) });
        if (!res.ok) continue;

        const xml = await res.text();
        if (!xml.includes('RenderingControl') || XMLValidator.validate(xml) !== true) continue;

        const parsed = xmlParser.parse(xml);
        const controlUrl = findRenderingControlUrl(parsed);
        if (controlUrl) {
          this.controlPath = String(controlUrl).trim();
          logger.success('UPNP', `Auto-discovered RenderingControl URL: ${this.controlPath} from ${descUrl}`);
          return this.controlPath;
        }
      } catch {
        // Try the next candidate discovery endpoint.
      }
    }

    return this.controlPath;
  }

  async getVolume(ip, port = this.port, controlPath = this.controlPath) {
    const args = { InstanceID: 0, Channel: 'Master' };
    try {
      const res = await soapCall(ip, port, controlPath, 'GetVolume', args, this.timeoutMs);
      const volume = parseVolumeFromBody(res.body);
      logger.info('UPNP', `TV Current Volume: ${volume}%`);
      return { success: true, volume, raw: res.raw };
    } catch (err) {
      // Only run discovery fallback when the TV actually responded (not on timeout).
      if (!err?.isTimeout && controlPath === DEFAULT_CONTROL_PATH) {
        logger.warn('UPNP', 'GetVolume failed on default path, checking service description...');
        try {
          const resolved = await this.resolveControlPath(ip, port);
          if (resolved && resolved !== DEFAULT_CONTROL_PATH) {
            const retryRes = await soapCall(ip, port, resolved, 'GetVolume', args, this.timeoutMs);
            const volume = parseVolumeFromBody(retryRes.body);
            logger.info('UPNP', `TV Current Volume: ${volume}%`);
            return { success: true, volume, raw: retryRes.raw };
          }
        } catch {
          // Re-throw the original error if discovery or retry fails.
        }
      }
      throw err;
    }
  }

  async setVolume(ip, targetVolume, port = this.port, controlPath = this.controlPath) {
    const numeric = Number(targetVolume);
    if (targetVolume === null || targetVolume === '' || typeof targetVolume === 'boolean' || !Number.isFinite(numeric)) {
      throw new UpnpError(`Invalid targetVolume: ${targetVolume}`);
    }

    const vol = Math.max(0, Math.min(100, Math.round(numeric)));
    const args = { InstanceID: 0, Channel: 'Master', DesiredVolume: vol };

    logger.info('UPNP', `Setting volume to ${vol}% via UPnP RenderingControl`);
    const res = await soapCall(ip, port, controlPath, 'SetVolume', args, this.timeoutMs);
    return {
      success: true,
      volume: vol,
      status: res.status
    };
  }

  async getMute(ip, port = this.port, controlPath = this.controlPath) {
    const args = { InstanceID: 0, Channel: 'Master' };
    const res = await soapCall(ip, port, controlPath, 'GetMute', args, this.timeoutMs);
    const rawMute = extractSoapField(res.body, 'GetMuteResponse', 'CurrentMute');

    if (rawMute === null) {
      throw new UpnpResponseError('CurrentMute tag missing in SOAP response');
    }

    const normalized = String(rawMute).trim().toLowerCase();
    const isMuted = normalized === '1' || normalized === 'true';
    return {
      success: true,
      mute: isMuted,
      raw: res.raw
    };
  }

  async setMute(ip, mute, port = this.port, controlPath = this.controlPath) {
    const isMuted = Boolean(mute);
    const desired = isMuted ? '1' : '0';
    const args = { InstanceID: 0, Channel: 'Master', DesiredMute: desired };

    logger.info('UPNP', `Setting Mute=${desired} via UPnP RenderingControl`);
    const res = await soapCall(ip, port, controlPath, 'SetMute', args, this.timeoutMs);
    return {
      success: true,
      mute: isMuted,
      status: res.status
    };
  }
}

function findRenderingControlUrl(obj) {
  if (!obj || typeof obj !== 'object') return null;
  if (obj.serviceType && String(obj.serviceType).includes('RenderingControl:1') && obj.controlURL) {
    return obj.controlURL;
  }
  for (const val of Object.values(obj)) {
    const found = findRenderingControlUrl(val);
    if (found) return found;
  }
  return null;
}

export const upnpClient = new UpnpVolumeClient();
export default upnpClient;
