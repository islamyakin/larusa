// Pembungkus tipis Chrome DevTools Protocol untuk tes E2E, tanpa dependensi tambahan.
import { spawn } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const CHROME = process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
export const BASE = process.env.BASE_URL ?? 'http://localhost:8000';
export const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

export async function launch(port = 9400 + Math.floor(Math.random() * 400)) {
    const dir = mkdtempSync(join(tmpdir(), 'larusa-e2e-'));
    const proc = spawn(
        CHROME,
        [
            '--headless=new',
            `--remote-debugging-port=${port}`,
            `--user-data-dir=${dir}`,
            '--window-size=1440,900',
            'about:blank',
        ],
        { stdio: 'ignore' },
    );
    let targets;
    for (let i = 0; i < 60 && !targets; i++) {
        try {
            targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
        } catch {
            await sleep(250);
        }
    }
    if (!targets) throw new Error('Chrome tidak bisa dijalankan. Set CHROME_PATH.');
    const ws = new WebSocket(targets.find((t) => t.type === 'page').webSocketDebuggerUrl);
    await new Promise((resolve) => (ws.onopen = resolve));

    let id = 0;
    const pending = new Map();
    const problems = [];
    ws.onmessage = (message) => {
        const data = JSON.parse(message.data);
        if (data.id && pending.has(data.id)) pending.get(data.id)(data.result ?? data.error);
        if (data.method === 'Runtime.exceptionThrown') {
            const d = data.params.exceptionDetails;
            problems.push(`exception: ${d.exception?.description ?? d.text}`);
        }
        if (data.method === 'Runtime.consoleAPICalled' && data.params.type === 'error') {
            problems.push(`console.error: ${data.params.args.map((a) => a.value ?? a.description).join(' ')}`);
        }
        if (data.method === 'Network.responseReceived') {
            const { url, status } = data.params.response;
            if (status >= 400 && url.startsWith(BASE)) problems.push(`HTTP ${status}: ${url}`);
        }
    };
    const send = (method, params = {}) =>
        new Promise((resolve) => {
            const n = ++id;
            pending.set(n, resolve);
            ws.send(JSON.stringify({ id: n, method, params }));
        });

    await send('Runtime.enable');
    await send('Network.enable');
    await send('Page.enable');

    const page = {
        problems,
        send,
        async goto(path = '/') {
            problems.length = 0;
            await send('Page.navigate', { url: BASE + path });
            await page.waitFor(`document.readyState === 'complete' && !!document.querySelector('#top')`, 15000);
            await sleep(500);
        },
        async eval(expression) {
            const result = await send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
            if (result.exceptionDetails)
                throw new Error(result.exceptionDetails.exception?.description ?? 'eval gagal');
            return result.result?.value;
        },
        async waitFor(expression, timeout = 5000) {
            const end = Date.now() + timeout;
            while (Date.now() < end) {
                try {
                    if (await page.eval(expression)) return true;
                } catch {
                    // halaman masih berpindah
                }
                await sleep(100);
            }
            throw new Error(`waitFor timeout: ${expression}`);
        },
        viewport: (width, height, mobile = false) =>
            send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 1, mobile }),
        click: (selector, text) =>
            page.eval(
                `(() => { const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(e => ${text === undefined ? 'true' : `e.textContent.trim().startsWith(${JSON.stringify(text)})`}); if (!el) throw new Error('tidak ada: ' + ${JSON.stringify(selector + ' ' + (text ?? ''))}); el.click(); return true; })()`,
            ),
        setValue: (selector, value) =>
            page.eval(
                `(() => { const el = document.querySelector(${JSON.stringify(selector)}); const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : el instanceof HTMLSelectElement ? HTMLSelectElement : HTMLInputElement; Object.getOwnPropertyDescriptor(proto.prototype, 'value').set.call(el, ${JSON.stringify(value)}); el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input', { bubbles: true })); return true; })()`,
            ),
        mouse: (type, x, y) =>
            send('Input.dispatchMouseEvent', {
                type,
                x,
                y,
                button: 'left',
                buttons: type === 'mouseReleased' ? 0 : 1,
                clickCount: 1,
            }),
        key: (type, key, modifiers = 0, extra = {}) =>
            send('Input.dispatchKeyEvent', { type, key, modifiers, ...extra }),
        async axe() {
            const source = readFileSync(join(process.cwd(), 'node_modules/axe-core/axe.min.js'), 'utf8');
            await page.eval(source);
            return page.eval(
                `axe.run(document, { resultTypes: ['violations'] }).then(r => r.violations.map(v => ({ id: v.id, impact: v.impact, help: v.help, nodes: v.nodes.slice(0, 8).map(n => n.target.join(' ')) })))`,
            );
        },
        async close() {
            ws.close();
            proc.kill();
            await sleep(400);
            try {
                rmSync(dir, { recursive: true, force: true });
            } catch {
                // Chrome masih menulis profil sementara; folder tmp dibersihkan sistem.
            }
        },
    };
    return page;
}
