import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { assertDatabaseTargetAllowed } from './db-safety.mjs';
import { assertDisposable, parsePgUrl } from './docker-pg.mjs';

const ROOT = resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const WEB_PORT = 3100;
const API_PORT = 18787;
const CDP_PORT = 9223;
const BASE = `http://127.0.0.1:${WEB_PORT}`;
const API_BASE = `http://127.0.0.1:${API_PORT}`;
const ARTIFACTS = process.env.E2E_ARTIFACT_DIR ?? join(tmpdir(), 'opencode', 'stage19-artifacts');
mkdirSync(ARTIFACTS, { recursive: true });

assertDatabaseTargetAllowed('browser E2E');
const credential = parsePgUrl(process.env.DATABASE_URL);
assertDisposable(credential.database);
if (!/e2e|acceptance/.test(credential.database)) {
  throw new Error('Browser E2E requires a database name containing e2e or acceptance');
}

const processes = [];
function spawnLogged(name, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: options.cwd ?? ROOT,
    env: { ...process.env, ...(options.env ?? {}) },
    stdio: ['ignore', 'pipe', 'pipe'],
    shell: options.shell ?? false,
  });
  processes.push(child);
  child.stdout.on('data', (chunk) => process.env.E2E_VERBOSE && process.stdout.write(`[${name}] ${chunk}`));
  child.stderr.on('data', (chunk) => process.stderr.write(`[${name}] ${chunk}`));
  child.on('error', (error) => process.stderr.write(`[${name}] spawn error: ${error.message}\n`));
  child.on('exit', (code, signal) => {
    if (process.env.E2E_VERBOSE && code !== 0) {
      process.stderr.write(`[${name}] exited code=${code} signal=${signal}\n`);
    }
  });
  return child;
}

async function waitForHttp(url, timeoutMs = 90000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await fetch(url);
      if (response.status < 500) return response;
    } catch {
      // Server not ready yet.
    }
    await new Promise((resolveSleep) => setTimeout(resolveSleep, 500));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

function assert(condition, message) {
  if (!condition) throw new Error(message);
}

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.nextId = 1;
    this.pending = new Map();
    ws.addEventListener('message', (event) => {
      const message = JSON.parse(String(event.data));
      if (!message.id) return;
      const pending = this.pending.get(message.id);
      if (!pending) return;
      this.pending.delete(message.id);
      clearTimeout(pending.timer);
      if (message.error) pending.reject(new Error(JSON.stringify(message.error)));
      else pending.resolve(message.result);
    });
    ws.addEventListener('close', () => {
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error('CDP WebSocket closed'));
      }
      this.pending.clear();
    });
    ws.addEventListener('error', (event) => {
      for (const pending of this.pending.values()) {
        clearTimeout(pending.timer);
        pending.reject(new Error(`CDP WebSocket error: ${event.message || 'unknown'}`));
      }
      this.pending.clear();
    });
  }

  send(method, params = {}, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params, ...(sessionId ? { sessionId } : {}) };
    return new Promise((resolvePromise, rejectPromise) => {
      const timer = setTimeout(() => {
        if (this.pending.delete(id)) rejectPromise(new Error(`CDP timeout: ${method}`));
      }, 30000);
      this.pending.set(id, { resolve: resolvePromise, reject: rejectPromise, timer });
      try {
        this.ws.send(JSON.stringify(payload));
      } catch (error) {
        clearTimeout(timer);
        this.pending.delete(id);
        rejectPromise(error);
      }
    });
  }
}

let cdp;
const results = [];
let lastTaskAt = Date.now();
function record(id, status, details = '') {
  const elapsedMs = Date.now() - lastTaskAt;
  lastTaskAt = Date.now();
  const entry = { id, status, details, elapsedMs };
  results.push(entry);
  if (status === 'FAIL') process.exitCode = 1;
  console.log(`${id}: ${status} (${elapsedMs} ms)${details ? ` — ${details}` : ''}`);
}

const PAGE_HELPER = `
window.__e2e = (() => {
  const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim();
  const visible = (el) => {
    if (!el) return false;
    const rect = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    return rect.width > 0 && rect.height > 0 && style.display !== 'none' && style.visibility !== 'hidden';
  };
  const elements = (selector) => [...document.querySelectorAll(selector)].filter(visible);
  const textOf = (el) => norm(el.innerText || el.value || el.getAttribute('aria-label') || '');
  const setValue = (el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set;
    if (setter) setter.call(el, value); else el.value = value;
    el.dispatchEvent(new Event('input', { bubbles: true }));
    el.dispatchEvent(new Event('change', { bubbles: true }));
  };
  const clickable = () => elements('button, a, [role="button"], input[type="button"], input[type="submit"]');
  const byText = (text, exact = false) => clickable().find((el) => {
    const value = textOf(el);
    return exact ? value === text : value.includes(text);
  });
  return {
    norm,
    visible,
    byText,
    text: () => document.body?.innerText || '',
    setValue,
    clickText: (text, exact = false) => {
      const el = byText(text, exact);
      if (!el || el.disabled) return false;
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    },
    clickWithin: (needle, text) => {
      const el = clickable().find((button) => {
        if (textOf(button).toLowerCase() !== text.toLowerCase()) return false;
        let parent = button;
        for (let i = 0; i < 7 && parent; i += 1, parent = parent.parentElement) {
          if (norm(parent.innerText).toLowerCase().includes(needle.toLowerCase())) return true;
        }
        return false;
      });
      if (!el || el.disabled) return false;
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    },
    clickContaining: (needle) => {
      const el = clickable().find((button) => textOf(button).includes(needle));
      if (!el || el.disabled) return false;
      el.scrollIntoView({ block: 'center' });
      el.click();
      return true;
    },
    fillId: (id, value) => {
      const el = document.getElementById(id);
      if (!el) return false;
      setValue(el, value);
      return true;
    },
    fillPlaceholder: (placeholder, value) => {
      const el = [...document.querySelectorAll('input, textarea')].find((item) => item.placeholder === placeholder);
      if (!el) return false;
      setValue(el, value);
      return true;
    },
    fillLabel: (label, value) => {
      const labels = [...document.querySelectorAll('label')];
      const found = labels.find((item) => norm(item.innerText).toLowerCase().includes(label.toLowerCase()));
      if (!found) return false;
      const el = found.htmlFor ? document.getElementById(found.htmlFor) : found.parentElement?.querySelector('input, textarea, select');
      if (!el) return false;
      setValue(el, value);
      return true;
    },
    selectLabel: (label, value) => {
      const labels = [...document.querySelectorAll('label')];
      const found = labels.find((item) => norm(item.innerText).toLowerCase().includes(label.toLowerCase()));
      if (!found) return false;
      const el = found.htmlFor ? document.getElementById(found.htmlFor) : found.parentElement?.querySelector('select');
      if (!el) return false;
      setValue(el, String(value));
      return true;
    },
    valueByLabel: (label) => {
      const labels = [...document.querySelectorAll('label')];
      const found = labels.find((item) => norm(item.innerText).toLowerCase().includes(label.toLowerCase()));
      if (!found) return '';
      const el = found.htmlFor ? document.getElementById(found.htmlFor) : found.parentElement?.querySelector('input, textarea, select');
      return el?.value || '';
    },
    cartText: (needle) => {
      const cards = [...document.querySelectorAll('.card')];
      const panel = cards.find((card) => norm(card.innerText).startsWith('Keranjang'));
      return panel ? norm(panel.innerText) : '';
    },
    hasHorizontalOverflow: () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
  };
})();
`;

class Page {
  constructor(sessionId, name) {
    this.sessionId = sessionId;
    this.name = name;
  }

  async eval(expression) {
    const ensured = await cdp.send(
      'Runtime.evaluate',
      { expression: `if (!window.__e2e) { ${PAGE_HELPER} } true`, awaitPromise: true, returnByValue: true },
      this.sessionId,
    );
    void ensured;
    const response = await cdp.send(
      'Runtime.evaluate',
      { expression, awaitPromise: true, returnByValue: true },
      this.sessionId,
    );
    if (response.exceptionDetails) {
      const detail = response.exceptionDetails.exception?.description || response.exceptionDetails.text || 'evaluation failed';
      throw new Error(`${this.name}: ${detail}`);
    }
    return response.result.value;
  }

  async goto(path) {
    await cdp.send('Page.navigate', { url: `${BASE}${path}` }, this.sessionId);
    await this.waitFor('document.readyState === "complete"', `navigate ${path}`);
    await this.eval('true');
  }

  async waitFor(predicate, label, timeoutMs = 20000) {
    const deadline = Date.now() + timeoutMs;
    while (Date.now() < deadline) {
      try {
        if (await this.eval(`Boolean(${predicate})`)) return;
      } catch {
        // Navigation can invalidate the context temporarily.
      }
      await new Promise((resolveSleep) => setTimeout(resolveSleep, 250));
    }
    const body = await this.eval('window.__e2e ? window.__e2e.text().slice(0, 600) : document.body?.innerText?.slice(0, 600)').catch(() => '');
    throw new Error(`${this.name}: timed out waiting for ${label}\nBody: ${body}`);
  }

  async waitText(text, timeoutMs = 20000) {
    await this.waitFor(
      `window.__e2e && window.__e2e.text().toLowerCase().includes(${JSON.stringify(text.toLowerCase())})`,
      `text ${text}`,
      timeoutMs,
    );
  }

  async waitStatus(status, timeoutMs = 20000) {
    await this.waitFor(
      `!!document.querySelector('[data-status=${JSON.stringify(status)}]')`,
      `status ${status}`,
      timeoutMs,
    );
  }

  async screenshot(name) {
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png', captureBeyondViewport: false }, this.sessionId);
    const file = join(ARTIFACTS, `${name}.png`);
    writeFileSync(file, Buffer.from(shot.data, 'base64'));
    return file;
  }

  async setViewport(width, height, mobile = false) {
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width,
      height,
      deviceScaleFactor: 1,
      mobile,
    }, this.sessionId);
  }
}

async function createPage(name, width, height, mobile = false) {
  const { browserContextId } = await cdp.send('Target.createBrowserContext');
  const { targetId } = await cdp.send('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId } = await cdp.send('Target.attachToTarget', { targetId, flatten: true });
  await cdp.send('Page.enable', {}, sessionId);
  await cdp.send('Runtime.enable', {}, sessionId);
  await cdp.send('Network.enable', {}, sessionId);
  const page = new Page(sessionId, name);
  await page.setViewport(width, height, mobile);
  return page;
}

async function typeIntoId(page, id, text) {
  await page.eval(`document.getElementById(${JSON.stringify(id)})?.focus()`);
  await cdp.send('Input.insertText', { text }, page.sessionId);
  await page.eval(`document.getElementById(${JSON.stringify(id)})?.blur()`);
}

async function login(page, email, marker) {
  await page.goto('/login');
  await page.waitFor('document.getElementById("email")', 'login form');
  await page.waitFor(
    `Object.keys(document.getElementById('email') || {}).some((k) => k.startsWith('__reactProps'))`,
    'login hydrated',
  );
  await typeIntoId(page, 'email', email);
  await typeIntoId(page, 'password', 'password123');
  await page.waitFor(
    `document.getElementById('email')?.value === ${JSON.stringify(email)} && document.getElementById('password')?.value === 'password123'`,
    'login fields populated',
  );
  assert(
    await page.eval(`(() => { const form = document.querySelector('form'); if (!form || typeof form.requestSubmit !== 'function') return false; form.requestSubmit(); return true; })()`),
    'login submit failed',
  );
  await page.waitFor(`location.pathname === '/dashboard'`, 'dashboard redirect');
  await page.waitText(marker);
}

async function apiFetch(page, path, method, body) {
  return page.eval(`(async () => {
    const csrf = document.cookie.match(/(?:^|;\\s*)warkop_csrf=([^;]+)/)?.[1] || '';
    const r = await fetch(${JSON.stringify(path)}, {
      method: ${JSON.stringify(method)},
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', 'x-csrf-token': decodeURIComponent(csrf) },
      body: ${body === undefined ? 'undefined' : JSON.stringify(JSON.stringify(body))},
    });
    const text = await r.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch { data = text; }
    return { status: r.status, data };
  })()`);
}

async function logout(page) {
  assert(await page.eval(`window.__e2e.clickText('Keluar')`), 'logout click failed');
  await page.waitFor(`location.pathname === '/login'`, 'logout redirect');
}

async function main() {
  const env = {
    ...process.env,
    API_PORT: String(API_PORT),
    NODE_ENV: 'test',
    WEB_ORIGIN: BASE,
  };
  const api = spawnLogged('api', 'bun', ['apps/api/src/index.ts'], { env });
  const web = spawnLogged('web', 'npx', ['next', 'start', '-p', String(WEB_PORT)], {
    cwd: join(ROOT, 'apps', 'web'),
    env: { ...env, API_ORIGIN: API_BASE },
    shell: process.platform === 'win32',
  });
  void api;
  void web;

  await waitForHttp(`${API_BASE}/health`);
  await waitForHttp(`${BASE}/login`);

  const chromePath = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
  const profile = join(tmpdir(), `opencode-chrome-e2e-${Date.now()}`);
  const chrome = spawnLogged('chrome', chromePath, [
    '--headless=new',
    '--disable-gpu',
    '--no-sandbox',
    '--remote-debugging-port=9223',
    '--remote-debugging-address=127.0.0.1',
    `--user-data-dir=${profile}`,
    'about:blank',
  ]);
  processes.push(chrome);

  const versionResponse = await waitForHttp('http://127.0.0.1:9223/json/version');
  const version = await versionResponse.json();
  const ws = new WebSocket(version.webSocketDebuggerUrl);
  await new Promise((resolvePromise, rejectPromise) => {
    ws.addEventListener('open', resolvePromise, { once: true });
    ws.addEventListener('error', rejectPromise, { once: true });
  });
  cdp = new Cdp(ws);

  const customer = await createPage('customer', 390, 844, true);
  const waiter = await createPage('waiter', 1280, 800);
  const kitchen = await createPage('kitchen', 1280, 800);
  const cashier = await createPage('cashier', 1280, 800);
  const ownerA = await createPage('ownerA', 768, 1024);
  const ownerB = await createPage('ownerB', 1280, 800);

  // A. Customer ordering (mobile first, then desktop status view).
  await customer.goto('/t/invalid-table-token-123456');
  await customer.waitText('Terjadi masalah');
  assert(!(await customer.eval(`window.__e2e.text().includes('E2E A')`)), 'invalid token leaked tenant A');
  await customer.screenshot('stage19-customer-invalid-mobile');
  record('A-invalid-token', 'PASS', 'invalid token shows error without tenant data');

  await customer.goto('/t/e2e-table-token-a-01');
  await customer.waitText('E2E A');
  await customer.waitText('E2E A Meja 01');
  await customer.waitText('E2E A Kopi Susu');
  assert(await customer.eval(`window.__e2e.clickWithin('E2E A Kopi Susu', '+ Tambah')`), 'mobile add failed');
  await customer.waitFor(`window.__e2e.text().includes('1 item')`, 'mobile cart count 1');
  await customer.screenshot('stage19-customer-mobile-cart');
  record('A-mobile-context', 'PASS', 'mobile menu, tenant/table context, and cart count visible');

  await customer.setViewport(1280, 800, false);
  await customer.goto('/t/e2e-table-token-a-01'); // Cart is component-local; reload below re-adds cleanly.
  await customer.waitText('E2E A Kopi Susu');
  assert(await customer.eval(`window.__e2e.clickWithin('E2E A Kopi Susu', '+ Tambah')`), 'desktop add failed');
  await customer.waitFor(`window.__e2e.cartText('E2E A Kopi Susu').includes('1')`, 'cart quantity 1');
  assert(await customer.eval(`window.__e2e.clickWithin('E2E A Kopi Susu', '+')`), 'cart plus failed');
  await customer.waitFor(`window.__e2e.cartText('E2E A Kopi Susu').includes('Rp 24.000')`, 'cart quantity 2 total');
  assert(await customer.eval(`window.__e2e.clickWithin('E2E A Kopi Susu', '−')`), 'cart minus failed');
  await customer.waitFor(`window.__e2e.cartText('E2E A Kopi Susu').includes('Rp 12.000')`, 'cart quantity 1 after minus');
  assert(await customer.eval(`window.__e2e.clickWithin('E2E A Kopi Susu', '−')`), 'cart remove failed');
  await customer.waitFor(`window.__e2e.cartText('E2E A Kopi Susu').includes('Belum ada item')`, 'cart empty after removal');
  assert(await customer.eval(`window.__e2e.clickWithin('E2E A Kopi Susu', '+ Tambah')`), 're-add 1 failed');
  assert(await customer.eval(`window.__e2e.clickWithin('E2E A Kopi Susu', '+ Tambah')`), 're-add 2 failed');
  await customer.waitFor(`window.__e2e.cartText('E2E A Kopi Susu').includes('Rp 24.000')`, 'final cart total');
  assert(await customer.eval(`window.__e2e.fillPlaceholder('Catatan, mis. less sugar', 'less sugar')`), 'line note fill failed');
  assert(await customer.eval(`window.__e2e.fillPlaceholder('Contoh: bukan es', 'bukan es')`), 'order note fill failed');
  await customer.screenshot('stage19-customer-desktop-cart');
  assert(await customer.eval(`window.__e2e.clickText('Kirim pesanan', true)`), 'submit failed');
  await customer.waitText('Pesanan terkirim');
  const customerBody = await customer.eval(`window.__e2e.text()`);
  const orderNumber = customerBody.match(/ORD-[A-Z0-9-]+/)?.[0];
  assert(orderNumber, 'order number not found');
  const statusHref = await customer.eval(`document.querySelector('a[href^="/o/"]')?.getAttribute('href')`);
  assert(statusHref, 'status link missing');
  assert(await customer.eval(`window.__e2e.clickText('Lihat status pesanan')`), 'status link click failed');
  await customer.waitFor(`location.pathname.startsWith('/o/')`, 'status page navigation');
  await customer.waitStatus('SUBMITTED');
  await customer.screenshot('stage19-customer-status-submitted');
  record('A-customer-order', 'PASS', orderNumber);

  // B. Waiter accepts; kitchen/waiter concurrent start is serialized by the backend.
  await login(waiter, 'e2e-a-waiter@test.local', 'Waiter');
  const waiterText = await waiter.eval(`window.__e2e.text()`);
  assert(!waiterText.includes('Kasir & Bill'), 'waiter unexpectedly has cashier navigation');
  await waiter.goto('/orders');
  await waiter.waitText(orderNumber);
  assert(await waiter.eval(`window.__e2e.clickText('Terima', true)`), 'waiter accept failed');
  await waiter.waitStatus('ACCEPTED');
  record('B-waiter-accept', 'PASS', 'waiter login and accept');

  await login(kitchen, 'e2e-a-kitchen@test.local', 'Dapur');
  await kitchen.goto('/orders');
  await kitchen.waitText(orderNumber);
  const kitchenNav = await kitchen.eval(`window.__e2e.text()`);
  assert(!kitchenNav.includes('Kasir & Bill'), 'kitchen unexpectedly has cashier navigation');
  const kitchenOrders = await kitchen.eval(`(async () => { const r = await fetch('/api/staff/orders?limit=5'); const j = await r.json(); return j.orders; })()`);
  assert(kitchenOrders[0].total === null && kitchenOrders[0].financialsRedacted === true, 'kitchen financial redaction failed');
  assert(kitchenOrders[0].items[0].unitPrice === null, 'kitchen line price leaked');
  record('C-kitchen-financial-redaction', 'PASS', 'kitchen API totals and line prices are redacted');

  const [waiterClick, kitchenClick] = await Promise.all([
    waiter.eval(`window.__e2e.clickText('Mulai buat', true)`),
    kitchen.eval(`window.__e2e.clickText('Mulai buat', true)`),
  ]);
  assert(waiterClick && kitchenClick, 'concurrent start clicks failed');
  await waiter.waitStatus('PREPARING');
  await kitchen.waitStatus('PREPARING');
  record('B-stale-transition', 'PASS', 'concurrent start attempts serialized to one PREPARING state');

  await kitchen.goto('/orders');
  await kitchen.waitFor(`window.__e2e.byText('Siap disajikan', true)`, 'kitchen ready button');
  assert(await kitchen.eval(`window.__e2e.clickText('Siap disajikan', true)`), 'kitchen ready failed');
  await kitchen.waitStatus('READY');
  await customer.eval(`location.reload(); true`);
  await customer.waitStatus('READY');
  record('C-kitchen-ready', 'PASS', 'kitchen ready visible to customer');

  await waiter.goto('/orders');
  await waiter.waitFor(`window.__e2e.byText('Tandai tersaji', true)`, 'waiter served button');
  assert(await waiter.eval(`window.__e2e.clickText('Tandai tersaji', true)`), 'waiter served failed');
  await waiter.waitFor(`(async () => {
    const j = await fetch('/api/staff/orders?limit=5').then((r) => r.json());
    return j.orders?.some((o) => o.status === 'SERVED');
  })()`, 'served status persisted');
  await kitchen.goto('/orders');
  await kitchen.waitFor(`!window.__e2e.text().includes(${JSON.stringify(orderNumber)})`, 'served order leaves active queue');
  record('B-C-served-sync', 'PASS', 'served order leaves kitchen active queue');

  // D. Cashier: QRIS first, duplicate cash attempt blocked, verify, close.
  await login(cashier, 'e2e-a-cashier@test.local', 'Kasir');
  await cashier.goto('/bills');
  await cashier.waitText('Shift kasir');
  if ((await cashier.eval(`window.__e2e.text().includes('Belum ada shift aktif')`))) {
    assert(await cashier.eval(`window.__e2e.fillLabel('Kas awal', '50000')`), 'opening cash fill failed');
    assert(await cashier.eval(`window.__e2e.clickText('Buka shift', true)`), 'open shift failed');
    await cashier.waitText('Tutup shift');
  }
  await cashier.waitText('E2E A Meja 01');
  assert(await cashier.eval(`window.__e2e.clickContaining('E2E A Meja 01')`), 'select bill failed');
  await cashier.waitText('Total tagihan');
  await cashier.waitText('Rp 24.000');
  assert(await cashier.eval(`window.__e2e.clickText('Buat tagihan QRIS', true)`), 'create QRIS failed');
  await cashier.waitStatus('PENDING_VERIFICATION');
  await cashier.goto('/bills');
  await cashier.waitText('E2E A Meja 01');
  assert(await cashier.eval(`window.__e2e.clickContaining('E2E A Meja 01')`), 'reselect bill after QRIS failed');
  await cashier.waitStatus('PENDING_VERIFICATION');
  assert(await cashier.eval(`window.__e2e.fillLabel('Uang diterima', '24000')`), 'cash tender fill failed');
  assert(await cashier.eval(`window.__e2e.clickText('Catat pembayaran', true)`), 'duplicate cash click failed');
  await cashier.waitText('Masih ada pembayaran QRIS');
  record('D-QRIS-pending-blocks-cash', 'PASS', 'pending QRIS prevents duplicate cash collection in UI flow');
  assert(await cashier.eval(`window.__e2e.clickText('Verifikasi', true)`), 'verify QRIS failed');
  await cashier.waitStatus('PAID');
  await cashier.waitFor(`!window.__e2e.byText('Verifikasi', true)`, 'verify button removed after PAID');
  record('D-QRIS-verified', 'PASS', 'manual QRIS verification; verify action disappears');

  assert(await cashier.eval(`window.__e2e.clickText('Tutup sesi & meja', true)`), 'close session failed');
  await cashier.waitText('Sesi ditutup');

  // D2. Waiter creates a second order; cashier underpayment rejected, cash accepted.
  await waiter.goto('/orders');
  await waiter.waitFor(`window.__e2e.byText('+ Pesanan baru', true)`, 'waiter create button');
  assert(await waiter.eval(`window.__e2e.clickText('+ Pesanan baru', true)`), 'waiter create open failed');
  await waiter.waitText('Pesanan baru (waiter)');
  await waiter.waitFor(`window.__e2e.byText('+ Tambah')`, 'waiter item add button', 15000);
  assert(await waiter.eval(`window.__e2e.clickWithin('E2E A Kopi Susu', '+ Tambah')`), 'waiter item add failed');
  await waiter.waitFor(`window.__e2e.text().includes('Kirim · Rp 12.000')`, 'waiter create total');
  assert(await waiter.eval(`window.__e2e.clickContaining('Kirim ·')`), 'waiter create submit failed');
  await waiter.waitText('Pesanan waiter berhasil dibuat');
  record('B-waiter-create', 'PASS', 'waiter-assisted order created from browser');

  await cashier.goto('/bills');
  await cashier.waitText('E2E A Meja 01');
  assert(await cashier.eval(`window.__e2e.clickContaining('E2E A Meja 01')`), 'select second bill failed');
  await cashier.waitText('Rp 12.000');
  assert(await cashier.eval(`window.__e2e.fillLabel('Uang diterima', '11000')`), 'underpayment fill failed');
  assert(await cashier.eval(`window.__e2e.clickText('Catat pembayaran', true)`), 'underpayment click failed');
  await cashier.waitText('Uang tunai harus minimal');
  assert(await cashier.eval(`window.__e2e.fillLabel('Uang diterima', '13000')`), 'cash tender fill failed');
  assert(await cashier.eval(`window.__e2e.clickText('Catat pembayaran', true)`), 'cash record failed');
  await cashier.waitStatus('PAID');
  await cashier.waitText('kembalian Rp 1.000');
  assert(await cashier.eval(`window.__e2e.clickText('Tutup sesi & meja', true)`), 'close second session failed');
  await cashier.waitText('Sesi ditutup');
  record('D-cash-payment', 'PASS', 'underpayment rejected; Rp 13.000 tender recorded with Rp 1.000 change');

  assert(await cashier.eval(`window.__e2e.fillLabel('Uang di laci', '62000')`), 'closing cash fill failed');
  assert(await cashier.eval(`window.__e2e.clickText('Tutup shift', true)`), 'close shift failed');
  await cashier.waitFor(`window.__e2e.text().includes('Memuat kasir') === false`, 'cashier reload after shift close');
  const { createPrismaClient: createVerifierClient } = await import('./prisma-client.mjs');
  const verifierDb = await createVerifierClient();
  const shift = await verifierDb.shift.findFirst({ orderBy: { openedAt: 'desc' } });
  await verifierDb.$disconnect();
  assert(shift && shift.status === 'CLOSED', 'shift not closed');
  assert(shift.expectedCash === 62000 && shift.variance === 0, `shift totals mismatch: ${JSON.stringify(shift)}`);
  const summary = JSON.parse(shift.summary);
  assert(summary.cashSales === 12000 && summary.qrisSales === 24000 && summary.totalCollected === 36000, `shift summary mismatch: ${shift.summary}`);
  await cashier.screenshot('stage19-cashier-shift-closed');
  record('D-shift-close', 'PASS', 'expected cash 62000; cash 12000; QRIS 24000');

  // E. Owner A.
  await login(ownerA, 'e2e-a-owner@test.local', 'Owner');
  await ownerA.goto('/menu');
  await ownerA.waitText('E2E A Kopi Susu');
  const availabilityState = async () => ownerA.eval(`(async () => {
    const r = await fetch('/api/public/tables/e2e-table-token-a-01/menu');
    const j = await r.json();
    return j.categories?.[0]?.items?.[0]?.isAvailable;
  })()`);
  assert((await availabilityState()) === true, 'item initially unavailable');
  const itemId = await ownerA.eval(`(async () => {
    const r = await fetch('/api/owner/categories');
    const j = await r.json();
    return j.categories?.[0]?.items?.[0]?.id;
  })()`);
  assert(itemId, 'owner cannot read menu item id');
  assert((await apiFetch(ownerA, `/api/owner/menu-items/${itemId}`, 'PATCH', { isAvailable: false })).status === 200, 'availability pause failed');
  assert((await availabilityState()) === false, 'item unavailable state');
  assert((await apiFetch(ownerA, `/api/owner/menu-items/${itemId}`, 'PATCH', { isAvailable: true })).status === 200, 'availability restore failed');
  assert((await availabilityState()) === true, 'item available state');
  record('E-owner-menu-availability', 'PASS', 'availability toggled unavailable and restored');

  await ownerA.goto('/admin/tables');
  await ownerA.waitText('QR Meja');
  const createdTable = await apiFetch(ownerA, '/api/owner/tables', 'POST', {
    tableNumber: '91',
    displayName: 'E2E Meja 91',
  });
  assert(createdTable.status === 201 && createdTable.data?.publicToken, 'create table failed');
  await ownerA.goto('/admin/tables');
  await ownerA.waitText('E2E Meja 91');
  record('E-owner-table-create', 'PASS', 'new table and one-time QR link created');

  await ownerA.goto('/staff');
  await ownerA.waitText('Tambah staf');
  const createdStaff = await apiFetch(ownerA, '/api/owner/members', 'POST', {
    name: 'E2E Extra',
    email: 'e2e-extra@test.local',
    password: 'password123',
    role: 'WAITER',
  });
  assert(createdStaff.status === 201, `staff add failed: ${JSON.stringify(createdStaff.data)}`);
  await ownerA.goto('/staff');
  await ownerA.waitText('e2e-extra@test.local');
  record('E-owner-staff-create', 'PASS', 'staff member created with WAITER role');

  await ownerA.goto('/settings');
  await ownerA.waitText('Pengaturan');
  const zoneBefore = await ownerA.eval(`window.__e2e.valueByLabel('Timezone')`);
  assert((await apiFetch(ownerA, '/api/owner/settings', 'PATCH', { timezone: 'UTC' })).status === 200, 'timezone save failed');
  const zoneFromApi = await apiFetch(ownerA, '/api/owner/settings', 'GET');
  assert(zoneFromApi.data?.timezone === 'UTC', `timezone not persisted: ${JSON.stringify(zoneFromApi.data)}`);
  await ownerA.goto('/settings');
  await ownerA.waitFor(`window.__e2e.valueByLabel('Timezone') === 'UTC'`, 'timezone rendered as UTC');
  assert((await apiFetch(ownerA, '/api/owner/settings', 'PATCH', { timezone: 'Asia/Jakarta' })).status === 200, 'timezone restore failed');
  record('E-owner-timezone', 'PASS', `timezone changed from ${zoneBefore} to UTC and restored`);

  await ownerA.goto('/reports');
  await ownerA.waitText('Penjualan terkumpul');
  await ownerA.waitText('Rp 36.000');
  await ownerA.screenshot('stage19-owner-reports-tablet');
  record('E-owner-report', 'PASS', 'collected Rp 36.000 visible');

  await ownerA.goto('/audit');
  await ownerA.waitText('PAYMENT CASH RECORDED');
  record('E-owner-audit', 'PASS', 'payment audit history visible');

  await waiter.goto('/reports');
  await waiter.waitFor(`!window.__e2e.text().includes('Penjualan terkumpul')`, 'waiter report denial', 10000).catch(() => undefined);
  const waiterReportText = await waiter.eval(`window.__e2e.text()`);
  assert(!waiterReportText.includes('Penjualan terkumpul'), 'waiter accessed owner report');
  record('E-unauthorized-report', 'PASS', 'waiter cannot view owner report figures');

  // F. Tenant B isolation in browser and API fetch.
  await login(ownerB, 'e2e-b-owner@test.local', 'Owner');
  await ownerB.goto('/dashboard');
  await ownerB.waitText('E2E B');
  assert(!(await ownerB.eval(`window.__e2e.text().includes('E2E A Kopi Susu')`)), 'tenant B leaked tenant A item');
  await ownerB.goto('/menu');
  await ownerB.waitText('E2E B Kopi Susu');
  assert(!(await ownerB.eval(`window.__e2e.text().includes('E2E A Kopi Susu')`)), 'tenant B menu leaked A');
  await ownerB.goto('/orders');
  await ownerB.waitFor(`window.__e2e.text().includes('Tidak ada pesanan')`, 'tenant B empty orders', 15000);
  const crossTenant = await ownerB.eval(`(async () => {
    const orders = await fetch('/api/staff/orders?limit=5').then(r => r.json());
    const tenantAId = window.__tenantBProbe || '';
    return { orders: orders.orders?.length ?? -1, customerAVisible: JSON.stringify(orders).includes('E2E A') };
  })()`);
  assert(crossTenant.orders === 0 && crossTenant.customerAVisible === false, 'tenant B API isolation failed');
  record('F-tenant-isolation', 'PASS', 'tenant B browser/API views contain no tenant A data');

  await customer.goto('/t/e2e-table-token-b-01');
  await customer.waitText('E2E B Kopi Susu');
  assert(!(await customer.eval(`window.__e2e.text().includes('E2E A Kopi Susu')`)), 'public B menu leaked A');
  record('F-public-token-isolation', 'PASS', 'public B token shows only tenant B menu');

  // Revoke tenant A token in browser, then verify customer access is denied.
  await ownerA.goto('/admin/tables');
  await ownerA.waitText('E2E A Meja 01');
  assert(await ownerA.eval(`(() => { const rows = [...document.querySelectorAll('tr')]; const row = rows.find(r => r.innerText.includes('E2E A Meja 01')); const btn = row ? [...row.querySelectorAll('button')].find(b => b.innerText.includes('Cabut')) : null; if (!btn) return false; btn.click(); return true; })()`), 'revoke click failed');
  await ownerA.waitText('Token QR dinonaktifkan');
  await customer.goto('/t/e2e-table-token-a-01');
  await customer.waitText('Terjadi masalah');
  record('A-revoked-token', 'PASS', 'revoked table QR no longer exposes menu');

  const overflow = await ownerA.eval(`window.__e2e.hasHorizontalOverflow()`);
  record('UI-owner-tablet-overflow', overflow ? 'FAIL' : 'PASS', `horizontalOverflow=${overflow}`);

  const { createPrismaClient } = await import('./prisma-client.mjs');
  const db = await createPrismaClient();
  try {
    const tenantAOrders = await db.order.findMany({ where: { total: { gt: 0 } }, select: { tenantId: true, total: true, status: true, tableSessionId: true } });
    const tenantAPayments = await db.payment.findMany({ select: { tenantId: true, amount: true, status: true } });
    const billed = tenantAOrders.filter((o) => o.status !== 'CANCELLED').reduce((sum, o) => sum + o.total, 0);
    const collected = tenantAPayments.filter((p) => p.status === 'PAID').reduce((sum, p) => sum + p.amount, 0);
    const sessions = await db.tableSession.findMany({ select: { status: true } });
    const shifts = await db.shift.findMany({ select: { status: true, openingCash: true, expectedCash: true, closingCash: true, variance: true } });
    console.log(JSON.stringify({ dbInvariant: { billed, collected, balance: billed - collected, sessions: sessions.map((s) => s.status), shifts }, results }));
    assert(billed === 36000 && collected === 36000 && billed - collected === 0, 'financial invariant failed');
    assert(sessions.every((s) => s.status === 'CLOSED'), 'not all sessions closed');
    assert(shifts.length === 1 && shifts[0].status === 'CLOSED' && shifts[0].expectedCash === 62000 && shifts[0].variance === 0, 'shift invariant failed');
  } finally {
    await db.$disconnect();
  }

  const failedResults = results.filter((result) => result.status === 'FAIL');
  const ok = failedResults.length === 0;
  if (!ok) process.exitCode = 1;
  console.log(JSON.stringify({ ok, artifacts: ARTIFACTS, results }));
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(() => {
    for (const child of processes) {
      try {
        if (process.platform === 'win32' && child.pid) {
          spawnSync('taskkill', ['/PID', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
        } else {
          child.kill();
        }
      } catch { /* already exited */ }
    }
  });
